-- AlterTable
ALTER TABLE "landing_config" ADD COLUMN "featured_poster_ids" BIGINT[] DEFAULT ARRAY[]::BIGINT[];
ALTER TABLE "landing_config" ADD COLUMN "featured_clip_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "attribution_claims" ALTER COLUMN "sticker_id" DROP NOT NULL;
ALTER TABLE "attribution_claims" ADD COLUMN "poster_id" BIGINT;
ALTER TABLE "attribution_claims" ADD COLUMN "clip_id" BIGINT;
ALTER TABLE "attribution_claims" ADD COLUMN "post_id" BIGINT;

-- CreateTable
CREATE TABLE "posters" (
    "id" BIGSERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "slug" VARCHAR(220) NOT NULL,
    "created_by" BIGINT NOT NULL,
    "uploaded_by" BIGINT NOT NULL,
    "category_id" BIGINT,
    "blobber_id" BIGINT,
    "source_url" VARCHAR(2048),
    "visibility" VARCHAR(20) NOT NULL DEFAULT 'public',
    "moderation_status" VARCHAR(30) NOT NULL DEFAULT 'pending_review',
    "moderation_note" TEXT,
    "processing_status" VARCHAR(20) NOT NULL DEFAULT 'processing',
    "processing_error" TEXT,
    "original_asset_id" BIGINT NOT NULL,
    "source_format" VARCHAR(10) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "ratio_bucket" VARCHAR(16) NOT NULL,
    "thumbnail_glass_object_id" UUID,
    "thumbnail_glass_prism_id" UUID,
    "thumbnail_mime_type" VARCHAR(100),
    "display_glass_object_id" UUID,
    "display_glass_prism_id" UUID,
    "display_mime_type" VARCHAR(100),
    "views_count" BIGINT NOT NULL DEFAULT 0,
    "downloads_count" BIGINT NOT NULL DEFAULT 0,
    "likes_count" BIGINT NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "posters_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "poster_tags" (
    "poster_id" BIGINT NOT NULL,
    "tag_id" BIGINT NOT NULL,
    CONSTRAINT "poster_tags_pkey" PRIMARY KEY ("poster_id","tag_id")
);

