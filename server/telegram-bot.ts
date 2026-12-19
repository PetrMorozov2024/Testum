import { Injectable, HttpException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DataSource, MoreThan } from 'typeorm';
import { createHash } from 'node:crypto';
import { TelegramLink, TelegramCursor } from './telegram-models';
import { TelegramApi, button, siteButton, BotError, isDisabled, Keys } from './telegram-api';
import { Delivery } from './telegram-delivery';
import { TelegramLinks } from './telegram-link';
import { StudentChat } from './telegram-student';
import { Wizard } from './telegram-wizard';
import { exclusive } from './telegram-lock';
import { home, pages, short, Screen, scoreLabel } from './telegram-views';
import { Attempts } from './attempts';
import { User } from './models';
import { QuizzesController } from './catalog';
import { notificationHistory } from './groups';

type Person = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  is_bot?: boolean;
};
type Message = {
  chat: { id: number; type: string };
  from: Person;
  text?: string;
  message_id: number;
};
type Update = {
  update_id: number;
  message?: Message;
  callback_query?: { id: string; from: Person; data?: string; message?: Message };
};
const statusNames = {
  pending: 'В очереди',
  failed: 'Ошибка',
  sent: 'Отправлено',
  cancelled: 'Отменено',
  unlinked: 'Нет привязки',
};
const fingerprint = (view: Screen) =>
  createHash('sha256')
    .update(JSON.stringify([view.text, view.keys]))
    .digest('hex');

