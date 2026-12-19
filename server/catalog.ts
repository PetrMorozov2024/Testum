import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';
import { DataSource, In, IsNull } from 'typeorm';
import sharp from 'sharp';
import { AuthGuard, Session, TeacherGuard } from './auth';
import { Attempt, Question, Quiz, QuizQuestion } from './models';
import { lockOwner, recipients, saveTargets, targets, visibleQuizzes } from './audience';
import { syncAudience } from './audience-sync';

export class QuestionDto {
  @ApiProperty() @IsString() @Length(3, 600) @Matches(/\S/) text!: string;
  @ApiPropertyOptional({ enum: ['single', 'multiple', 'text'], default: 'single' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['single', 'multiple', 'text'])
  kind?: Question['kind'];
  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    description: '2–20 вариантов, для текста пустой массив',
  })
  @ValidateIf((dto, value) => dto.kind !== 'text' || value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Length(1, 240, { each: true })
  @Matches(/\S/, { each: true })
  options?: string[];
  @ApiPropertyOptional({ minimum: 0, maximum: 19, description: 'Индекс верного ответа для single' })
  @ValidateIf((dto, value) => (dto.kind ?? 'single') === 'single' || value !== undefined)
  @IsInt()
  @Min(0)
  @Max(19)
  correct?: number;
  @ApiPropertyOptional({
    type: [Number],
    maxItems: 20,
    description: 'Индексы верных ответов для multiple',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(19, { each: true })
  correctChoices?: number[];
  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    deprecated: true,
    description: 'Поле старого клиента для text. Переданные образцы не сохраняются.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Length(1, 240, { each: true })
  @Matches(/\S/, { each: true })
  acceptedAnswers?: string[];
  @ApiPropertyOptional({ description: 'Data URL, PNG или JPEG до 1 МБ' })
  @IsOptional()
  @IsString()
  image?: string | null;
}
export class QuizDto {
  @ApiProperty() @IsString() @Length(3, 100) @Matches(/\S/) title!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(180) minutes!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(5) cover!: number;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'PNG или JPEG до 1 МБ в виде Data URL. null возвращает стандартную обложку.',
  })
  @IsOptional()
  @IsString()
  coverImage?: string | null;
  @ApiProperty() @IsBoolean() published!: boolean;
  @ApiPropertyOptional({ enum: ['all', 'selected'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['all', 'selected'])
  audience?: Quiz['audience'];
  @ApiPropertyOptional({ type: [Number] })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  groupIds?: number[];
  @ApiPropertyOptional({ type: [Number] })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  studentIds?: number[];
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  questionIds!: number[];
}

// Внутренние вызовы из бота минуют декораторы Nest.
function teacher(user: Session['user']) {
  if (user.role !== 'teacher') throw new ForbiddenException('Только для преподавателей');
  return user.id;
}

function validateInput(dto: QuizDto | QuestionDto) {
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length)
    throw new BadRequestException('Проверьте заполнение полей');
}

async function parseImage(value?: string | null) {
  if (value == null) return null;
  try {
    const parts = value.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+=*)$/);
    if (!parts) throw Error();
    const bytes = Buffer.from(parts[2], 'base64');
    if (bytes.length > 1048576) throw Error();
    const image = sharp(bytes, { limitInputPixels: 16000000 });
    if ((await image.metadata()).format !== parts[1]) throw Error();
    const output = await image
      .rotate()
      .resize({ width: 1000, height: 800, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: 'white' })
      .jpeg()
      .toBuffer();
    if (output.length > 1048576) throw Error();
    return 'data:image/jpeg;base64,' + output.toString('base64');
  } catch {
    throw new BadRequestException('Нужно изображение PNG или JPEG до 1 МБ и 16 Мп');
  }
}

function bankQuestion({
  acceptedAnswers: _legacy,
  correct,
  correctChoices,
  ...question
}: Question) {
  return question.kind === 'text' ? question : { ...question, correct, correctChoices };
}

