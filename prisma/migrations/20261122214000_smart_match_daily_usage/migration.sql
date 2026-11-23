CREATE TABLE "smart_match_daily_usage" (
    "user_id" TEXT NOT NULL,
    "usage_date" DATE NOT NULL,
    "used" INTEGER NOT NULL,
    CONSTRAINT "smart_match_daily_usage_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "smart_match_daily_usage_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
