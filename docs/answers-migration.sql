-- С версии 1858e2b. Старые вопросы и ответы сохраняют формат одиночного выбора.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "questions"
  ADD COLUMN IF NOT EXISTS "kind" varchar NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS "correctChoices" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "acceptedAnswers" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "answers" ADD COLUMN IF NOT EXISTS "response" jsonb;
COMMIT;
