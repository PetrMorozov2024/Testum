import { exclusive } from './telegram-lock';
import { Injectable } from '@nestjs/common';
import { DataSource, LessThanOrEqual } from 'typeorm';
import { Notification, Quiz, QuizQuestion } from './models';
import { TelegramLink } from './telegram-models';
import { button, siteButton, TelegramApi, BotError } from './telegram-api';
import { canTakeQuiz } from './audience';

@Injectable()
export class Delivery {
  constructor(
    private db: DataSource,
    private api: TelegramApi,
  ) {}
  // Не отправляем дважды одно назначение при пересечении групп.
  async next() {
    const nextTry = LessThanOrEqual(new Date());
    const candidate = await this.db.getRepository(Notification).findOne({
      where: [
        { status: 'pending', nextTry },
        { status: 'sent', needsEdit: true, nextTry },
      ],
      order: { nextTry: 'ASC', id: 'ASC' },
    });
    if (!candidate) return false;
    return exclusive(candidate.studentId, () =>
      this.db.transaction(async (m) => {
        const n = await m.findOne(Notification, {
          where: [
            { id: candidate.id, status: 'pending', nextTry },
            { id: candidate.id, status: 'sent', needsEdit: true, nextTry },
          ],
          order: { nextTry: 'ASC', id: 'ASC' },
          lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
        });
        if (!n) return false;
        const update = (patch: Partial<Notification>) =>
          m.update(Notification, n.id, patch).then(() => true);
        const edit = n.status === 'sent';
        const link = await m.findOneBy(TelegramLink, { userId: n.studentId });
        if (!link?.chatId || (edit && !n.messageId))
          return update(edit ? { needsEdit: false } : { status: 'unlinked' });
        const quiz = await m.findOneBy(Quiz, { id: n.quizId });
        const available = quiz && !n.revoked && (await canTakeQuiz(m, quiz, n.studentId));
        if (!available && !edit) return update({ status: 'cancelled', revoked: true });
        const count = available ? await m.countBy(QuizQuestion, { quizId: n.quizId }) : 0;
        const groups = n.groups.length ? '\nГруппы — ' + n.groups.join(', ').slice(0, 600) : '';
        const text =
          available && quiz
            ? `Новое тестирование\n\n${quiz.title}${groups}\nВопросов — ${count} · ${quiz.minutes} мин\n\nОтсчёт начнётся после подтверждения.`
            : `Доступ к тесту «${n.title}» закрыт.`;
        const keys = available
          ? [[button('📝 Открыть тест', 'quiz:' + n.quizId)], ...siteButton(n.quizId)]
          : [];
        try {
          const result = await this.api.send(
            link.chatId,
            text,
            keys,
            edit ? n.messageId! : undefined,
          );
          return update({
            status: 'sent',
            messageId: result.message_id,
            sentAt: n.sentAt ?? new Date(),
            tries: 0,
            needsEdit: false,
          });
        } catch (err) {
          if (err instanceof BotError && err.unchanged) return update({ needsEdit: false });
          const tries = n.tries + 1;
          const permanent = err instanceof BotError && [400, 403].includes(err.code);
          if (permanent || tries >= 5)
            return update({ tries, ...(edit ? { needsEdit: false } : { status: 'failed' }) });
          const seconds = Math.max(err instanceof BotError ? err.retryAfter : 0, 5 * 2 ** tries);
          return update({ tries, nextTry: new Date(Date.now() + seconds * 1000) });
        }
      }),
    );
  }
}
