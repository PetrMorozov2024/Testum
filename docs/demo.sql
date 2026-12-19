-- PostgreSQL 17. Только для пустой БД. Данные демонстрационные.
SET client_encoding='UTF8';
BEGIN;
CREATE TABLE "telegram_links" ("id" SERIAL NOT NULL, "userId" integer NOT NULL, "chatId" character varying, "account" character varying, "tokenHash" character varying, "expiresAt" TIMESTAMP WITH TIME ZONE, "pendingId" character varying, "pendingChat" character varying, "draft" jsonb, "activeMessage" integer, "view" jsonb, "refreshUntil" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_8e3618015714ee6f668ae5bc1c2" UNIQUE ("userId"), CONSTRAINT "UQ_0ce4f2eea3adb1e54f7d4706c6c" UNIQUE ("chatId"), CONSTRAINT "UQ_a1b52813f191e1cd0be6a8bee5f" UNIQUE ("tokenHash"), CONSTRAINT "PK_5d7257e051356ddcbbd767c89b0" PRIMARY KEY ("id"));
CREATE INDEX "IDX_01c018cb8e08e1caa470efe9e6" ON "telegram_links" ("refreshUntil") ;
CREATE TABLE "telegram_cursor" ("id" SERIAL NOT NULL, "offset" integer NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_71bf8c65eabe6fddb5701536023" PRIMARY KEY ("id"));
CREATE TABLE "users" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "emailVerified" boolean NOT NULL DEFAULT false, "email" character varying NOT NULL, "password" character varying NOT NULL, "role" character varying NOT NULL, CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"));
CREATE TABLE "email_challenges" ("email" character varying NOT NULL, "id" uuid NOT NULL, "digest" character varying NOT NULL, "registration" jsonb, "userId" integer, "sentAt" TIMESTAMP WITH TIME ZONE NOT NULL, "remaining" integer NOT NULL, CONSTRAINT "UQ_e5ce7cf462b39f6cf03146d2b94" UNIQUE ("id"), CONSTRAINT "PK_129b645a34e3e41e6782e5e47d1" PRIMARY KEY ("email"));
CREATE TABLE "questions" ("id" SERIAL NOT NULL, "ownerId" integer NOT NULL, "text" character varying NOT NULL, "kind" character varying NOT NULL DEFAULT 'single', "options" jsonb NOT NULL, "correct" integer NOT NULL, "correctChoices" jsonb NOT NULL DEFAULT '[]', "acceptedAnswers" jsonb NOT NULL DEFAULT '[]', "image" text, "deletedAt" TIMESTAMP, CONSTRAINT "PK_08a6d4b0f49ff300bf3a0ca60ac" PRIMARY KEY ("id"));
CREATE TABLE "quizzes" ("id" SERIAL NOT NULL, "ownerId" integer NOT NULL, "title" character varying NOT NULL, "minutes" integer NOT NULL, "cover" integer NOT NULL, "coverImage" text, "published" boolean NOT NULL, "audience" character varying NOT NULL DEFAULT 'all', "deletedAt" TIMESTAMP, CONSTRAINT "PK_b24f0f7662cf6b3a0e7dba0a1b4" PRIMARY KEY ("id"));
CREATE TABLE "quiz_questions" ("id" SERIAL NOT NULL, "quizId" integer NOT NULL, "questionId" integer NOT NULL, "position" integer NOT NULL, CONSTRAINT "UQ_041c7884328e13eba070ccd9883" UNIQUE ("quizId", "questionId"), CONSTRAINT "PK_ec0447fd30d9f5c182e7653bfd3" PRIMARY KEY ("id"));
CREATE TABLE "attempts" ("id" SERIAL NOT NULL, "studentId" integer NOT NULL, "quizId" integer NOT NULL, "title" character varying NOT NULL, "snapshot" jsonb NOT NULL, "total" integer NOT NULL, "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "deadline" TIMESTAMP WITH TIME ZONE NOT NULL, "finishedAt" TIMESTAMP WITH TIME ZONE, "score" integer, "manualReview" boolean NOT NULL DEFAULT true, "marks" jsonb, CONSTRAINT "PK_295ca261e361fd2fd217754dcac" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "IDX_81a43b78827ecaf8a14e2df53c" ON "attempts" ("studentId", "quizId") WHERE "finishedAt" IS NULL;
CREATE TABLE "answers" ("id" SERIAL NOT NULL, "attemptId" integer NOT NULL, "questionId" integer NOT NULL, "choice" integer NOT NULL, "response" jsonb, CONSTRAINT "UQ_47a0063a0ec59a5cc83ded0be78" UNIQUE ("attemptId", "questionId"), CONSTRAINT "PK_9c32cec6c71e06da0254f2226c6" PRIMARY KEY ("id"));
CREATE TABLE "study_groups" ("id" SERIAL NOT NULL, "ownerId" integer NOT NULL, "name" character varying NOT NULL, CONSTRAINT "UQ_5c70f17ca822e8c6c6645fb990d" UNIQUE ("ownerId", "name"), CONSTRAINT "PK_d3c236286b727d74553c7a88dc3" PRIMARY KEY ("id"));
CREATE TABLE "group_members" ("id" SERIAL NOT NULL, "groupId" integer NOT NULL, "studentId" integer NOT NULL, CONSTRAINT "UQ_edd8fbd9642623eff3c2da7e1d3" UNIQUE ("groupId", "studentId"), CONSTRAINT "PK_86446139b2c96bfd0f3b8638852" PRIMARY KEY ("id"));
CREATE TABLE "quiz_groups" ("id" SERIAL NOT NULL, "quizId" integer NOT NULL, "groupId" integer NOT NULL, CONSTRAINT "UQ_54501be71044b36ec1d13b059ec" UNIQUE ("quizId", "groupId"), CONSTRAINT "PK_c414e307b25d3f511816cb2d73c" PRIMARY KEY ("id"));
CREATE TABLE "quiz_students" ("id" SERIAL NOT NULL, "quizId" integer NOT NULL, "studentId" integer NOT NULL, CONSTRAINT "UQ_4a02011d52249d9d6737b12b208" UNIQUE ("quizId", "studentId"), CONSTRAINT "PK_04ebc46345259736f4e8197ed19" PRIMARY KEY ("id"));
CREATE TABLE "notifications" ("id" SERIAL NOT NULL, "quizId" integer NOT NULL, "studentId" integer NOT NULL, "title" character varying NOT NULL, "groups" jsonb NOT NULL, "status" character varying NOT NULL DEFAULT 'pending', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "sentAt" TIMESTAMP WITH TIME ZONE, "tries" integer NOT NULL DEFAULT '0', "nextTry" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "messageId" integer, "needsEdit" boolean NOT NULL DEFAULT false, "revoked" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id"));
CREATE INDEX "IDX_ffac31cb2aeb6f2ff2bae0aee8" ON "notifications" ("status", "nextTry") ;
CREATE UNIQUE INDEX "IDX_a9d3eb1e5060e79f746759a2ff" ON "notifications" ("quizId", "studentId") WHERE "revoked" = false;
ALTER TABLE "telegram_links" ADD CONSTRAINT "FK_8e3618015714ee6f668ae5bc1c2" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "questions" ADD CONSTRAINT "FK_a5837fd196f804c6fda69beb34f" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quizzes" ADD CONSTRAINT "FK_4c665974bc1953517a4be879f74" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quiz_questions" ADD CONSTRAINT "FK_8889ccc5a40989ea308a588870e" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quiz_questions" ADD CONSTRAINT "FK_2deb89a4271b6f0e1aa30c2b07a" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "attempts" ADD CONSTRAINT "FK_de4b968a8b6979ff4d4a6c38a51" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "attempts" ADD CONSTRAINT "FK_f1246426f57a518bb0e93b50656" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "answers" ADD CONSTRAINT "FK_0becc7e6bc7085c84cf2e289ca0" FOREIGN KEY ("attemptId") REFERENCES "attempts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "answers" ADD CONSTRAINT "FK_c38697a57844f52584abdb878d7" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "study_groups" ADD CONSTRAINT "FK_04bdbe1d4f1d1958fca25b96771" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "group_members" ADD CONSTRAINT "FK_1aa8d31831c3126947e7a713c2b" FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "group_members" ADD CONSTRAINT "FK_2dfea442b023ec05713bd37f118" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quiz_groups" ADD CONSTRAINT "FK_0266042ba80ec9e4e783cbb0a7a" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quiz_groups" ADD CONSTRAINT "FK_3dac26ec8cb227d64a4ca9c87af" FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quiz_students" ADD CONSTRAINT "FK_65e66a16b853f8f014ea31803c6" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "quiz_students" ADD CONSTRAINT "FK_22697351c4a8f1d2be37048c5b7" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "notifications" ADD CONSTRAINT "FK_f0b00d378d88d5a0bb39fc464a5" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "notifications" ADD CONSTRAINT "FK_0aa7234f407f2b991cdf2e5afc2" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
INSERT INTO "users" SELECT * FROM json_populate_recordset(NULL::"users", '[{"id":1,"name":"Анна Смирнова","emailVerified":true,"email":"teacher@example.test","password":"$2b$10$ANTQVrXkI3RXqj21jRRYP.NC9FzqB4tXewSokPAIJNahHxDQAD7n6","role":"teacher"},
 {"id":2,"name":"Иван Петров","emailVerified":true,"email":"student@example.test","password":"$2b$10$ANTQVrXkI3RXqj21jRRYP.NC9FzqB4tXewSokPAIJNahHxDQAD7n6","role":"student"}]'::json);
SELECT setval(pg_get_serial_sequence('users', 'id'), max(id)) FROM "users";
INSERT INTO "questions" SELECT * FROM json_populate_recordset(NULL::"questions", '[{"id":1,"ownerId":1,"text":"Чему равно число подмножеств множества из трёх элементов?","kind":"single","options":["3", "6", "8"],"correct":2,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":2,"ownerId":1,"text":"Когда конъюнкция двух высказываний истинна?","kind":"single","options":["Оба истинны", "Любое истинно", "Оба ложны"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":3,"ownerId":1,"text":"Сколько перестановок у трёх различных элементов?","kind":"single","options":["3", "6", "9"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":4,"ownerId":1,"text":"Какая система сопоставляет доменные имена с IP-адресами?","kind":"single","options":["FTP", "DNS", "SSH"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":5,"ownerId":1,"text":"Сколько бит в адресе IPv4?","kind":"single","options":["32", "64", "128"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":6,"ownerId":1,"text":"Какое устройство соединяет разные IP-сети?","kind":"single","options":["Повторитель", "Маршрутизатор", "Концентратор"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":7,"ownerId":1,"text":"Какой язык задаёт структуру веб-страницы?","kind":"single","options":["HTML", "CSS", "SQL"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":8,"ownerId":1,"text":"Что задаёт внешний вид страницы?","kind":"single","options":["HTTP", "CSS", "JSON"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":9,"ownerId":1,"text":"Что означает HTTP-код 404?","kind":"single","options":["Успех", "Перенаправление", "Ресурс не найден"],"correct":2,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":10,"ownerId":1,"text":"Какое свойство CSS задаёт цвет текста?","kind":"single","options":["color", "display", "padding"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":11,"ownerId":1,"text":"Какую дисциплину использует стек?","kind":"single","options":["FIFO", "LIFO", "Случайный выбор"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":12,"ownerId":1,"text":"Какова сложность двоичного поиска в отсортированном массиве в худшем случае?","kind":"single","options":["O(log n)", "O(n²)", "O(1)"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":13,"ownerId":1,"text":"Сколько рёбер в дереве из 5 вершин?","kind":"single","options":["5", "10", "4"],"correct":2,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":14,"ownerId":1,"text":"Какой оператор выбирает строки из таблицы?","kind":"single","options":["SELECT", "UPDATE", "INSERT"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":15,"ownerId":1,"text":"Какое условие оставляет только строки без значения поля age?","kind":"single","options":["age = 0", "age IS NULL", "age = NULL"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":16,"ownerId":1,"text":"Что обеспечивает первичный ключ?","kind":"single","options":["Сортировку", "Уникальность идентификатора", "Шифрование"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":17,"ownerId":1,"text":"Какой оператор группирует строки?","kind":"single","options":["ORDER BY", "WHERE", "GROUP BY"],"correct":2,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":18,"ownerId":1,"text":"Какое значение вернёт 7 % 3 в JavaScript?","kind":"single","options":["2", "1", "3", "0"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":19,"ownerId":1,"text":"Какой тип данных хранит значения true и false?","kind":"single","options":["Строка", "Число", "Логический"],"correct":2,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":20,"ownerId":1,"text":"Какая конструкция повторяет блок кода?","kind":"single","options":["Цикл", "Условие", "Импорт"],"correct":0,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":21,"ownerId":1,"text":"С какого индекса начинается массив в JavaScript?","kind":"single","options":["1", "0", "−1"],"correct":1,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null},
 {"id":22,"ownerId":1,"text":"Как объявить константу в JavaScript?","kind":"single","options":["let", "var", "const"],"correct":2,"correctChoices":[],"acceptedAnswers":[],"image":null,"deletedAt":null}]'::json);
SELECT setval(pg_get_serial_sequence('questions', 'id'), max(id)) FROM "questions";
INSERT INTO "quizzes" SELECT * FROM json_populate_recordset(NULL::"quizzes", '[{"id":1,"ownerId":1,"title":"Дискретная математика","minutes":20,"cover":5,"coverImage":null,"published":true,"audience":"all","deletedAt":null},
 {"id":2,"ownerId":1,"title":"Компьютерные сети","minutes":10,"cover":4,"coverImage":null,"published":false,"audience":"all","deletedAt":null},
 {"id":3,"ownerId":1,"title":"Веб-разработка","minutes":25,"cover":3,"coverImage":null,"published":true,"audience":"all","deletedAt":null},
 {"id":4,"ownerId":1,"title":"Алгоритмы и структуры данных","minutes":30,"cover":2,"coverImage":null,"published":false,"audience":"all","deletedAt":null},
 {"id":5,"ownerId":1,"title":"Базы данных и SQL","minutes":15,"cover":1,"coverImage":null,"published":true,"audience":"all","deletedAt":null},
 {"id":6,"ownerId":1,"title":"Основы программирования","minutes":20,"cover":0,"coverImage":null,"published":true,"audience":"all","deletedAt":null}]'::json);
SELECT setval(pg_get_serial_sequence('quizzes', 'id'), max(id)) FROM "quizzes";
INSERT INTO "quiz_questions" SELECT * FROM json_populate_recordset(NULL::"quiz_questions", '[{"id":1,"quizId":1,"questionId":1,"position":0},
 {"id":2,"quizId":1,"questionId":2,"position":1},
 {"id":3,"quizId":1,"questionId":3,"position":2},
 {"id":4,"quizId":2,"questionId":4,"position":0},
 {"id":5,"quizId":2,"questionId":5,"position":1},
 {"id":6,"quizId":2,"questionId":6,"position":2},
 {"id":7,"quizId":3,"questionId":7,"position":0},
 {"id":8,"quizId":3,"questionId":8,"position":1},
 {"id":9,"quizId":3,"questionId":9,"position":2},
 {"id":10,"quizId":3,"questionId":10,"position":3},
 {"id":11,"quizId":4,"questionId":11,"position":0},
 {"id":12,"quizId":4,"questionId":12,"position":1},
 {"id":13,"quizId":4,"questionId":13,"position":2},
 {"id":14,"quizId":5,"questionId":14,"position":0},
 {"id":15,"quizId":5,"questionId":15,"position":1},
 {"id":16,"quizId":5,"questionId":16,"position":2},
 {"id":17,"quizId":5,"questionId":17,"position":3},
 {"id":18,"quizId":6,"questionId":18,"position":0},
 {"id":19,"quizId":6,"questionId":19,"position":1},
 {"id":20,"quizId":6,"questionId":20,"position":2},
 {"id":21,"quizId":6,"questionId":21,"position":3},
 {"id":22,"quizId":6,"questionId":22,"position":4}]'::json);
SELECT setval(pg_get_serial_sequence('quiz_questions', 'id'), max(id)) FROM "quiz_questions";
INSERT INTO "attempts" SELECT * FROM json_populate_recordset(NULL::"attempts", '[{"id":1,"studentId":2,"quizId":3,"title":"Веб-разработка","snapshot":[{"id": 7, "kind": "single", "text": "Какой язык задаёт структуру веб-страницы?", "image": null, "correct": 0, "options": ["HTML", "CSS", "SQL"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 8, "kind": "single", "text": "Что задаёт внешний вид страницы?", "image": null, "correct": 1, "options": ["HTTP", "CSS", "JSON"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 9, "kind": "single", "text": "Что означает HTTP-код 404?", "image": null, "correct": 2, "options": ["Успех", "Перенаправление", "Ресурс не найден"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 10, "kind": "single", "text": "Какое свойство CSS задаёт цвет текста?", "image": null, "correct": 0, "options": ["color", "display", "padding"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}],"total":4,"startedAt":"2026-12-16T17:50:57.451+08:00","deadline":"2026-12-16T18:15:57.451+08:00","finishedAt":"2026-12-16T17:54:57.451+08:00","score":3,"manualReview":true,"marks":null},
 {"id":2,"studentId":2,"quizId":5,"title":"Базы данных и SQL","snapshot":[{"id": 14, "kind": "single", "text": "Какой оператор выбирает строки из таблицы?", "image": null, "correct": 0, "options": ["SELECT", "UPDATE", "INSERT"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 15, "kind": "single", "text": "Какое условие оставляет только строки без значения поля age?", "image": null, "correct": 1, "options": ["age = 0", "age IS NULL", "age = NULL"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 16, "kind": "single", "text": "Что обеспечивает первичный ключ?", "image": null, "correct": 1, "options": ["Сортировку", "Уникальность идентификатора", "Шифрование"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 17, "kind": "single", "text": "Какой оператор группирует строки?", "image": null, "correct": 2, "options": ["ORDER BY", "WHERE", "GROUP BY"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}],"total":4,"startedAt":"2026-12-16T19:50:57.468+08:00","deadline":"2026-12-16T20:05:57.468+08:00","finishedAt":"2026-12-16T19:54:57.468+08:00","score":3,"manualReview":true,"marks":null},
 {"id":3,"studentId":2,"quizId":6,"title":"Основы программирования","snapshot":[{"id": 18, "kind": "single", "text": "Какое значение вернёт 7 % 3 в JavaScript?", "image": null, "correct": 1, "options": ["2", "1", "3", "0"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 19, "kind": "single", "text": "Какой тип данных хранит значения true и false?", "image": null, "correct": 2, "options": ["Строка", "Число", "Логический"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 20, "kind": "single", "text": "Какая конструкция повторяет блок кода?", "image": null, "correct": 0, "options": ["Цикл", "Условие", "Импорт"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 21, "kind": "single", "text": "С какого индекса начинается массив в JavaScript?", "image": null, "correct": 1, "options": ["1", "0", "−1"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}, {"id": 22, "kind": "single", "text": "Как объявить константу в JavaScript?", "image": null, "correct": 2, "options": ["let", "var", "const"], "ownerId": 1, "deletedAt": null, "correctChoices": [], "acceptedAnswers": []}],"total":5,"startedAt":"2026-12-16T20:50:57.473+08:00","deadline":"2026-12-16T21:10:57.473+08:00","finishedAt":"2026-12-16T20:54:57.473+08:00","score":4,"manualReview":true,"marks":null}]'::json);
SELECT setval(pg_get_serial_sequence('attempts', 'id'), max(id)) FROM "attempts";
INSERT INTO "answers" SELECT * FROM json_populate_recordset(NULL::"answers", '[{"id":1,"attemptId":1,"questionId":7,"choice":1,"response":null},
 {"id":2,"attemptId":1,"questionId":8,"choice":1,"response":null},
 {"id":3,"attemptId":1,"questionId":9,"choice":2,"response":null},
 {"id":4,"attemptId":1,"questionId":10,"choice":0,"response":null},
 {"id":5,"attemptId":2,"questionId":14,"choice":1,"response":null},
 {"id":6,"attemptId":2,"questionId":15,"choice":1,"response":null},
 {"id":7,"attemptId":2,"questionId":16,"choice":1,"response":null},
 {"id":8,"attemptId":2,"questionId":17,"choice":2,"response":null},
 {"id":9,"attemptId":3,"questionId":18,"choice":2,"response":null},
 {"id":10,"attemptId":3,"questionId":19,"choice":2,"response":null},
 {"id":11,"attemptId":3,"questionId":20,"choice":0,"response":null},
 {"id":12,"attemptId":3,"questionId":21,"choice":1,"response":null},
 {"id":13,"attemptId":3,"questionId":22,"choice":2,"response":null}]'::json);
SELECT setval(pg_get_serial_sequence('answers', 'id'), max(id)) FROM "answers";
COMMIT;
