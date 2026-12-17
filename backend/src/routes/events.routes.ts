import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma";
import { createIntegrationRouter, handleAsync, integrationNotFound } from "../auth/integrationApi";
import { requireAuth } from "../auth/middleware";
import { env } from "../env";

const RECURRENCE_VALUES = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
const MAX_DURATION_MINUTES = 60 * 24 * 30;

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  startsAt: z.string().datetime(),
  durationMinutes: z.number().int().min(1).max(MAX_DURATION_MINUTES),
  recurrence: z.enum(RECURRENCE_VALUES).optional(),
  recurrenceEndsAt: z.string().datetime().optional().nullable(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
  startsAt: z.string().datetime().optional(),
  durationMinutes: z.number().int().min(1).max(MAX_DURATION_MINUTES).optional(),
  recurrence: z.enum(RECURRENCE_VALUES).optional(),
  recurrenceEndsAt: z.string().datetime().nullable().optional(),
  completed: z.boolean().optional(),
  completedOccurrence: z
    .object({
      date: z.string().date(),
      done: z.boolean(),
    })
    .optional(),
});

const listEvents = handleAsync(async (req, res) => {
  const events = await prisma.calendarEvent.findMany({
    where: { userId: req.user!.id },
    orderBy: { startsAt: "asc" },
  });
  res.json(events);
});

const getEvent = handleAsync(async (req, res) => {
  const event = await prisma.calendarEvent.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (!event) {
    res.status(404).json({ error: "event_not_found" });
    return;
  }
  res.json(event);
});

const createEvent = handleAsync(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }
  const { title, description, startsAt, durationMinutes, recurrence, recurrenceEndsAt } = parsed.data;

  const event = await prisma.calendarEvent.create({
    data: {
      userId: req.user!.id,
      title,
      description: description ?? null,
      startsAt: new Date(startsAt),
      durationMinutes,
      recurrence: recurrence ?? "NONE",
      recurrenceEndsAt: recurrenceEndsAt ? new Date(recurrenceEndsAt) : null,
    },
  });
  res.status(201).json(event);
});

const updateEvent = handleAsync(async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }

  const data: Prisma.CalendarEventUpdateInput = {};
  const where = { id: req.params.id, userId: req.user!.id };
  if (parsed.data.title !== undefined) data.title = parsed.data.title;
  if (parsed.data.description !== undefined) data.description = parsed.data.description;
  if (parsed.data.startsAt !== undefined) data.startsAt = new Date(parsed.data.startsAt);
  if (parsed.data.durationMinutes !== undefined) data.durationMinutes = parsed.data.durationMinutes;
  if (parsed.data.recurrence !== undefined) data.recurrence = parsed.data.recurrence;
  if (parsed.data.recurrenceEndsAt !== undefined) {
    data.recurrenceEndsAt =
      parsed.data.recurrenceEndsAt === null ? null : new Date(parsed.data.recurrenceEndsAt);
  }
  if (parsed.data.completed !== undefined) data.completed = parsed.data.completed;

  // Guard the read-modify-write so simultaneous occurrence updates cannot overwrite each other.
  const occurrence = parsed.data.completedOccurrence;
  for (let attempt = 0; attempt < 3; attempt++) {
    const updateWhere: Prisma.CalendarEventWhereUniqueInput = { ...where };
    if (occurrence) {
      const existing = await prisma.calendarEvent.findFirst({
        where,
        select: { completedOccurrences: true },
      });
      if (!existing) {
        res.status(404).json({ error: "event_not_found" });
        return;
      }
      const dates = new Set(existing.completedOccurrences);
      if (occurrence.done) dates.add(occurrence.date);
      else dates.delete(occurrence.date);
      data.completedOccurrences = Array.from(dates);
      updateWhere.completedOccurrences = { equals: existing.completedOccurrences };
    }

    try {
      const updated = await prisma.calendarEvent.update({ where: updateWhere, data });
      res.json(updated);
      return;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2025") {
        throw error;
      }
      if (!occurrence) {
        res.status(404).json({ error: "event_not_found" });
        return;
      }
    }
  }
  res.status(409).json({ error: "event_update_conflict" });
});

export const eventsRouter = Router();
eventsRouter.use(requireAuth);
eventsRouter.get("/", listEvents);
eventsRouter.post("/", createEvent);
eventsRouter.patch("/:id", updateEvent);

eventsRouter.delete("/:id", async (req, res) => {
  const result = await prisma.calendarEvent.deleteMany({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (result.count === 0) {
    res.status(404).json({ error: "event_not_found" });
    return;
  }
  res.status(204).send();
});

export const calendarApiRouter = createIntegrationRouter(
  "calendar", env.CALENDAR_API_TOKEN_SHA256, env.CALENDAR_API_DISCORD_USER_ID,
);
calendarApiRouter.get("/", listEvents);
calendarApiRouter.get("/:id", getEvent);
calendarApiRouter.post("/", createEvent);
calendarApiRouter.patch("/:id", updateEvent);
calendarApiRouter.use(integrationNotFound);
