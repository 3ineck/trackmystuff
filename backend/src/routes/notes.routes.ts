import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { createIntegrationRouter, handleAsync, integrationNotFound } from "../auth/integrationApi";
import { env } from "../env";
import { prisma } from "../prisma";
import { requireAuth } from "../auth/middleware";

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(10000).optional().nullable(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(10000).nullable().optional(),
});

const listNotes = handleAsync(async (req, res) => {
  const notes = await prisma.note.findMany({
    where: { userId: req.user!.id },
    orderBy: { updatedAt: "desc" },
  });
  res.json(notes);
});

const createNote = handleAsync(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }
  const { title, content } = parsed.data;

  const note = await prisma.note.create({
    data: {
      userId: req.user!.id,
      title,
      content: content ?? null,
    },
  });
  res.status(201).json(note);
});

const updateNote = handleAsync(async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_body", details: parsed.error.flatten() });
    return;
  }

  try {
    const updated = await prisma.note.update({
      where: { id: req.params.id, userId: req.user!.id },
      data: parsed.data,
    });
    res.json(updated);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      res.status(404).json({ error: "note_not_found" });
      return;
    }
    throw error;
  }
});

const deleteNote = handleAsync(async (req, res) => {
  const result = await prisma.note.deleteMany({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (result.count === 0) {
    res.status(404).json({ error: "note_not_found" });
    return;
  }
  res.status(204).send();
});

export const notesRouter = Router();
notesRouter.use(requireAuth);
notesRouter.get("/", listNotes);
notesRouter.post("/", createNote);
notesRouter.patch("/:id", updateNote);
notesRouter.delete("/:id", deleteNote);

export const notesApiRouter = createIntegrationRouter(
  "notes", env.NOTES_API_TOKEN_SHA256, env.NOTES_API_DISCORD_USER_ID, "64kb",
);
notesApiRouter.get("/", listNotes);
notesApiRouter.post("/", createNote);
notesApiRouter.patch("/:id", updateNote);
notesApiRouter.delete("/:id", deleteNote);
notesApiRouter.use(integrationNotFound);
