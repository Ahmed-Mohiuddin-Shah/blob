-- AlterTable
ALTER TABLE "landing_config" ADD COLUMN "featured_sheet_ids" BIGINT[] DEFAULT ARRAY[]::BIGINT[];
