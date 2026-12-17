import { createHash, timingSafeEqual } from "node:crypto";
import { json, Router, type ErrorRequestHandler, type Request, type RequestHandler, type Response } from "express";
import { isDiscordIdAllowed } from "../env";
import { prisma } from "../prisma";

type IntegrationRealm = "calendar" | "todos" | "notes" | "planning";

function requireIntegrationToken(
  realm: IntegrationRealm,
  tokenHash: string | undefined,
  discordId: string | undefined,
): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!tokenHash || !discordId) {
      res.status(404).json({ error: "not_found" });
      return;
    }

    const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.get("Authorization") ?? "")?.[1];
    const digest = token && createHash("sha256").update(token, "utf8").digest();
    if (!digest || !timingSafeEqual(digest, Buffer.from(tokenHash, "hex"))) {
      res.set("WWW-Authenticate", `Bearer realm="${realm}"`);
      res.status(401).json({ error: "unauthenticated" });
      return;
    }

    try {
      const user = isDiscordIdAllowed(discordId)
        ? await prisma.user.findUnique({ where: { discordId }, select: { id: true, discordId: true } })
        : null;
      if (!user) {
        res.status(403).json({ error: `${realm}_account_unavailable` });
        return;
      }
      req.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

const handleJsonError: ErrorRequestHandler = (error, _req, res, next) => {
  if (error.type === "entity.parse.failed") {
    res.status(400).json({ error: "invalid_json" });
  } else if (error.type === "entity.too.large") {
    res.status(413).json({ error: "body_too_large" });
  } else {
    next(error);
  }
};

export function createIntegrationRouter(
  realm: IntegrationRealm,
  tokenHash: string | undefined,
  discordId: string | undefined,
  bodyLimit = "16kb",
): Router {
  const router = Router();
  router.use(requireIntegrationToken(realm, tokenHash, discordId));
  router.use(json({ limit: bodyLimit }));
  router.use(handleJsonError);
  return router;
}

export function handleAsync(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    void handler(req, res).catch(next);
  };
}

export const integrationNotFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "not_found" });
};
