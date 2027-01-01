-- AlterTable
ALTER TABLE "posters" ADD COLUMN "search_meta_status" VARCHAR(30) NOT NULL DEFAULT 'none',
ADD COLUMN "ai_caption" TEXT,
ADD COLUMN "ai_scenario" TEXT,
ADD COLUMN "ai_visual_tags" TEXT,
ADD COLUMN "ai_meta_draft" JSONB,
ADD COLUMN "search_indexed_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "clips" ADD COLUMN "search_meta_status" VARCHAR(30) NOT NULL DEFAULT 'none',
ADD COLUMN "ai_caption" TEXT,
ADD COLUMN "ai_scenario" TEXT,
ADD COLUMN "ai_visual_tags" TEXT,
ADD COLUMN "ai_transcript" TEXT,
ADD COLUMN "ai_meta_draft" JSONB,
ADD COLUMN "search_indexed_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "posts" ADD COLUMN "search_meta_status" VARCHAR(30) NOT NULL DEFAULT 'none',
ADD COLUMN "ai_caption" TEXT,
ADD COLUMN "ai_scenario" TEXT,
ADD COLUMN "ai_visual_tags" TEXT,
ADD COLUMN "ai_meta_draft" JSONB,
ADD COLUMN "search_indexed_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "stickers_search_meta_status_idx" ON "stickers"("search_meta_status");

-- CreateIndex
CREATE INDEX "posters_search_meta_status_idx" ON "posters"("search_meta_status");

-- CreateIndex
CREATE INDEX "clips_search_meta_status_idx" ON "clips"("search_meta_status");

-- CreateIndex
CREATE INDEX "posts_search_meta_status_idx" ON "posts"("search_meta_status");
