-- Favorites: switch to id PK for cursor pagination.
-- The previous migration now creates "favorites" with the id PK already, so on a
-- new database there is nothing to do. Only databases that still have the old
-- composite PK need the switch.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'favorites'
      AND column_name = 'id'
  ) THEN
    ALTER TABLE "favorites" DROP CONSTRAINT "favorites_pkey";
    ALTER TABLE "favorites" ADD COLUMN "id" BIGSERIAL NOT NULL;
    ALTER TABLE "favorites" ADD CONSTRAINT "favorites_pkey" PRIMARY KEY ("id");
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "favorites_user_id_subject_type_subject_id_key" ON "favorites"("user_id", "subject_type", "subject_id");
