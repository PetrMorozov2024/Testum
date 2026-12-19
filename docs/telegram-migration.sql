-- PostgreSQL 17. Обновление существующей базы Тестума с версии 6a75f7b.
-- Выполните один раз до запуска новой версии сервера с DB_SYNC=false.
-- Старые тесты остаются доступны прежней аудитории без рассылки задним числом.

BEGIN;

ALTER TABLE "quizzes" ADD "audience" character varying NOT NULL DEFAULT 'all';

CREATE TABLE "telegram_links" (
  "id" SERIAL NOT NULL,
  "userId" integer NOT NULL,
  "chatId" character varying,
  "account" character varying,
  "tokenHash" character varying,
  "expiresAt" TIMESTAMP WITH TIME ZONE,
  "pendingId" character varying,
  "pendingChat" character varying,
  "draft" jsonb,
  "activeMessage" integer,
  "view" jsonb,
  "refreshUntil" TIMESTAMP WITH TIME ZONE,
  CONSTRAINT "UQ_8e3618015714ee6f668ae5bc1c2" UNIQUE ("userId"),
  CONSTRAINT "UQ_0ce4f2eea3adb1e54f7d4706c6c" UNIQUE ("chatId"),
  CONSTRAINT "UQ_a1b52813f191e1cd0be6a8bee5f" UNIQUE ("tokenHash"),
  CONSTRAINT "PK_5d7257e051356ddcbbd767c89b0" PRIMARY KEY ("id")
);

CREATE INDEX "IDX_01c018cb8e08e1caa470efe9e6" ON "telegram_links" ("refreshUntil");

CREATE TABLE "telegram_cursor" (
  "id" SERIAL NOT NULL,
  "offset" integer NOT NULL,
  "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT "PK_71bf8c65eabe6fddb5701536023" PRIMARY KEY ("id")
);

CREATE TABLE "study_groups" (
  "id" SERIAL NOT NULL,
  "ownerId" integer NOT NULL,
  "name" character varying NOT NULL,
  CONSTRAINT "UQ_5c70f17ca822e8c6c6645fb990d" UNIQUE ("ownerId", "name"),
  CONSTRAINT "PK_d3c236286b727d74553c7a88dc3" PRIMARY KEY ("id")
);

CREATE TABLE "group_members" (
  "id" SERIAL NOT NULL,
  "groupId" integer NOT NULL,
  "studentId" integer NOT NULL,
  CONSTRAINT "UQ_edd8fbd9642623eff3c2da7e1d3" UNIQUE ("groupId", "studentId"),
  CONSTRAINT "PK_86446139b2c96bfd0f3b8638852" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_groups" (
  "id" SERIAL NOT NULL,
  "quizId" integer NOT NULL,
  "groupId" integer NOT NULL,
  CONSTRAINT "UQ_54501be71044b36ec1d13b059ec" UNIQUE ("quizId", "groupId"),
  CONSTRAINT "PK_c414e307b25d3f511816cb2d73c" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_students" (
  "id" SERIAL NOT NULL,
  "quizId" integer NOT NULL,
  "studentId" integer NOT NULL,
  CONSTRAINT "UQ_4a02011d52249d9d6737b12b208" UNIQUE ("quizId", "studentId"),
  CONSTRAINT "PK_04ebc46345259736f4e8197ed19" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
  "id" SERIAL NOT NULL,
  "quizId" integer NOT NULL,
  "studentId" integer NOT NULL,
  "title" character varying NOT NULL,
  "groups" jsonb NOT NULL,
  "status" character varying NOT NULL DEFAULT 'pending',
  "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "sentAt" TIMESTAMP WITH TIME ZONE,
  "tries" integer NOT NULL DEFAULT '0',
  "nextTry" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "messageId" integer,
  "needsEdit" boolean NOT NULL DEFAULT false,
  "revoked" boolean NOT NULL DEFAULT false,
  CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id")
);

CREATE INDEX "IDX_ffac31cb2aeb6f2ff2bae0aee8" ON "notifications" ("status", "nextTry");

CREATE UNIQUE INDEX "IDX_a9d3eb1e5060e79f746759a2ff" ON "notifications" ("quizId", "studentId") WHERE "revoked" = false;

ALTER TABLE "telegram_links"
  ADD CONSTRAINT "FK_8e3618015714ee6f668ae5bc1c2"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "study_groups"
  ADD CONSTRAINT "FK_04bdbe1d4f1d1958fca25b96771"
  FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "group_members"
  ADD CONSTRAINT "FK_1aa8d31831c3126947e7a713c2b"
  FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "group_members"
  ADD CONSTRAINT "FK_2dfea442b023ec05713bd37f118"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "quiz_groups"
  ADD CONSTRAINT "FK_0266042ba80ec9e4e783cbb0a7a"
  FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "quiz_groups"
  ADD CONSTRAINT "FK_3dac26ec8cb227d64a4ca9c87af"
  FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "quiz_students"
  ADD CONSTRAINT "FK_65e66a16b853f8f014ea31803c6"
  FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "quiz_students"
  ADD CONSTRAINT "FK_22697351c4a8f1d2be37048c5b7"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "notifications"
  ADD CONSTRAINT "FK_f0b00d378d88d5a0bb39fc464a5"
  FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "notifications"
  ADD CONSTRAINT "FK_0aa7234f407f2b991cdf2e5afc2"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT;
