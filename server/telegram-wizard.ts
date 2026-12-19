import { BadRequestException, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { QuestionsController, QuizzesController } from './catalog';
import { GroupsController } from './groups';
import { User } from './models';
import { Draft, TelegramLink } from './telegram-models';
import { button, Keys } from './telegram-api';
import { pages, Screen, short, toggle, home } from './telegram-views';

const checkbox = (checked: boolean) => (checked ? '✅ ' : '▫️ ');
const invalid = (message: string): never => {
  throw new BadRequestException(message);
};
@Injectable()
export class Wizard {
  constructor(private db: DataSource) {}
  async run(link: TelegramLink, user: User, command: string, input?: string): Promise<Screen> {
    if (user.role !== 'teacher') return invalid('Доступно только преподавателю');
    const [prefix, nonce, op, raw, position] = command.split(':');
    if (prefix === 'create') {
      link.draft = {
        nonce: randomBytes(5).toString('hex'),
        step: 'title',
        title: '',
        minutes: 15,
        all: false,
        groupIds: [],
        studentIds: [],
        questionIds: [],
      };
    }
    const d = link.draft;
    if (!d || (prefix !== 'create' && nonce !== d.nonce))
      return invalid('Конструктор устарел. Откройте /menu');
    const repo = this.db.getRepository(TelegramLink);
    const key = 'w:' + d.nonce + ':';
    const btn = (text: string, action: string) => button(text, key + action);
    const stop = [button('❌ Отменить', 'cancel')];
    const save = async (text: string, keys: Keys = []) => {
      await repo.update({ id: link.id, chatId: link.chatId! }, { draft: d });
      return { text, keys: [...keys, stop] };
    };
    const bank = new QuestionsController(this.db);
    const groups = new GroupsController(this.db);
    const id = Number(raw);
    const page = Number(position) || 0;
    if (input !== undefined) {
      if (d.step === 'title') {
        if (input.length < 3 || input.length > 100)
          return invalid('Введите название от 3 до 100 символов');
        d.title = input;
        d.step = 'time';
      } else if (d.step === 'time') {
        if (!/^\d{1,3}$/.test(input) || Number(input) < 1 || Number(input) > 180)
          return invalid('Введите целое число от 1 до 180');
        d.minutes = Number(input);
        d.step = 'questions';
      } else if (d.step === 'question') {
        if (d.questionIds.length >= 50) return invalid('В тесте уже 50 вопросов');
        const [text, ...lines] = input
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const correctChoices = lines.flatMap((s, i) => (s.startsWith('*') ? [i] : []));
        // Старый формат «=образец» распознаём, но образец не сохраняем.
        const written = lines.length > 0 && lines.every((s) => s.startsWith('='));
        if (!written && (!correctChoices.length || lines.some((s) => s.startsWith('='))))
          return invalid(
            'Отметьте верные варианты звёздочками или укажите = отдельной строкой для свободного ответа.',
          );
        const options = lines.map((s) => s.replace(/^\*/, '').trim());
        const q = await bank.create(
          { user },
          written
            ? { text, kind: 'text' }
            : correctChoices.length > 1
              ? { text, options, kind: 'multiple', correctChoices }
              : { text, options, correct: correctChoices[0] },
        );
        d.questionIds.push(q.id);
        d.step = 'questions';
      }
    }
    if (op === 'new') d.step = 'question';
    if (op === 'questions') d.step = 'questions';
    if (op === 'targets' || op === 'groups' || op === 'students') d.step = 'targets';
    if (op === 'pick') {
      if (!d.questionIds.includes(id) && d.questionIds.length >= 50)
        return invalid('В тесте уже 50 вопросов');
      d.questionIds = toggle(d.questionIds, id);
      d.step = 'questions';
    }
    if (op === 'all') {
      d.all = !d.all;
      d.groupIds = [];
      d.studentIds = [];
    }
    if (op === 'student' || op === 'group') {
      d.all = false;
      if (op === 'student') d.studentIds = toggle(d.studentIds, id);
      else d.groupIds = toggle(d.groupIds, id);
    }
    if (op === 'review') d.step = 'review';
    if (d.step === 'title') return save('Создание теста · 1/4\n\nВведите название теста.');
    if (d.step === 'time')
      return save(
        'Создание теста · 2/4\n\nСколько минут дать студентам? Введите число от 1 до 180.',
      );
    if (d.step === 'question')
      return save(
        'В первой строке напишите вопрос, затем по одному варианту на строку. Отметьте каждый верный вариант звёздочкой.\n\nВыберите чётные числа\n*2\n3\n*4\n\nДля свободного ответа напишите = на второй строке. Такие ответы нужно проверить на сайте. До проверки студент не увидит итоговый балл.\n\nОбъясните свой выбор.\n=\n\nВопрос сохранится в банке.',
        [[btn('📚 Вернуться к банку', 'questions')]],
      );
    if (d.step === 'questions') {
      const questions = await bank.list({ user });
      const p = pages(questions, op === 'pick' ? page : id, 7, key + 'questions');
      const rows = p.items.map((q) => [
        btn(checkbox(d.questionIds.includes(q.id)) + short(q.text), 'pick:' + q.id + ':' + p.index),
      ]);
      return save(
        `Создание теста · 3/4\n\nВыберите вопросы из банка. Выбрано ${d.questionIds.length} из 50.`,
        [
          ...rows,
          ...p.nav,
          [btn('➕ Добавить вопрос', 'new')],
          ...(d.questionIds.length ? [[btn('👥 Выбрать получателей', 'targets')]] : []),
        ],
      );
    }
    if (!d.questionIds.length) return invalid('Добавьте вопросы');
    if (d.step === 'targets') {
      const isStudent = op === 'student' || op === 'students';
      const kind = isStudent ? 'student' : 'group';
      const values = isStudent ? d.studentIds : d.groupIds;
      const source = isStudent
        ? (await groups.students()).map((s) => ({ id: s.id, name: s.name + ' · ' + s.email }))
        : (await groups.list({ user })).map((g) => ({
            id: g.id,
            name: g.name + ' · ' + g.studentIds.length,
          }));
      const p = pages(source, op === kind ? page : id, 6, key + kind + 's');
      const rows = p.items.map((s) => [
        btn(checkbox(values.includes(s.id)) + short(s.name), kind + ':' + s.id + ':' + p.index),
      ]);
      const total = d.groupIds.length + d.studentIds.length;
      return save(
        `Создание теста · 4/4\n\nПолучатели — ${d.all ? 'все студенты' : total + ' выбранных групп и студентов'}.\n${isStudent ? 'Студенты' : 'Группы'}${source.length ? '' : ' пока отсутствуют'}.`,
        [
          [
            btn('👥 Группы · ' + d.groupIds.length, 'groups'),
            btn('🎓 Студенты · ' + d.studentIds.length, 'students'),
          ],
          ...rows,
          ...p.nav,
          [btn(checkbox(d.all) + 'Все студенты', 'all')],
          ...(d.all || total ? [[btn('🔍 Проверить тест', 'review')]] : []),
          [btn('↩️ К вопросам', 'questions')],
        ],
      );
    }
    if (!d.all && !d.studentIds.length && !d.groupIds.length)
      return invalid('Выберите получателей');
    if (op === 'publish' || op === 'draft') {
      const published = op === 'publish';
      const result = await new QuizzesController(this.db).create(
        { user },
        {
          title: d.title,
          minutes: d.minutes,
          cover: 0,
          published,
          questionIds: d.questionIds,
          audience: d.all ? 'all' : 'selected',
          groupIds: d.groupIds,
          studentIds: d.studentIds,
        },
      );
      await repo.update(link.id, { draft: null });
      return {
        text: `Тест №${result.id} «${d.title}» ${published ? 'опубликован. Уведомления поставлены в очередь.' : 'сохранён в черновиках.'}`,
        keys: [home],
      };
    }
    const audience = d.all ? 'Все студенты' : await this.describe(d, user, groups);
    return save(
      `${d.title}\nВремя — ${d.minutes} мин\nВопросов — ${d.questionIds.length}\n\nПолучатели\n${audience}\n\nПри публикации студенты получат уведомления.`,
      [
        [btn('📢 Опубликовать', 'publish')],
        [btn('💾 В черновики', 'draft'), btn('👥 К получателям', 'targets')],
      ],
    );
  }
  private async describe(d: Draft, user: User, groups: GroupsController) {
    const selected = [
      ...(await groups.list({ user }))
        .filter((g) => d.groupIds.includes(g.id))
        .map((g) => 'Группа «' + g.name + '»'),
      ...(await groups.students()).filter((s) => d.studentIds.includes(s.id)).map((s) => s.name),
    ];
    return short(selected.join(', '), 2000);
  }
}
