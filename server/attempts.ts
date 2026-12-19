import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  UseGuards,
  Req,
  Param,
  ParseIntPipe,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsObject,
  Min,
  ValidateNested,
} from 'class-validator';
import { DataSource, EntityManager, In, IsNull, LessThanOrEqual } from 'typeorm';
import { AuthGuard, Session, TeacherGuard } from './auth';
import { Answer, Attempt, Choice, Quiz, QuizQuestion, User } from './models';
import { canTakeQuiz } from './audience';
import { isCorrect, summarize, validateChoice } from './grading';

class AnswerDto {
  @ApiProperty() @IsInt() @Min(1) questionId!: number;
  @ApiProperty({
    description:
      'Индекс, список индексов или текст. Пустой список или пустая строка снимают ответ.',
    oneOf: [
      { type: 'integer', minimum: 0, maximum: 19 },
      {
        type: 'array',
        uniqueItems: true,
        maxItems: 20,
        items: { type: 'integer', minimum: 0, maximum: 19 },
      },
      { type: 'string', maxLength: 240 },
    ],
  })
  @IsDefined()
  choice!: Choice;
}

class MarkDto {
  @ApiProperty() @IsInt() @Min(1) questionId!: number;
  @ApiProperty() @IsBoolean() correct!: boolean;
}

