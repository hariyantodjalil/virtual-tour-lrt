import "server-only";
import type { UserRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { SmartMatchQuota } from "@/lib/smart-match-quota";

const DAY_MS = 24 * 60 * 60 * 1000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function quotaWindow() {
  const now = Date.now();
  const day = Math.floor((now + WIB_OFFSET_MS) / DAY_MS);
  const configuredLimit = Number(process.env.SMART_MATCH_DAILY_LIMIT);
  return {
    usageDate: new Date(day * DAY_MS).toISOString().slice(0, 10),
    resetsAt: new Date((day + 1) * DAY_MS - WIB_OFFSET_MS).toISOString(),
    limit: Number.isInteger(configuredLimit) && configuredLimit >= 1 && configuredLimit <= 100
      ? configuredLimit
      : 5,
  };
}

/** Batas harian hanya untuk MITRA; ADMIN/EDITOR bebas. */
export function isSmartMatchQuotaExempt(role: UserRole): boolean {
  return role === "ADMIN" || role === "EDITOR";
}

function unlimitedQuota(resetsAt: string, limit: number): SmartMatchQuota {
  return { limit, resetsAt, remaining: limit, unlimited: true };
}

export async function getSmartMatchQuota(userId: string, role?: UserRole): Promise<SmartMatchQuota> {
  const { usageDate, resetsAt, limit } = quotaWindow();
  if (role && isSmartMatchQuotaExempt(role)) return unlimitedQuota(resetsAt, limit);
  const [record] = await prisma.$queryRaw<Array<{ used: number }>>`
    SELECT "used" FROM "smart_match_daily_usage"
    WHERE "user_id" = ${userId} AND "usage_date" = CAST(${usageDate} AS date)
  `;
  return { limit, resetsAt, remaining: Math.max(0, limit - (record?.used ?? 0)) };
}

export async function consumeSmartMatchQuota(
  userId: string,
  role?: UserRole,
): Promise<SmartMatchQuota & { allowed: boolean }> {
  const { usageDate, resetsAt, limit } = quotaWindow();
  if (role && isSmartMatchQuotaExempt(role)) {
    return { ...unlimitedQuota(resetsAt, limit), allowed: true };
  }
  const [record] = await prisma.$queryRaw<Array<{ used: number }>>`
    INSERT INTO "smart_match_daily_usage" ("user_id", "usage_date", "used")
    VALUES (${userId}, CAST(${usageDate} AS date), 1)
    ON CONFLICT ("user_id") DO UPDATE
    SET "usage_date" = EXCLUDED."usage_date",
        "used" = CASE
          WHEN "smart_match_daily_usage"."usage_date" = EXCLUDED."usage_date"
          THEN "smart_match_daily_usage"."used" + 1
          ELSE 1
        END
    WHERE "smart_match_daily_usage"."usage_date" < EXCLUDED."usage_date"
       OR ("smart_match_daily_usage"."usage_date" = EXCLUDED."usage_date"
           AND "smart_match_daily_usage"."used" < ${limit})
    RETURNING "used"
  `;
  return { limit, resetsAt, remaining: record ? limit - record.used : 0, allowed: Boolean(record) };
}
