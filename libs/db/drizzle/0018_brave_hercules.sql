ALTER TABLE "posts" ADD COLUMN "created_by" uuid;--> statement-breakpoint
-- AUD-22. Authorship was not stored before this migration. Backfill it on a
-- best-effort basis: the campaign creator is the fallback, and the first
-- generation job attached to the post is the more precise signal when present.
-- DISTINCT ON keeps the job choice deterministic because generation_jobs.post_id
-- is neither unique nor a foreign key.
UPDATE "posts" AS p
SET "created_by" = c."created_by"
FROM "campaigns" AS c
WHERE p."campaign_id" = c."id";--> statement-breakpoint
UPDATE "posts" AS p
SET "created_by" = j."user_id"
FROM (
  SELECT DISTINCT ON ("post_id") "post_id", "user_id"
  FROM "generation_jobs"
  WHERE "post_id" IS NOT NULL
  ORDER BY "post_id", "created_at", "id"
) AS j
WHERE p."id" = j."post_id";--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
