import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { GroupMember, Quiz, QuizGroup, QuizStudent, StudyGroup, User } from './models';

// Сохранение теста и изменение состава группы одного преподавателя не должны
// одновременно пересчитывать одних и тех же получателей.
export async function lockOwner(m: EntityManager, ownerId: number) {
  const owner = await m.findOne(User, {
    where: { id: ownerId, role: 'teacher' },
    lock: { mode: 'for_no_key_update' },
  });
  if (!owner) throw new ForbiddenException('Только для преподавателей');
}

export async function validateStudents(m: EntityManager, studentIds: number[]) {
  if (
    studentIds.length &&
    (await m.countBy(User, { id: In(studentIds), role: 'student' })) !== studentIds.length
  )
    throw new BadRequestException('Проверьте выбранных студентов');
}

// Один предикат для каталога и запуска. Ссылки из Telegram проходят те же проверки.
export function visibleQuizzes(m: EntityManager, studentId: number) {
  const personal = m
    .createQueryBuilder(QuizStudent, 'personal')
    .select('personal.quizId')
    .where('personal.studentId = :studentId');
  const grouped = m
    .createQueryBuilder(QuizGroup, 'assigned')
    .innerJoin(GroupMember, 'member', 'member.groupId = assigned.groupId')
    .select('assigned.quizId')
    .where('member.studentId = :studentId');
  return m
    .createQueryBuilder(Quiz, 'quiz')
    .where({ published: true })
    .andWhere(
      `(quiz.audience = 'all' OR quiz.id IN (${personal.getQuery()}) OR quiz.id IN (${grouped.getQuery()}))`,
      { studentId },
    );
}

export function canTakeQuiz(m: EntityManager, quiz: Quiz, studentId: number) {
  return visibleQuizzes(m, studentId).andWhere({ id: quiz.id }).getExists();
}

export interface Target {
  audience?: Quiz['audience'];
  studentIds?: number[];
  groupIds?: number[];
}

export async function targets(m: EntityManager, ids: number[]) {
  const quizId = In(ids);
  const personal = await m.find(QuizStudent, { where: { quizId }, order: { id: 'ASC' } });
  const grouped = await m.find(QuizGroup, { where: { quizId }, order: { id: 'ASC' } });
  return (id: number) => ({
    studentIds: personal.filter((x) => x.quizId === id).map((x) => x.studentId),
    groupIds: grouped.filter((x) => x.quizId === id).map((x) => x.groupId),
  });
}

export async function saveTargets(m: EntityManager, quiz: Quiz, target: Target) {
  const { studentIds = [], groupIds = [] } = target;
  if (quiz.audience === 'selected' && !studentIds.length && !groupIds.length)
    throw new BadRequestException('Выберите группу или студента');
  if (quiz.audience === 'all' && (studentIds.length || groupIds.length))
    throw new BadRequestException('Выберите либо всех, либо конкретные группы и студентов');
  await validateStudents(m, studentIds);
  if (
    groupIds.length &&
    (await m.countBy(StudyGroup, { id: In(groupIds), ownerId: quiz.ownerId })) !== groupIds.length
  )
    throw new BadRequestException('Проверьте выбранные группы');

  const quizId = quiz.id;
  await m.delete(QuizStudent, { quizId });
  await m.delete(QuizGroup, { quizId });
  if (studentIds.length)
    await m.insert(
      QuizStudent,
      studentIds.map((studentId) => ({ quizId, studentId })),
    );
  if (groupIds.length)
    await m.insert(
      QuizGroup,
      groupIds.map((groupId) => ({ quizId, groupId })),
    );
}

// При пересечении адресатов отправляем одно сообщение со списком всех групп.
export async function recipients(m: EntityManager, quiz?: Quiz) {
  const members = new Map<number, string[]>();
  if (!quiz?.published || quiz.deletedAt) return members;
  if (quiz.audience === 'all') {
    for (const student of await m.find(User, { where: { role: 'student' }, select: { id: true } }))
      members.set(student.id, []);
    return members;
  }
  const quizId = quiz.id;
  for (const { studentId } of await m.findBy(QuizStudent, { quizId })) members.set(studentId, []);
  const rows = await m
    .createQueryBuilder(GroupMember, 'member')
    .innerJoinAndSelect('member.group', 'study_group')
    .innerJoin(QuizGroup, 'assigned', 'assigned.groupId = member.groupId')
    .where('assigned.quizId = :quizId', { quizId })
    .orderBy('member.groupId', 'ASC')
    .getMany();
  for (const { studentId, group } of rows) {
    const groups = members.get(studentId) ?? [];
    groups.push(group.name);
    members.set(studentId, groups);
  }
  return members;
}
