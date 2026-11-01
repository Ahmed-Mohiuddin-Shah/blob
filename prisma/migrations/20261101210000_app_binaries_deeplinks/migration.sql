-- AlterTable
ALTER TABLE "app_groups" ADD COLUMN "heading" TEXT,
ADD COLUMN "github_url" TEXT,
ADD COLUMN "icon_object_id" UUID,
ADD COLUMN "background_object_id" UUID,
ADD COLUMN "android_apk_object_id" UUID,
ADD COLUMN "android_apk_filename" VARCHAR(255),
ADD COLUMN "android_apk_bytes" BIGINT,
ADD COLUMN "android_apk_uploaded_at" TIMESTAMPTZ(6),
ADD COLUMN "ios_ipa_object_id" UUID,
ADD COLUMN "ios_ipa_filename" VARCHAR(255),
ADD COLUMN "ios_ipa_bytes" BIGINT,
ADD COLUMN "ios_ipa_uploaded_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "deep_link_config" (
    "id" BIGSERIAL NOT NULL,
    "key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "android_package_name" VARCHAR(255),
    "android_sha256_fingerprints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ios_team_id" VARCHAR(32),
    "ios_bundle_id" VARCHAR(255),
    "path_prefixes" TEXT[] DEFAULT ARRAY['*']::TEXT[],
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by_id" BIGINT,

    CONSTRAINT "deep_link_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deep_link_config_key_key" ON "deep_link_config"("key");
