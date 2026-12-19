BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE users ADD COLUMN "emailVerified" boolean NOT NULL DEFAULT false;
CREATE TABLE email_challenges (
  email varchar PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  digest varchar NOT NULL,
  registration jsonb,
  "userId" integer,
  "sentAt" timestamptz NOT NULL,
  remaining integer NOT NULL
);
ALTER TABLE attempts ADD COLUMN "manualReview" boolean NOT NULL DEFAULT false,
  ADD COLUMN marks jsonb;
ALTER TABLE attempts ALTER COLUMN "manualReview" SET DEFAULT true;
UPDATE attempts SET "manualReview" = true WHERE "finishedAt" IS NULL;
COMMIT;
