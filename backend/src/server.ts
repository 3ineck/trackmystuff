import "./lib/asyncErrors";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { env } from "./env";
import { authRouter } from "./routes/auth.routes";
import { tagsRouter } from "./routes/tags.routes";
import { sessionsRouter } from "./routes/sessions.routes";
import { todosApiRouter, todosRouter } from "./routes/todos.routes";
import { notesApiRouter, notesRouter } from "./routes/notes.routes";
import { calendarApiRouter, eventsRouter } from "./routes/events.routes";
import { planGroupRoutes, planGroupsRouter } from "./routes/planGroups.routes";
import { listPlanItems, planItemRoutes, planItemsRouter } from "./routes/planItems.routes";
import { createIntegrationRouter, integrationNotFound } from "./auth/integrationApi";
import { notificationsRouter } from "./routes/notifications.routes";
import { botRouter } from "./routes/bot.routes";
import { startNotificationScheduler } from "./notifications/scheduler";

const app = express();

app.disable("x-powered-by");

app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
);
const integrationsRouter = express.Router();
integrationsRouter.use("/calendar/events", calendarApiRouter);
integrationsRouter.use("/todos", todosApiRouter);
integrationsRouter.use("/notes", notesApiRouter);
const planningApiRouter = createIntegrationRouter(
  "planning", env.PLANNING_API_TOKEN_SHA256, env.PLANNING_API_DISCORD_USER_ID,
);
planningApiRouter.use("/groups", planGroupRoutes);
planningApiRouter.get("/items", listPlanItems);
planningApiRouter.use("/items", planItemRoutes);
planningApiRouter.use(integrationNotFound);
integrationsRouter.use("/planning", planningApiRouter);
// In production the host nginx strips /api/ before proxying.
app.use(["/api/v1", "/v1"], integrationsRouter);
app.use(express.json());
app.use(cookieParser(env.SESSION_SECRET));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/auth", authRouter);
app.use("/tags", tagsRouter);
app.use("/sessions", sessionsRouter);
app.use("/todos", todosRouter);
app.use("/notes", notesRouter);
app.use("/events", eventsRouter);
app.use("/plan-groups", planGroupsRouter);
app.use("/plan-items", planItemsRouter);
app.use("/notifications", notificationsRouter);
app.use("/bot", botRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "internal_error" });
});

app.listen(env.BACKEND_PORT, () => {
  console.log(`Backend listening on :${env.BACKEND_PORT}`);
  startNotificationScheduler();
});
