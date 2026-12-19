import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { DataSource, In } from 'typeorm';
import { AuthGuard, Session, TeacherGuard } from './auth';
import { lockOwner, recipients, validateStudents } from './audience';
import { syncAudience } from './audience-sync';
import { GroupMember, Notification, Quiz, QuizGroup, StudyGroup, User } from './models';

class GroupDto {
  @ApiProperty() @IsString() @Length(1, 80) @Matches(/\S/) name!: string;
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  studentIds!: number[];
}

@ApiBearerAuth()
@UseGuards(AuthGuard, TeacherGuard)
@Controller()
export class GroupsController {
  constructor(private db: DataSource) {}

  @Get('students') students() {
    return this.db.getRepository(User).find({
      where: { role: 'student' },
      select: { id: true, name: true, email: true },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  @Get('groups') async list(@Req() r: Session) {
    const groups = await this.db.getRepository(StudyGroup).find({
      where: { ownerId: r.user.id },
      order: { name: 'ASC' },
    });
    const members = await this.db.getRepository(GroupMember).find({
      where: { groupId: In(groups.map((g) => g.id)) },
      order: { id: 'ASC' },
    });
    return groups.map(({ id, name }) => ({
      id,
      name,
      studentIds: members.filter((row) => row.groupId === id).map((row) => row.studentId),
    }));
  }

  @Post('groups') create(@Req() r: Session, @Body() dto: GroupDto) {
    return this.save(r.user.id, dto);
  }

  @Put('groups/:id') edit(
    @Req() r: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GroupDto,
  ) {
    return this.save(r.user.id, dto, id);
  }

  private save(ownerId: number, dto: GroupDto, id?: number) {
    return this.db.transaction(async (m) => {
      await lockOwner(m, ownerId);
      if (id !== undefined && !(await m.existsBy(StudyGroup, { id, ownerId })))
        throw new NotFoundException('Группа не найдена');
      const name = dto.name.trim();
      const sameName = await m.findOneBy(StudyGroup, { name, ownerId });
      if (sameName && sameName.id !== id)
        throw new ConflictException('Группа с таким названием уже есть');
      const { studentIds } = dto;
      await validateStudents(m, studentIds);
      const links = id === undefined ? [] : await m.findBy(QuizGroup, { groupId: id });
      const quizzes = links.length
        ? await m
            .createQueryBuilder(Quiz, 'quiz')
            .where({ id: In(links.map((item) => item.quizId)), ownerId, published: true })
            .orderBy('quiz.id')
            .setLock('pessimistic_write')
            .getMany()
        : [];
      const before = new Map<number, Map<number, string[]>>();
      for (const quiz of quizzes) before.set(quiz.id, await recipients(m, quiz));

      const group = await m.save(StudyGroup, { id, ownerId, name });
      const groupId = group.id;
      await m.delete(GroupMember, { groupId });
      if (studentIds.length)
        await m.insert(
          GroupMember,
          studentIds.map((studentId) => ({ groupId, studentId })),
        );
      for (const quiz of quizzes) await syncAudience(m, quiz, before.get(quiz.id)!);
      return { id: groupId, name, studentIds };
    });
  }

  @Delete('groups/:id') remove(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    return this.db.transaction(async (m) => {
      const ownerId = r.user.id;
      await lockOwner(m, ownerId);
      if (!(await m.existsBy(StudyGroup, { id, ownerId })))
        throw new NotFoundException('Группа не найдена');
      if (await m.existsBy(QuizGroup, { groupId: id }))
        throw new ConflictException('Сначала уберите группу из назначений тестов и черновиков');
      await m.delete(StudyGroup, { id, ownerId });
      return { id };
    });
  }
}

export async function notificationHistory(db: DataSource, ownerId: number) {
  // В истории остаются и уведомления о впоследствии удалённых тестах.
  const rows = await db
    .getRepository(Notification)
    .createQueryBuilder('note')
    .withDeleted()
    .innerJoin('note.quiz', 'quiz', 'quiz.ownerId = :ownerId', { ownerId })
    .innerJoinAndSelect('note.student', 'student')
    .orderBy('note.id', 'DESC')
    .getMany();
  return rows.map(
    ({ id, quizId, title, studentId, student, groups, status, createdAt, sentAt, revoked }) => ({
      id,
      quizId,
      title,
      studentId,
      student: student.name,
      groups,
      status,
      createdAt,
      sentAt,
      revoked,
    }),
  );
}

@ApiBearerAuth()
@UseGuards(AuthGuard, TeacherGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private db: DataSource) {}
  @Get() list(@Req() r: Session) {
    return notificationHistory(this.db, r.user.id);
  }
}
