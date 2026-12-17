import { z } from "zod";

// Docker Compose passes unset env vars as empty strings (not undefined).
// Treat "" as absent for optional fields.
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  BACKEND_PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET must be at least 16 chars"),
  FRONTEND_URL: z.string().url(),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_CLIENT_SECRET: z.string().min(1),
  DISCORD_REDIRECT_URI: z.string().url(),
  DISCORD_BOT_TOKEN: optional(z.string().min(1)),
  DISCORD_NOTIFICATION_CHANNEL_ID: optional(z.string().regex(/^\d+$/)),
  NOTIFICATION_DISCORD_USER_ID: optional(z.string().regex(/^\d+$/)),
  NOTIFICATION_TZ: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().default("America/Sao_Paulo"),
  ),
  NOTIFICATION_CRON: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().default("30 8 * * *"),
  ),
  BOT_API_SECRET: optional(z.string().min(16)),
  // Comma-separated Discord user IDs allowed to log in, or "*" to allow anyone.
  ALLOWED_DISCORD_IDS: z
    .string()
    .min(1, 'ALLOWED_DISCORD_IDS is required (comma-separated IDs, or "*")')
    .refine(
      (v) => v.trim() === "*" || v.split(",").every((id) => /^\d+$/.test(id.trim())),
      'ALLOWED_DISCORD_IDS must be "*" or comma-separated numeric Discord IDs',
    ),
  CALENDAR_API_TOKEN_SHA256: optional(z.string().regex(/^[a-f0-9]{64}$/)),
  CALENDAR_API_DISCORD_USER_ID: optional(z.string().regex(/^\d+$/)),
  TODOS_API_TOKEN_SHA256: optional(z.string().regex(/^[a-f0-9]{64}$/)),
  TODOS_API_DISCORD_USER_ID: optional(z.string().regex(/^\d+$/)),
  NOTES_API_TOKEN_SHA256: optional(z.string().regex(/^[a-f0-9]{64}$/)),
  NOTES_API_DISCORD_USER_ID: optional(z.string().regex(/^\d+$/)),
  PLANNING_API_TOKEN_SHA256: optional(z.string().regex(/^[a-f0-9]{64}$/)),
  PLANNING_API_DISCORD_USER_ID: optional(z.string().regex(/^\d+$/)),
}).refine(
  (config) => Boolean(config.CALENDAR_API_TOKEN_SHA256) === Boolean(config.CALENDAR_API_DISCORD_USER_ID),
  {
    path: ["CALENDAR_API_TOKEN_SHA256"],
    message: "Configure both calendar API variables or leave both unset",
  },
).refine(
  (config) => Boolean(config.TODOS_API_TOKEN_SHA256) === Boolean(config.TODOS_API_DISCORD_USER_ID),
  {
    path: ["TODOS_API_TOKEN_SHA256"],
    message: "Configure both todos API variables or leave both unset",
  },
).refine(
  (config) => !config.TODOS_API_TOKEN_SHA256 || config.TODOS_API_TOKEN_SHA256 !== config.CALENDAR_API_TOKEN_SHA256,
  {
    path: ["TODOS_API_TOKEN_SHA256"],
    message: "Use separate tokens for the todos and calendar APIs",
  },
).refine(
  (config) => Boolean(config.NOTES_API_TOKEN_SHA256) === Boolean(config.NOTES_API_DISCORD_USER_ID),
  {
    path: ["NOTES_API_TOKEN_SHA256"],
    message: "Configure both notes API variables or leave both unset",
  },
).refine(
  (config) => !config.NOTES_API_TOKEN_SHA256 ||
    ![config.CALENDAR_API_TOKEN_SHA256, config.TODOS_API_TOKEN_SHA256].includes(config.NOTES_API_TOKEN_SHA256),
  {
    path: ["NOTES_API_TOKEN_SHA256"],
    message: "Use a separate token for the notes API",
  },
).refine(
  (config) => Boolean(config.PLANNING_API_TOKEN_SHA256) === Boolean(config.PLANNING_API_DISCORD_USER_ID),
  {
    path: ["PLANNING_API_TOKEN_SHA256"],
    message: "Configure both planning API variables or leave both unset",
  },
).refine(
  (config) => !config.PLANNING_API_TOKEN_SHA256 || ![
    config.CALENDAR_API_TOKEN_SHA256, config.TODOS_API_TOKEN_SHA256, config.NOTES_API_TOKEN_SHA256,
  ].includes(config.PLANNING_API_TOKEN_SHA256),
  {
    path: ["PLANNING_API_TOKEN_SHA256"],
    message: "Use a separate token for the planning API",
  },
);

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

const allowedDiscordIds =
  env.ALLOWED_DISCORD_IDS.trim() === "*"
    ? null
    : new Set(env.ALLOWED_DISCORD_IDS.split(",").map((id) => id.trim()));

export function isDiscordIdAllowed(discordId: string): boolean {
  return allowedDiscordIds === null || allowedDiscordIds.has(discordId);
}