CREATE TABLE "clips" (
    "id" BIGSERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "slug" VARCHAR(220) NOT NULL,
    "created_by" BIGINT NOT NULL,
    "uploaded_by" BIGINT NOT NULL,
    "category_id" BIGINT,
    "blobber_id" BIGINT,
    "source_url" VARCHAR(2048),
    "visibility" VARCHAR(20) NOT NULL DEFAULT 'public',
    "moderation_status" VARCHAR(30) NOT NULL DEFAULT 'pending_review',
    "moderation_note" TEXT,
    "processing_status" VARCHAR(20) NOT NULL DEFAULT 'processing',
    "processing_error" TEXT,
    "original_asset_id" BIGINT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "duration_ms" INTEGER,
    "has_audio" BOOLEAN NOT NULL DEFAULT false,
    "playback_glass_object_id" UUID,
    "playback_glass_prism_id" UUID,
    "playback_mime_type" VARCHAR(100),
    "playback_size_bytes" BIGINT,
    "thumbnail_glass_object_id" UUID,
    "thumbnail_glass_prism_id" UUID,
    "thumbnail_mime_type" VARCHAR(100),
    "views_count" BIGINT NOT NULL DEFAULT 0,
    "downloads_count" BIGINT NOT NULL DEFAULT 0,
    "likes_count" BIGINT NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clips_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "clip_tags" (
    "clip_id" BIGINT NOT NULL,
    "tag_id" BIGINT NOT NULL,
    CONSTRAINT "clip_tags_pkey" PRIMARY KEY ("clip_id","tag_id")
);

CREATE TABLE "posts" (
    "id" BIGSERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "slug" VARCHAR(220) NOT NULL,
    "created_by" BIGINT NOT NULL,
    "uploaded_by" BIGINT NOT NULL,
    "category_id" BIGINT,
    "blobber_id" BIGINT,
    "source_url" VARCHAR(2048),
    "visibility" VARCHAR(20) NOT NULL DEFAULT 'public',
    "moderation_status" VARCHAR(30) NOT NULL DEFAULT 'pending_review',
    "moderation_note" TEXT,
    "processing_status" VARCHAR(20) NOT NULL DEFAULT 'processing',
    "processing_error" TEXT,
    "views_count" BIGINT NOT NULL DEFAULT 0,
    "downloads_count" BIGINT NOT NULL DEFAULT 0,
    "likes_count" BIGINT NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "post_tags" (
    "post_id" BIGINT NOT NULL,
    "tag_id" BIGINT NOT NULL,
    CONSTRAINT "post_tags_pkey" PRIMARY KEY ("post_id","tag_id")
);

CREATE TABLE "post_slides" (
    "id" BIGSERIAL NOT NULL,
    "post_id" BIGINT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "original_asset_id" BIGINT NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "size_bytes" BIGINT NOT NULL DEFAULT 0,
    "thumbnail_glass_object_id" UUID,
    "thumbnail_glass_prism_id" UUID,
    "thumbnail_mime_type" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "post_slides_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "posters_slug_key" ON "posters"("slug");
CREATE INDEX "posters_moderation_status_processing_status_visibility_idx" ON "posters"("moderation_status", "processing_status", "visibility");
CREATE INDEX "posters_uploaded_by_idx" ON "posters"("uploaded_by");
CREATE INDEX "posters_category_id_idx" ON "posters"("category_id");
CREATE INDEX "posters_blobber_id_idx" ON "posters"("blobber_id");
CREATE INDEX "posters_ratio_bucket_idx" ON "posters"("ratio_bucket");

CREATE UNIQUE INDEX "clips_slug_key" ON "clips"("slug");
CREATE INDEX "clips_moderation_status_processing_status_visibility_idx" ON "clips"("moderation_status", "processing_status", "visibility");
CREATE INDEX "clips_uploaded_by_idx" ON "clips"("uploaded_by");
CREATE INDEX "clips_category_id_idx" ON "clips"("category_id");
CREATE INDEX "clips_blobber_id_idx" ON "clips"("blobber_id");

CREATE UNIQUE INDEX "posts_slug_key" ON "posts"("slug");
CREATE INDEX "posts_moderation_status_processing_status_visibility_idx" ON "posts"("moderation_status", "processing_status", "visibility");
CREATE INDEX "posts_uploaded_by_idx" ON "posts"("uploaded_by");
CREATE INDEX "posts_category_id_idx" ON "posts"("category_id");
CREATE INDEX "posts_blobber_id_idx" ON "posts"("blobber_id");

CREATE UNIQUE INDEX "post_slides_post_id_sort_order_key" ON "post_slides"("post_id", "sort_order");
CREATE INDEX "post_slides_post_id_idx" ON "post_slides"("post_id");

CREATE INDEX "attribution_claims_poster_id_idx" ON "attribution_claims"("poster_id");
CREATE INDEX "attribution_claims_clip_id_idx" ON "attribution_claims"("clip_id");
CREATE INDEX "attribution_claims_post_id_idx" ON "attribution_claims"("post_id");

ALTER TABLE "posters" ADD CONSTRAINT "posters_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "posters" ADD CONSTRAINT "posters_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "posters" ADD CONSTRAINT "posters_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "posters" ADD CONSTRAINT "posters_blobber_id_fkey" FOREIGN KEY ("blobber_id") REFERENCES "blobbers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "poster_tags" ADD CONSTRAINT "poster_tags_poster_id_fkey" FOREIGN KEY ("poster_id") REFERENCES "posters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "poster_tags" ADD CONSTRAINT "poster_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "clips" ADD CONSTRAINT "clips_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "clips" ADD CONSTRAINT "clips_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "clips" ADD CONSTRAINT "clips_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "clips" ADD CONSTRAINT "clips_blobber_id_fkey" FOREIGN KEY ("blobber_id") REFERENCES "blobbers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "clip_tags" ADD CONSTRAINT "clip_tags_clip_id_fkey" FOREIGN KEY ("clip_id") REFERENCES "clips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clip_tags" ADD CONSTRAINT "clip_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "posts" ADD CONSTRAINT "posts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "posts" ADD CONSTRAINT "posts_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "posts" ADD CONSTRAINT "posts_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "posts" ADD CONSTRAINT "posts_blobber_id_fkey" FOREIGN KEY ("blobber_id") REFERENCES "blobbers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "post_tags" ADD CONSTRAINT "post_tags_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post_tags" ADD CONSTRAINT "post_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "post_slides" ADD CONSTRAINT "post_slides_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "attribution_claims" ADD CONSTRAINT "attribution_claims_poster_id_fkey" FOREIGN KEY ("poster_id") REFERENCES "posters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "attribution_claims" ADD CONSTRAINT "attribution_claims_clip_id_fkey" FOREIGN KEY ("clip_id") REFERENCES "clips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "attribution_claims" ADD CONSTRAINT "attribution_claims_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
