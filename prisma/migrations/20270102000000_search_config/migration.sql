-- CreateTable
CREATE TABLE "search_config" (
    "id" BIGSERIAL NOT NULL,
    "key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "results_with_support_note" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by_id" BIGINT,

    CONSTRAINT "search_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "search_config_key_key" ON "search_config"("key");