class GradeDto {
  @ApiProperty({
    type: [MarkDto],
    maxItems: 50,
    description: 'По одной отметке для каждого непустого свободного ответа',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MarkDto)
  marks!: MarkDto[];
}

function result(attempt: Attempt, choices: Record<number, Choice>) {
  return summarize(
    attempt.snapshot.map((q) => ({ ...q, choice: choices[q.id] })),
    attempt,
  );
}

async function finish(
  m: EntityManager,
  attempt: Attempt,
  choices: Record<number, Choice>,
  now: Date,
) {
  attempt.finishedAt = now >= attempt.deadline ? attempt.deadline : now;
  attempt.score = result(attempt, choices).score;
  await m.update(Attempt, attempt.id, { score: attempt.score, finishedAt: attempt.finishedAt });
}

async function savedChoices(m: EntityManager, attemptId: number): Promise<Record<number, Choice>> {
  const answers = await m.findBy(Answer, { attemptId });
  return Object.fromEntries(answers.map((x) => [x.questionId, x.response ?? x.choice]));
}

// Снятие публикации или исключение студента закрывает его попытку вместе
// с изменением прав. Повторное назначение не открывает старые ответы для записи.
export async function finishRevoked(m: EntityManager, quizId: number, removed: number[]) {
  if (!removed.length) return;
  const open = await m
    .createQueryBuilder(Attempt, 'a')
    .addSelect('a.snapshot')
    .where({ quizId, studentId: In(removed), finishedAt: IsNull() })
    .orderBy('a.id')
    .setLock('pessimistic_write')
    .getMany();
  const now = new Date();
  for (const attempt of open) await finish(m, attempt, await savedChoices(m, attempt.id), now);
}

@Injectable()
export class Attempts implements OnModuleInit, OnModuleDestroy {
  constructor(private db: DataSource) {}
  private timer?: NodeJS.Timeout;
  onModuleInit() {
    this.timer = setInterval(() => this.expire().catch((error) => Logger.error(error)), 5000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async expire() {
    const overdue = await this.db.getRepository(Attempt).find({
      where: { finishedAt: IsNull(), deadline: LessThanOrEqual(new Date()) },
      select: { id: true, studentId: true },
    });
    for (const item of overdue) await this.access(item.studentId, item.id);
  }
  async start(user: User, quizId: number) {
    if (user.role !== 'student') throw new ForbiddenException('Тесты проходят студенты');
    await this.expire();
    return this.db.transaction(async (m) => {
      // Сериализуем повторный запуск из нескольких вкладок одного студента.
      await m.findOne(User, { where: { id: user.id }, lock: { mode: 'for_no_key_update' } });
      const quiz = await m.findOne(Quiz, {
        where: { id: quizId, published: true },
        lock: { mode: 'pessimistic_read' },
      });
      if (!quiz || !(await canTakeQuiz(m, quiz, user.id)))
        throw new NotFoundException('Тест недоступен');
      const studentId = user.id;
      const active = await m.findOneBy(Attempt, { studentId, quizId, finishedAt: IsNull() });
      if (active) return { id: active.id };
      const links = await m.find(QuizQuestion, {
        where: { quizId },
        relations: { question: true },
        order: { position: 'ASC' },
      });
      if (!links.length) throw new BadRequestException('Нет вопросов');
      const snapshot = links.map(
        ({ question: { id, text, kind, options, correct, correctChoices, image } }) => ({
          id,
          text,
          kind,
          options,
          image,
          ...(kind === 'text' ? {} : { correct, correctChoices }),
        }),
      );
      const startedAt = new Date();
      const deadline = new Date(startedAt.getTime() + quiz.minutes * 60000);
      const attempt = await m.save(Attempt, {
        studentId,
        quizId,
        title: quiz.title,
        snapshot,
        startedAt,
        deadline,
        total: snapshot.length,
      });
      return { id: attempt.id };
    });
  }
  async history(user: User) {
    await this.expire();
    const teacher = user.role === 'teacher';
    // Для текста достаточно признака наличия ответа (индекс-заглушка 0 или NULL).
    // Фотографии, формулировки и текстовые ответы в журнал не загружаются.
    const query = this.db
      .createQueryBuilder(Attempt, 'a')
      .withDeleted()
      .innerJoin('a.student', 'student')
      .addSelect(['student.id', 'student.name'])
      .addSelect(
        `(
        SELECT COALESCE(jsonb_agg(to_jsonb(q) || jsonb_build_object(
          'choice', CASE WHEN q.kind = 'text' THEN to_jsonb(ans.choice)
                         ELSE COALESCE(ans.response, to_jsonb(ans.choice)) END
        )), '[]'::jsonb)
        FROM jsonb_to_recordset(a.snapshot)
          AS q(id integer, kind text, correct integer, "correctChoices" jsonb)
        LEFT JOIN answers ans ON ans."attemptId" = a.id AND ans."questionId" = q.id
      )`,
        'items',
      )
      .orderBy('a.id', 'DESC');
    if (teacher) query.innerJoin('a.quiz', 'quiz').where('quiz.ownerId = :id', { id: user.id });
    else query.where('a.studentId = :id', { id: user.id });
    const { entities, raw } = await query.getRawAndEntities<{
      a_id: number;
      items: Parameters<typeof summarize>[0];
    }>();
    const items = new Map(raw.map((row) => [row.a_id, row.items]));
    return entities.map((a) => {
      const { student, marks: _marks, ...summary } = a;
      const { score, gradedTotal, unanswered, pendingReview } = summarize(items.get(a.id)!, a);
      return {
        ...summary,
        student: student.name,
        gradedTotal,
        score,
        pendingReview,
        unanswered: teacher && a.finishedAt ? unanswered : undefined,
      };
    });
  }
  private async forReview(m: EntityManager, user: User, id: number, lock = false) {
    if (user.role !== 'teacher') throw new ForbiddenException('Только для преподавателей');
    // Удаление теста из каталога не удаляет его из журнала владельца.
    const query = m
      .createQueryBuilder(Attempt, 'a')
      .withDeleted()
      .innerJoin('a.quiz', 'quiz')
      .addSelect('a.snapshot')
      .where('a.id = :id AND quiz.ownerId = :ownerId AND a.finishedAt IS NOT NULL', {
        id,
        ownerId: user.id,
      });
    if (lock) query.setLock('pessimistic_write', undefined, ['a']);
    const attempt = await query.getOne();
    if (!attempt) throw new NotFoundException('Завершённая попытка не найдена');
    return { attempt, choices: await savedChoices(m, id) };
  }
  private report(attempt: Attempt, choices: Record<number, Choice>) {
    return {
      id: attempt.id,
      manualReview: attempt.manualReview,
      total: attempt.total,
      ...result(attempt, choices),
      questions: attempt.snapshot.map((q) => ({
        id: q.id,
        text: q.text,
        options: q.options,
        image: q.image,
        kind: q.kind ?? 'single',
        ...(q.kind === 'text'
          ? {}
          : { correct: q.correct, correctChoices: q.correctChoices ?? [] }),
        choice: choices[q.id] ?? null,
        isCorrect: isCorrect(q, choices[q.id], attempt),
      })),
    };
  }
  async review(user: User, id: number) {
    const { attempt, choices } = await this.forReview(this.db.manager, user, id);
    return this.report(attempt, choices);
  }
  grade(user: User, id: number, dto: GradeDto) {
    return this.db.transaction(async (m) => {
      const { attempt, choices } = await this.forReview(m, user, id, true);
      if (!result(attempt, choices).pendingReview)
        throw new ConflictException('Попытка не ожидает проверки');
      const required = new Set(
        attempt.snapshot.filter((q) => q.kind === 'text' && choices[q.id] != null).map((q) => q.id),
      );
      if (
        dto.marks.length !== required.size ||
        dto.marks.some((mark) => !required.delete(mark.questionId))
      )
        throw new BadRequestException('Оцените каждый непустой свободный ответ ровно один раз');

      // Пустой объект фиксирует явную проверку даже при пропуске всех ответов.
      attempt.marks = Object.fromEntries(dto.marks.map((mark) => [mark.questionId, mark.correct]));
      const report = this.report(attempt, choices);
      await m.update(Attempt, id, { marks: attempt.marks, score: report.score });
      return report;
    });
  }
  access(studentId: number, id: number, action?: AnswerDto | 'finish') {
    return this.db.transaction(async (m: EntityManager) => {
      const a = await m
        .createQueryBuilder(Attempt, 'a')
        .addSelect('a.snapshot')
        .where({ id, studentId })
        .setLock('pessimistic_write')
        .getOne();
      if (!a) throw new NotFoundException('Попытка не найдена');
      const now = new Date();
      const expired = now >= a.deadline;
      if (!a.finishedAt && !expired && action && action !== 'finish') {
        const q = a.snapshot.find((q) => q.id === action.questionId);
        if (!q) throw new BadRequestException('Проверьте выбранный вопрос');
        const choice = validateChoice(q, action.choice);
        const key = { attemptId: id, questionId: q.id };
        if (choice === null) await m.delete(Answer, key);
        else {
          // Целый индекс остаётся в старом столбце, новые типы храним в JSONB.
          const value =
            typeof choice === 'number'
              ? { choice, response: null }
              : { choice: 0, response: choice };
          await m.upsert(Answer, { ...key, ...value }, ['attemptId', 'questionId']);
        }
      }
      const choices = await savedChoices(m, id);
      if (!a.finishedAt && (expired || action === 'finish')) {
        await finish(m, a, choices, now);
      }
      const { snapshot, marks: _marks, ...summary } = a;
      // Старые сохранённые баллы за текст оставляем в БД. В ответе действуют
      // те же правила, что при открытии журнала и разбора преподавателем.
      const { score, gradedTotal, pendingReview } = result(a, choices);
      return {
        ...summary,
        gradedTotal,
        score,
        pendingReview,
        serverTime: now,
        choices,
        questions: a.finishedAt
          ? []
          : snapshot.map(({ id, text, kind = 'single', options, image }) => ({
              id,
              text,
              kind,
              options,
              image,
            })),
      };
    });
  }
}

@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('attempts')
export class AttemptsController {
  constructor(private service: Attempts) {}
  @Get() history(@Req() r: Session) {
    return this.service.history(r.user);
  }
  @Post('start/:quizId') start(@Req() r: Session, @Param('quizId', ParseIntPipe) id: number) {
    return this.service.start(r.user, id);
  }
  @Get(':id') get(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    return this.service.access(r.user.id, id);
  }
  @UseGuards(TeacherGuard)
  @Get(':id/review')
  review(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    return this.service.review(r.user, id);
  }
  @UseGuards(TeacherGuard)
  @Post(':id/grade')
  grade(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Body() dto: GradeDto) {
    return this.service.grade(r.user, id, dto);
  }
  @Put(':id/answer') answer(
    @Req() r: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AnswerDto,
  ) {
    return this.service.access(r.user.id, id, dto);
  }
  @Post(':id/finish') finish(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    return this.service.access(r.user.id, id, 'finish');
  }
}
