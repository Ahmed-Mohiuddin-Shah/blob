-- CreateTable
CREATE TABLE "app_groups" (
    "id" BIGSERIAL NOT NULL,
    "key" VARCHAR(32) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "min_version" VARCHAR(64) NOT NULL,
    "latest_version" VARCHAR(64) NOT NULL,
    "android_store_url" TEXT,
    "ios_store_url" TEXT,
    "message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_groups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_groups_key_key" ON "app_groups"("key");

-- Seed default public cohort
INSERT INTO "app_groups" ("key", "name", "min_version", "latest_version", "created_at", "updated_at")
VALUES ('public', 'Public', '0.0.0+0', '0.0.0+0', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- AlterTable: add nullable, backfill, then NOT NULL
ALTER TABLE "users" ADD COLUMN "app_group_id" BIGINT;

UPDATE "users"
SET "app_group_id" = (SELECT "id" FROM "app_groups" WHERE "key" = 'public' LIMIT 1)
WHERE "app_group_id" IS NULL;

ALTER TABLE "users" ALTER COLUMN "app_group_id" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_app_group_id_fkey" FOREIGN KEY ("app_group_id") REFERENCES "app_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "users_app_group_id_idx" ON "users"("app_group_id");
