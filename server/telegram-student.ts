import { Injectable, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Attempts } from './attempts';
import { User } from './models';
import { QuizzesController } from './catalog';
import { button, Keys, siteButton } from './telegram-api';
import { Screen, home, pages, short, toggle, scoreLabel } from './telegram-views';

@Injectable()
export class StudentChat {
  constructor(
    private db: DataSource,
    private attempts: Attempts,
  ) {}
  async render(user: User, command: string, input?: string): Promise<Screen> {
    const [op, ...args] = command.split(':');
    const [id, index = 0, value = 0, offset = 0] = args.map(Number);
    if (op === 'tests' || op === 'quiz') {
      const list = await new QuizzesController(this.db).list({ user });
      if (op === 'tests') {
        const p = pages(list, id, 8, 'tests');
        const rows = p.items.map((q) => [
          button(
            (q.activeId ? '▶️ ' : '📝 ') + short(q.title) + ' · ' + q.minutes + ' мин',
            'quiz:' + q.id,
          ),
        ]);
        return {
          text: list.length ? 'Доступные тесты' : 'Пока нет доступных тестов',
          keys: [...rows, ...p.nav, home],
          command,
        };
      }
      const q = list.find((x) => x.id === id);
      if (!q) return { text: 'Тест больше недоступен.', keys: [home] };
      return {
        text: `${q.title}\nВопросов — ${q.count} · ${q.minutes} мин\n${q.activeId ? 'У вас уже идёт попытка.' : 'После старта таймер нельзя остановить.'}`,
        keys: [
          [button(q.activeId ? '▶️ Продолжить' : '▶️ Начать тест', 'start:' + id)],
          ...siteButton(q.id),
          home,
        ],
        command,
      };
    }
    if (op === 'start') {
      const a = await this.attempts.start(user, id);
      const state = await this.attempts.access(user.id, a.id);
      const first = state.questions.findIndex((q) => state.choices[q.id] === undefined);
      return this.render(user, 'play:' + a.id + ':' + Math.max(0, first));
    }
    if (
      !['play', 'answer', 'check', 'finish', 'clear'].includes(op) ||
      !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(index) ||
      index < 0
    )
      throw new BadRequestException('Откройте /menu');
    const a = await this.attempts.access(user.id, id, op === 'finish' ? 'finish' : undefined);
    if (a.finishedAt) {
      return {
        text: `${a.title}\n${+a.finishedAt === +a.deadline ? 'Время истекло. ' : ''}Тест завершён.\n${scoreLabel(a)}`,
        keys: [[button('📊 Мои результаты', 'results:0')], home],
        command: a.pendingReview ? 'play:' + id + ':0' : undefined,
      };
    }
    const q = a.questions[index];
    if (!q) throw new BadRequestException('Такого вопроса нет');
    const selected = a.choices[q.id];
    const checked = Array.isArray(selected) ? selected : [];
    if (input !== undefined || op === 'clear') {
      if (q.kind !== 'text') throw new BadRequestException('Выберите вариант кнопкой под вопросом');
      await this.attempts.access(user.id, id, { questionId: q.id, choice: input ?? '' });
      return this.render(user, 'play:' + id + ':' + index);
    }
    if (op === 'answer') {
      if (!Number.isSafeInteger(value) || value < 0 || value >= q.options.length)
        throw new BadRequestException('Выберите вариант');
      const choice = q.kind === 'multiple' ? toggle(checked, value) : value;
      await this.attempts.access(user.id, id, { questionId: q.id, choice });
      return this.render(user, 'play:' + id + ':' + index + ':' + offset);
    }
    const total = Object.keys(a.choices).length;
    const live = { command, until: new Date(+a.deadline + 60000) };
    if (op === 'check')
      return {
        ...live,
        text: `Завершить тест?\nСохранено ответов — ${total} из ${a.total}. Изменить ответы после отправки нельзя.`,
        keys: [
          [button('✅ Завершить', 'finish:' + id)],
          [button('↩️ Вернуться', 'play:' + id + ':' + index)],
        ],
      };
    const prefix = `${id}:${index}`;
    const p = pages(q.options, value, 8, 'play:' + prefix);
    const choices = p.items.map((s, i) => ({ s, n: i + 8 * p.index }));
    const display = Array.isArray(selected)
      ? selected.map((n) => n + 1).join(', ')
      : typeof selected === 'number'
        ? selected + 1
        : selected;
    const clock = a.deadline.toLocaleTimeString('ru-RU', {
      timeZone: 'Asia/Irkutsk',
      hour12: false,
    });
    const text = [
      a.title,
      `Вопрос ${index + 1} из ${a.total} · до ${clock} (Иркутск)`,
      '',
      q.text,
      ...(q.kind === 'multiple'
        ? ['Выберите все верные варианты. Повторное нажатие снимает отметку.']
        : q.kind === 'text'
          ? [
              a.manualReview
                ? 'Свободный ответ проверит преподаватель.'
                : 'Свободный ответ без оценки.',
              'Отправьте сообщение до 240 символов. Для ответа с / используйте /answer перед текстом.',
            ]
          : []),
      '',
      ...choices.map(({ s, n }) => `${n + 1}. ${s}`),
      '',
      `Ваш ответ — ${display ?? 'не выбран'} · Сохранено ${total}/${a.total}`,
    ].join('\n');
    const keys: Keys = [];
    if (q.kind === 'text' && selected !== undefined)
      keys.push([button('🧹 Очистить ответ', 'clear:' + prefix)]);
    for (let i = 0; i < choices.length; i += 4)
      keys.push(
        choices
          .slice(i, i + 4)
          .map(({ n }) =>
            button(
              (n === selected || checked.includes(n) ? '✓ ' : '') + (n + 1),
              `answer:${prefix}:${n}:${p.index}`,
            ),
          ),
      );
    if (p.nav.length) keys.push(p.nav[0].map((b) => ({ ...b, text: b.text + ' · варианты' })));
    const nav = [];
    if (index) nav.push(button('⬅️ Предыдущий', `play:${id}:${index - 1}`));
    if (index < a.total - 1) nav.push(button('➡️ Следующий', `play:${id}:${index + 1}`));
    if (nav.length) keys.push(nav);
    keys.push([button('🏁 Завершить тест', 'check:' + prefix)], home);
    return { ...live, text, keys, photo: q.image ?? undefined };
  }
}
