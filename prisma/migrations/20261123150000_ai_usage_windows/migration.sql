CREATE TABLE "ai_usage_windows" (
    "scope" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "window_start" TIMESTAMP(3) NOT NULL,
    "used" INTEGER NOT NULL,
    CONSTRAINT "ai_usage_windows_pkey" PRIMARY KEY ("scope", "subject")
);