@Injectable()
export class TelegramBot implements OnModuleInit, OnModuleDestroy {
  private running = false;
  private timers = new Set<NodeJS.Timeout>();
  constructor(
    private db: DataSource,
    private api: TelegramApi,
    private links: TelegramLinks,
    private delivery: Delivery,
    private wizard: Wizard,
    private student: StudentChat,
    private attempts: Attempts,
  ) {}
  onModuleInit() {
    if (isDisabled()) return;
    this.running = true;
    void this.connect();
  }
  onModuleDestroy() {
    this.running = false;
    this.api.enabled = false;
    for (const timer of this.timers) clearTimeout(timer);
  }
  private later(fn: () => Promise<void>, delay: number) {
    if (!this.running) return;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      void fn();
    }, delay);
    this.timers.add(timer);
  }
  private async connect() {
    try {
      if (!(await this.api.connect()) || !this.running) return;
      Logger.log('Telegram подключён', 'Testum');
      void this.poll();
      void this.deliver();
      void this.sync();
    } catch (err) {
      Logger.warn(
        err instanceof BotError
          ? err.message
          : 'Не удалось запустить Telegram. Проверьте ключ и webhook.',
        'Testum',
      );
      this.later(() => this.connect(), 60000);
    }
  }
  private async poll() {
    let delay = 0;
    try {
      const repo = this.db.getRepository(TelegramCursor);
      const cursor = await repo.findOneBy({ id: 1 });
      const offset =
        cursor && Date.now() - cursor.updatedAt.getTime() < 6 * 86400000 ? cursor.offset : 0;
      const updates = await this.api.call<Update[]>('getUpdates', {
        offset,
        timeout: 22,
        limit: 30,
        allowed_updates: ['message', 'callback_query'],
      });
      for (const update of updates) {
        if (!this.running) return;
        try {
          await this.handle(update);
        } catch {
          Logger.warn('Не удалось обработать событие Telegram', 'Testum');
        }
        await repo.save({ id: 1, offset: update.update_id + 1, updatedAt: new Date() });
      }
    } catch (err) {
      if (err instanceof BotError && [401, 409].includes(err.code)) {
        this.onModuleDestroy();
        Logger.warn(
          'Telegram остановлен. Проверьте ключ и другие запущенные экземпляры.',
          'Testum',
        );
        return;
      }
      delay = Math.max(5000, err instanceof BotError ? err.retryAfter * 1000 : 0);
    }
    this.later(() => this.poll(), delay);
  }
  private async deliver() {
    let delay = 1500;
    try {
      if (await this.delivery.next()) delay = 100;
    } catch {
      Logger.warn('Не удалось обработать очередь уведомлений', 'Testum');
    }
    this.later(() => this.deliver(), delay);
  }
  private async sync() {
    try {
      await this.refresh();
    } catch {
      Logger.warn('Ошибка обновления экранов Telegram', 'Testum');
    }
    this.later(() => this.sync(), 5000);
  }
  // В фоне перерисовываются только открытые экраны чтения. Действия
  // (ответ, запуск, завершение, публикация) здесь никогда не повторяются.
  async refresh() {
    const repo = this.db.getRepository(TelegramLink);
    const active = await repo.find({
      where: { refreshUntil: MoreThan(new Date()) },
      select: { id: true, userId: true },
    });
    for (const item of active)
      await exclusive(item.userId, async () => {
        const link = await repo.findOne({ where: { id: item.id }, relations: { user: true } });
        const view = link?.view;
        if (
          !link ||
          !link.chatId ||
          !view ||
          !/^(tests|quiz|play|check|results|notices)(:|$)/.test(view.command)
        )
          return;
        try {
          const screen = await this.render(link, view.command);
          if (fingerprint(screen) !== view.fingerprint)
            await this.show(link, screen, view.messageId, true);
        } catch (e) {
          if (e instanceof BotError && [400, 403].includes(e.code))
            await repo.update(item.id, { view: null, refreshUntil: null });
        }
      });
  }
  async handle(update: Update) {
    const cb = update.callback_query;
    const message = cb?.message ?? update.message;
    const from = cb?.from ?? message?.from;
    if (
      !message ||
      !from ||
      from.is_bot ||
      message.chat.type !== 'private' ||
      message.chat.id !== from.id
    )
      return;
    const chat = String(from.id);
    const text = update.message?.text?.trim() ?? '';
    const [action, param] = text.split(/\s+/);
    if (cb) void this.api.call('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
    if (action === '/start' && param) {
      const label = [
        from.first_name,
        from.last_name,
        from.username ? '@' + from.username : null,
        '(ID ' + chat + ')',
      ]
        .filter(Boolean)
        .join(' ');
      const claimed = /^[\w-]{43}$/.test(param) && (await this.links.claim(chat, label, param));
      await this.api.send(
        chat,
        claimed
          ? 'Подтвердите привязку в профиле на сайте. Проверьте имя и Telegram ID.'
          : 'Ссылка недействительна или аккаунт уже подключён. Откройте профиль на сайте.',
      );
      return;
    }
    const repo = this.db.getRepository(TelegramLink);
    const account = await repo.findOneBy({ chatId: chat });
    if (!account) {
      if (action === '/start' || action === '/menu' || action === '/help')
        await this.api.send(
          chat,
          'Сначала войдите на сайт Тестум. Откройте профиль → Telegram и создайте ссылку для подключения.',
          siteButton(),
        );
      return;
    }
    await exclusive(account.userId, async () => {
      const link = await repo.findOne({
        where: { id: account.id, chatId: chat },
        relations: { user: true },
      });
      if (!link) return;
      const notification =
        cb?.data?.startsWith('quiz:') && message.message_id !== link.activeMessage;
      if (cb && !notification && message.message_id !== link.activeMessage) {
        await this.api.send(chat, 'Это меню устарело. Откройте /menu.');
        return;
      }
      let command = cb?.data ?? (action.startsWith('/') ? action.slice(1).split('@')[0] : '');
      let input = !cb && !command && text ? text : undefined;
      if (!cb && link.user.role === 'student' && link.view?.command.startsWith('play:')) {
        if (command === 'answer' && param) input = text.slice(action.length).trim();
        if (input) command = link.view.command;
      }
      if (input && link.draft) command = 'w:' + link.draft.nonce + ':input';
      if (!command || command === 'start' || command === 'help') command = 'menu';
      if (['results', 'notices', 'tests'].includes(command)) command += ':0';
      if (command === 'cancel' || command === 'menu') {
        if (link.draft) await repo.update(link.id, { draft: null });
        command = 'menu';
      }
      try {
        const screen = await this.render(link, command, input);
        const previous = cb && !notification ? message.message_id : undefined;
        await this.show(link, screen, previous, false);
      } catch (err) {
        const message =
          err instanceof HttpException
            ? err.message
            : 'Не удалось выполнить действие. Повторите или откройте /menu.';
        await this.api.send(chat, short(message, 500));
      }
    });
  }
  private async show(link: TelegramLink, screen: Screen, previous?: number, background = false) {
    const chat = link.chatId!;
    if (
      screen.photo &&
      !background &&
      link.view?.command?.split(':').slice(0, 3).join(':') !==
        screen.command?.split(':').slice(0, 3).join(':')
    ) {
      await this.api.call(
        'sendPhoto',
        { chat_id: chat, caption: 'Иллюстрация к вопросу' },
        screen.photo,
      );
      previous = undefined;
    }
    let messageId = previous;
    try {
      messageId = (await this.api.send(chat, screen.text, screen.keys, previous)).message_id;
    } catch (e) {
      if (!(e instanceof BotError && e.unchanged && previous)) throw e;
    }
    const view = screen.command
      ? { command: screen.command, messageId: messageId!, fingerprint: fingerprint(screen) }
      : null;
    await this.db.getRepository(TelegramLink).update(link.id, {
      activeMessage: messageId,
      view,
      refreshUntil: view ? (screen.until ?? new Date(Date.now() + 15 * 60000)) : null,
    });
  }
  private async render(link: TelegramLink, command: string, input?: string): Promise<Screen> {
    const user = link.user;
    const teacher = user.role === 'teacher';
    const [op, n] = command.split(':');
    if (op === 'menu') {
      const keys: Keys = [
        [
          button(teacher ? '📚 Мои тесты' : '▶️ Пройти тест', 'tests:0'),
          button('📊 Результаты', 'results:0'),
        ],
      ];
      if (teacher)
        keys.push([button('➕ Создать тест', 'create'), button('📣 Рассылки', 'notices:0')]);
      return {
        text: `Тестум · ${teacher ? 'Преподаватель' : 'Студент'}\n${user.name}\n\nВыберите действие. Для отключения откройте профиль на сайте.`,
        keys: [...keys, ...siteButton()],
      };
    }
    if (op === 'results') return this.results(user, Number(n));
    if (!teacher) return this.student.render(user, command, input);
    if (op === 'notices') {
      const list = await notificationHistory(this.db, user.id);
      const p = pages(list, Number(n), 6, 'notices');
      const lines = p.items.map(
        (row) =>
          `${short(row.title)} · ${row.student}\n${short(row.groups.join(', ') || 'Без группы', 150)} · ${statusNames[row.status]}${row.revoked ? ' · Доступ закрыт' : ''}\n${(row.sentAt ?? row.createdAt).toLocaleString('ru-RU', { timeZone: 'Asia/Irkutsk' })}`,
      );
      return {
        text: 'Уведомления · Иркутск\n\n' + (lines.join('\n\n') || 'Рассылок пока нет'),
        keys: [...p.nav, home],
        command,
      };
    }
    if (op === 'tests') {
      const list = await new QuizzesController(this.db).list({ user });
      const p = pages(list, Number(n), 8, 'tests');
      const lines = p.items.map(
        (q) =>
          `${q.title} · ${q.published ? 'Опубликован' : 'Черновик'}\nВопросов — ${q.count} · ${q.minutes} мин · Попыток — ${q.attempts}`,
      );
      return {
        text: 'Мои тесты\n\n' + (lines.join('\n\n') || 'Пока пусто'),
        keys: [...p.nav, [button('➕ Создать тест', 'create')], home],
        command,
      };
    }
    if (op === 'w' || op === 'create') return this.wizard.run(link, user, command, input);
    return { text: 'Откройте меню преподавателя.', keys: [home] };
  }
  private async results(user: User, page: number): Promise<Screen> {
    const list = await this.attempts.history(user);
    const p = pages(list, page, 7, 'results');
    const lines = p.items.map(
      (a) =>
        `${a.title}${user.role === 'teacher' ? ' · ' + a.student : ''}\n${scoreLabel(a)} · ${a.startedAt.toLocaleString('ru-RU', { timeZone: 'Asia/Irkutsk' })}`,
    );
    const needsReview = user.role === 'teacher' && p.items.some((a) => a.pendingReview);
    const resume =
      user.role === 'student'
        ? p.items
            .filter((a) => !a.finishedAt)
            .map((a) => [button('▶️ Продолжить · ' + short(a.title), 'play:' + a.id + ':0')])
        : [];
    return {
      text:
        'Результаты · Иркутск\n\n' +
        (lines.join('\n\n') || 'Попыток пока нет') +
        (needsReview ? '\n\nПроверьте свободные ответы на сайте в разделе «Результаты».' : ''),
      keys: [...resume, ...p.nav, ...(needsReview ? siteButton() : []), home],
      command: 'results:' + p.index,
    };
  }
}
