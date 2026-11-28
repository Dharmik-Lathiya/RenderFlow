-- AUD-12: the column is a `string[]`, but the old default was the JSON object
-- `{}`. Explicit inserts always sent an array, so only rows created by the
-- default received the wrong shape; normalise those before setting the new one.
UPDATE "brands" SET "colors" = '[]'::jsonb WHERE jsonb_typeof("colors") <> 'array';
ALTER TABLE "brands" ALTER COLUMN "colors" SET DEFAULT '[]'::jsonb;