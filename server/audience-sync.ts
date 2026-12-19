import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { finishRevoked } from './attempts';
import { recipients } from './audience';
import { Notification, Quiz } from './models';

// Вызывается внутри той же транзакции, что и правка теста / состава группы.
// Сообщения отправляет отдельный обработчик только после фиксации данных.
export async function syncAudience(
  m: EntityManager,
  quiz: Quiz,
  before: Map<number, string[]>,
  options: { changed?: boolean; validate?: boolean } = {},
) {
  const after = await recipients(m, quiz);
  if (options.validate && quiz.published && quiz.audience === 'selected' && !after.size)
    throw new BadRequestException('В выбранных группах пока нет студентов');

  const quizId = quiz.id;
  const removed = Array.from(before.keys()).filter((id) => !after.has(id));
  await finishRevoked(m, quizId, removed);

  const existing = await m
    .createQueryBuilder(Notification, 'n')
    .where({ quizId, revoked: false })
    .orderBy('n.id')
    .setLock('pessimistic_write')
    .getMany();
  for (const note of existing) {
    const groups = after.get(note.studentId);
    const sent = note.status === 'sent';
    const edit = sent && note.messageId !== null;
    if (!groups) {
      await m.update(Notification, note.id, {
        revoked: true,
        status: sent ? 'sent' : 'cancelled',
        needsEdit: edit,
        tries: 0,
        nextTry: new Date(),
      });
    } else if (
      options.changed ||
      note.title !== quiz.title ||
      JSON.stringify(groups) !== JSON.stringify(note.groups)
    ) {
      await m.update(Notification, note.id, {
        title: quiz.title,
        groups,
        ...(edit ? { needsEdit: true, tries: 0, nextTry: new Date() } : {}),
      });
    }
  }
  const additions = Array.from(after)
    .filter(([id]) => !before.has(id))
    .map(([studentId, groups]) => ({ quizId, studentId, groups, title: quiz.title }));
  for (let offset = 0; offset < additions.length; offset += 500) {
    await m.insert(Notification, additions.slice(offset, offset + 500));
  }
}