@ApiBearerAuth()
@UseGuards(AuthGuard, TeacherGuard)
@Controller('questions')
export class QuestionsController {
  constructor(private db: DataSource) {}
  @Get() async list(@Req() r: Session) {
    const questions = await this.db
      .getRepository(Question)
      .find({ where: { ownerId: teacher(r.user) }, order: { id: 'DESC' } });
    return questions.map(bankQuestion);
  }
  @Post() create(@Req() r: Session, @Body() dto: QuestionDto) {
    return this.save(teacher(r.user), dto);
  }
  @Put(':id') edit(
    @Req() r: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: QuestionDto,
  ) {
    return this.save(teacher(r.user), dto, id);
  }
  private async save(ownerId: number, dto: QuestionDto, id?: number) {
    if (!(dto instanceof QuestionDto)) validateInput(Object.assign(new QuestionDto(), dto));
    const kind = dto.kind ?? 'single';
    const options = (dto.options ?? []).map((s) => s.trim());
    const correct = dto.correct ?? 0;
    const correctChoices = [...(dto.correctChoices ?? [])].sort((a, b) => a - b);
    const text = dto.text.trim();
    if (text.length < 3 || [text, ...options].some((s) => s.includes('\0')))
      throw new BadRequestException('Проверьте текст вопроса и ответов');
    if (
      (kind === 'text' ? options.length !== 0 : options.length < 2) ||
      new Set(options.map((s) => s.toLowerCase())).size !== options.length ||
      (kind === 'single' ? correct >= options.length : correct !== 0)
    )
      throw new BadRequestException('Проверьте варианты и правильный ответ');
    if (
      (kind === 'multiple' ? correctChoices.length < 2 : correctChoices.length !== 0) ||
      new Set(correctChoices).size !== correctChoices.length ||
      correctChoices.some((i) => i >= options.length)
    )
      throw new BadRequestException('Отметьте не менее двух разных правильных вариантов');
    if (kind !== 'text' && dto.acceptedAnswers?.length)
      throw new BadRequestException('У вопроса с выбором не должно быть текстовых ключей');
    const image = await parseImage(dto.image);
    const repo = this.db.getRepository(Question);
    const fields = { text, kind, options, correct, correctChoices, acceptedAnswers: [], image };
    if (id === undefined) return bankQuestion(await repo.save(repo.create({ ownerId, ...fields })));
    if (!(await repo.update({ id, ownerId, deletedAt: IsNull() }, fields)).affected)
      throw new NotFoundException('Вопрос не найден');
    return { id };
  }
  @Delete(':id') async remove(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    return this.db.transaction(async (m) => {
      const q = await m.findOne(Question, {
        where: { id, ownerId: r.user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!q) throw new NotFoundException('Вопрос не найден');
      if (await m.existsBy(QuizQuestion, { questionId: id }))
        throw new ConflictException('Сначала уберите этот вопрос из тестов');
      await m.softDelete(Question, id);
      return { id };
    });
  }
}

@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('quizzes')
export class QuizzesController {
  constructor(private db: DataSource) {}
  @Get() async list(@Req() r: Session) {
    const teacher = r.user.role === 'teacher';
    const quizzes = teacher
      ? await this.db
          .getRepository(Quiz)
          .find({ where: { ownerId: r.user.id }, order: { id: 'DESC' } })
      : await visibleQuizzes(this.db.manager, r.user.id).orderBy('quiz.id', 'DESC').getMany();
    const ids = quizzes.map((q) => q.id);
    const selections = teacher ? await targets(this.db.manager, ids) : undefined;
    const quizId = In(ids);
    const links = await this.db
      .getRepository(QuizQuestion)
      .find({ where: { quizId }, order: { position: 'ASC' } });
    const attempts = await this.db.getRepository(Attempt).find({
      where: teacher ? { quizId } : { quizId, studentId: r.user.id },
      select: { id: true, quizId: true, finishedAt: true },
    });
    return quizzes.map((q) => {
      const questionIds = links.filter((l) => l.quizId === q.id).map((l) => l.questionId);
      const history = attempts.filter((a) => a.quizId === q.id);
      return {
        ...q,
        ...selections?.(q.id),
        questionIds: teacher ? questionIds : undefined,
        count: questionIds.length,
        attempts: history.length,
        activeId: teacher ? undefined : history.find((a) => !a.finishedAt)?.id,
      };
    });
  }
  @UseGuards(TeacherGuard) @Post() create(@Req() r: Session, @Body() dto: QuizDto) {
    return this.save(teacher(r.user), dto);
  }
  @UseGuards(TeacherGuard) @Put(':id') edit(
    @Req() r: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: QuizDto,
  ) {
    return this.save(teacher(r.user), dto, id);
  }
  private async save(ownerId: number, dto: QuizDto, id?: number) {
    if (!(dto instanceof QuizDto)) validateInput(Object.assign(new QuizDto(), dto));
    const { questionIds, title, coverImage, audience, groupIds, studentIds, ...fields } = dto;
    const image = coverImage === undefined ? undefined : await parseImage(coverImage);
    return this.db.transaction(async (m) => {
      if (title.trim().length < 3) throw new BadRequestException('Укажите название от 3 символов');
      await lockOwner(m, ownerId);
      const previous =
        id === undefined
          ? undefined
          : await m.findOne(Quiz, { where: { id, ownerId }, lock: { mode: 'pessimistic_write' } });
      if (id !== undefined && !previous) throw new NotFoundException('Тест не найден');
      const before = await recipients(m, previous ?? undefined);
      // Старый клиент при редактировании может не передать новые поля.
      // Отсутствие всех трёх полей сохраняет прежнюю аудиторию.
      const supplied = groupIds !== undefined || studentIds !== undefined;
      const scope = audience ?? (supplied ? 'selected' : (previous?.audience ?? 'all'));
      const questions = await m
        .createQueryBuilder(Question, 'q')
        .where({ id: In(questionIds), ownerId })
        .setLock('pessimistic_read')
        .getMany();
      if (questions.length !== questionIds.length)
        throw new BadRequestException('Проверьте выбранные вопросы');
      const quiz = await m.save(Quiz, {
        id,
        ownerId,
        audience: scope,
        title: title.trim(),
        ...fields,
        coverImage: image,
      });
      if (!previous || audience !== undefined || supplied)
        await saveTargets(m, quiz, { studentIds, groupIds });
      const oldCount = await m.countBy(QuizQuestion, { quizId: quiz.id });
      await m.delete(QuizQuestion, { quizId: quiz.id });
      await m.insert(
        QuizQuestion,
        questionIds.map((questionId, position) => ({ questionId, position, quizId: quiz.id })),
      );
      await syncAudience(m, quiz, before, {
        validate: true,
        changed: previous?.minutes !== quiz.minutes || oldCount !== questionIds.length,
      });
      return { id: quiz.id };
    });
  }
  @UseGuards(TeacherGuard) @Delete(':id') remove(
    @Req() r: Session,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.db.transaction(async (m) => {
      await lockOwner(m, r.user.id);
      const quiz = await m.findOne(Quiz, {
        where: { id, ownerId: r.user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!quiz) throw new NotFoundException('Тест не найден');
      const before = await recipients(m, quiz);
      await m.softDelete(Quiz, id);
      await syncAudience(m, { ...quiz, published: false }, before);
      await saveTargets(m, { ...quiz, audience: 'all' }, {});
      await m.delete(QuizQuestion, { quizId: id });
      return { id };
    });
  }
}
