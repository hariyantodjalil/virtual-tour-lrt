import "server-only";
import { prisma } from "@/lib/prisma";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function configuredLimit(value: string | undefined, fallback: number, max: number) {
  const limit = Number(value);
  return Number.isInteger(limit) && limit >= 1 && limit <= max ? limit : fallback;
}

async function consumeWindow(scope: string, subject: string, limit: number, duration: number, offset = 0) {
  const start = Math.floor((Date.now() + offset) / duration) * duration - offset;
  const [record] = await prisma.$queryRaw<Array<{ used: number }>>`
    INSERT INTO "ai_usage_windows" ("scope", "subject", "window_start", "used")
    VALUES (${scope}, ${subject}, ${new Date(start)}, 1)
    ON CONFLICT ("scope", "subject") DO UPDATE
    SET "window_start" = EXCLUDED."window_start",
        "used" = CASE WHEN "ai_usage_windows"."window_start" = EXCLUDED."window_start"
                      THEN "ai_usage_windows"."used" + 1 ELSE 1 END
    WHERE "ai_usage_windows"."window_start" < EXCLUDED."window_start"
       OR ("ai_usage_windows"."window_start" = EXCLUDED."window_start"
           AND "ai_usage_windows"."used" < ${limit})
    RETURNING "used"
  `;
  return {
    allowed: Boolean(record),
    retryAfter: Math.max(1, Math.ceil((start + duration - Date.now()) / 1000)),
  };
}

export function consumeRenoQuota(userId: string) {
  return consumeWindow("reno-user", userId, configuredLimit(process.env.RENO_DAILY_LIMIT, 20, 100), DAY, 7 * HOUR);
}

export function consumeAiProviderBudget(provider: "openrouter" | "ollama") {
  const config = provider === "openrouter"
    ? process.env.OPENROUTER_HOURLY_LIMIT
    : process.env.OLLAMA_HOURLY_LIMIT;
  return consumeWindow("provider", provider, configuredLimit(config, 120, 10000), HOUR);
}
