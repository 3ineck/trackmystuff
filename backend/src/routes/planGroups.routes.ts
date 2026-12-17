import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth } from "../auth/middleware";
import { handleAsync } from "../auth/integrationApi";

const nameSchema = z.string().trim().min(1).max(100);

const createSchema = z.object({ name: nameSchema });
const updateSchema = z.object({ name: nameSchema.optional() });

export const planGroupRoutes = Router();
export const planGroupsRouter = Router().use(requireAuth, planGroupRoutes);

planGroupRoutes.get("/", handleAsync(async (req, res) => {
  const groups = await prisma.planGroup.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: "asc" },
    include: { items: { orderBy: { createdAt: "asc" } } },
  });
  res.json(groups);
}));

planGroupRoutes.post("/", handleAsync(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }
  const group = await prisma.planGroup.create({
    data: { userId: req.user!.id, name: parsed.data.name },
    include: { items: true },
  });
  res.status(201).json(group);
}));

planGroupRoutes.patch("/:id", handleAsync(async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }

  try {
    const updated = await prisma.planGroup.update({
      where: { id: req.params.id, userId: req.user!.id },
      data: parsed.data,
      include: { items: { orderBy: { createdAt: "asc" } } },
    });
    res.json(updated);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      res.status(404).json({ error: "group_not_found" });
      return;
    }
    throw error;
  }
}));

planGroupRoutes.delete("/:id", handleAsync(async (req, res) => {
  const result = await prisma.planGroup.deleteMany({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (result.count === 0) {
    res.status(404).json({ error: "group_not_found" });
    return;
  }
  res.status(204).send();
}));
