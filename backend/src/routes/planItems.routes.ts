import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth } from "../auth/middleware";
import { handleAsync } from "../auth/integrationApi";

const titleSchema = z.string().trim().min(1).max(200);
const descriptionSchema = z.string().trim().max(2000).nullable();
const dateSchema = z.string().datetime().nullable();
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable();

const createSchema = z.object({
  groupId: z.string().min(1),
  title: titleSchema,
  description: descriptionSchema.optional(),
  startsAt: dateSchema.optional(),
  endsAt: dateSchema.optional(),
  color: colorSchema.optional(),
});

const updateSchema = z.object({
  title: titleSchema.optional(),
  description: descriptionSchema.optional(),
  startsAt: dateSchema.optional(),
  endsAt: dateSchema.optional(),
  color: colorSchema.optional(),
  done: z.boolean().optional(),
});

export const planItemRoutes = Router();
export const planItemsRouter = Router().use(requireAuth, planItemRoutes);

const listSchema = z.object({ groupId: z.string().min(1).optional() });

export const listPlanItems = handleAsync(async (req, res) => {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_query", details: parsed.error.flatten() });
    return;
  }
  const items = await prisma.planItem.findMany({
    where: { groupId: parsed.data.groupId, group: { userId: req.user!.id } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  res.json(items);
});

planItemRoutes.post("/", handleAsync(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }
  const { groupId, title, description, startsAt, endsAt, color } = parsed.data;

  if (startsAt && endsAt && new Date(startsAt) > new Date(endsAt)) {
    res.status(400).json({ error: "invalid_date_range" });
    return;
  }

  try {
    const item = await prisma.planItem.create({
      data: {
        group: { connect: { id: groupId, userId: req.user!.id } },
        title,
        description: description ?? null,
        startsAt: startsAt ? new Date(startsAt) : null,
        endsAt: endsAt ? new Date(endsAt) : null,
        color: color ?? null,
      },
    });
    res.status(201).json(item);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      res.status(404).json({ error: "group_not_found" });
      return;
    }
    throw error;
  }
}));

planItemRoutes.patch("/:id", handleAsync(async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }

  const data: Prisma.PlanItemUpdateInput = {};
  if (parsed.data.title !== undefined) data.title = parsed.data.title;
  if (parsed.data.description !== undefined) data.description = parsed.data.description;
  if (parsed.data.startsAt !== undefined) {
    data.startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : null;
  }
  if (parsed.data.endsAt !== undefined) {
    data.endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
  }
  if (parsed.data.color !== undefined) data.color = parsed.data.color;
  if (parsed.data.done !== undefined) data.done = parsed.data.done;

  try {
    const updated = await prisma.planItem.update({
      where: { id: req.params.id, group: { userId: req.user!.id } },
      data,
    });
    res.json(updated);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      res.status(404).json({ error: "item_not_found" });
      return;
    }
    throw error;
  }
}));

planItemRoutes.delete("/:id", handleAsync(async (req, res) => {
  const result = await prisma.planItem.deleteMany({
    where: { id: req.params.id, group: { userId: req.user!.id } },
  });
  if (result.count === 0) {
    res.status(404).json({ error: "item_not_found" });
    return;
  }
  res.status(204).send();
}));
