import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Plus,
  Trash2,
  X,
  ImagePlus,
  Check,
  CircleDot,
  ListChecks,
  TextCursorInput,
} from 'lucide-react';
import {
  api,
  message,
  type Question,
  type QuestionKind,
  type Quiz,
  type Student,
  type Group,
  type Audience,
} from './api';
import { AudiencePicker, distinctRecipients } from './Audience';
import { Cover, covers } from './Cover';
import './question-types.css';

const kinds = [
  { value: 'single', label: 'Один ответ', Icon: CircleDot },
  { value: 'multiple', label: 'Несколько ответов', Icon: ListChecks },
  { value: 'text', label: 'Свой ответ', Icon: TextCursorInput },
] as const;

export function QuestionType({ kind = 'single' }: { kind?: QuestionKind }) {
  const { Icon, label } = kinds.find((k) => k.value === kind) ?? kinds[0];
  return (
    <span className="question-kind">
      <Icon size={15} />
      {label}
      {kind === 'text' && ' · ручная проверка'}
    </span>
  );
}

function onBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
  );
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onPointerDown={(event) => {
        pressedOutside.current = onBackdrop(event);
      }}
      onClick={(event) => {
        // Выделение текста и перетаскивание ползунка могут закончиться за рамкой.
        if (pressedOutside.current && onBackdrop(event)) close();
        pressedOutside.current = false;
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <div className="row heading">
        <h2>{title}</h2>
        <button className="icon" aria-label="Закрыть" onClick={close}>
          <X />
        </button>
      </div>
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}
function ImageInput({
  label,
  attach,
  fail,
  wait,
  busy,
}: {
  label: string;
  attach: (image: string) => void;
  fail: (error: string) => void;
  wait: (busy: boolean) => void;
  busy: boolean;
}) {
  return (
    <label className="file">
      <ImagePlus size={19} />
      {label} · PNG или JPEG до 1 МБ
      <input
        type="file"
        disabled={busy}
        accept="image/png,image/jpeg"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          e.target.value = '';
          if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1048576)
            return fail('Допустимы PNG и JPEG до 1 МБ');
          const reader = new FileReader();
          wait(true);
          reader.onload = async () => {
            const image = new Image();
            image.src = String(reader.result);
            try {
              await image.decode();
              if (image.naturalWidth * image.naturalHeight > 16000000)
                return fail('Выберите изображение до 16 Мп');
              attach(image.src);
              fail('');
            } catch {
              fail('Не удалось открыть изображение');
            } finally {
              wait(false);
            }
          };
          reader.onerror = () => {
            fail('Не удалось прочитать файл');
            wait(false);
          };
          reader.readAsDataURL(file);
        }}
      />
    </label>
  );
}

export function QuizEditor({
  item,
  questions,
  groups,
  students,
  addQuestion,
  adding,
  toggleQuestion,
  close,
  done,
}: {
  item?: Quiz;
  questions: Question[];
  groups: Group[];
  students: Student[];
  addQuestion: (q: Question) => void;
  adding: boolean;
  toggleQuestion: (open: boolean) => void;
  close: () => void;
  done: () => void;
}) {
  const [ids, set] = useState<number[]>(item?.questionIds ?? []);
  const [recipients, change] = useState<Audience>({
    audience: item?.audience ?? 'selected',
    groupIds: item?.groupIds ?? [],
    studentIds: item?.studentIds ?? [],
  });
  const [cover, choose] = useState(item?.cover ?? 0);
  const [coverImage, attach] = useState(item?.coverImage ?? null);
  const choices = useRef<HTMLDivElement>(null);
  const [query, search] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  return (
    <Modal title={item?.id ? 'Редактирование теста' : 'Создание теста'} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const title = String(form.get('title')).trim();
          if (title.length < 3 || !ids.length || ids.length > 50)
            return fail('Введите название от 3 символов и выберите от 1 до 50 вопросов');
          const published = form.has('published');
          if (recipients.audience === 'selected') {
            if (!recipients.studentIds.length && !recipients.groupIds.length)
              return fail('Выберите группу, отдельных студентов или всех студентов');
            if (published && !distinctRecipients(recipients, groups, students))
              return fail('Для публикации нужен хотя бы один студент. Проверьте состав группы.');
          }
          wait(true);
          try {
            await api(item?.id ? 'quizzes/' + item.id : 'quizzes', item?.id ? 'PUT' : 'POST', {
              title,
              minutes: Number(form.get('minutes')),
              published,
              ...(recipients.audience === 'all'
                ? { audience: 'all', groupIds: [], studentIds: [] }
                : recipients),
              cover,
              coverImage: item?.id && coverImage === item.coverImage ? undefined : coverImage,
              questionIds: ids,
            });
            done();
          } catch (e) {
            fail(message(e));
            wait(false);
          }
        }}
      >
        <div className="row fields">
          <label>
            Название
            <input
              name="title"
              placeholder="Например, Основы Python"
              defaultValue={item?.title}
              required
              minLength={3}
              maxLength={100}
            />
          </label>
          <label>
            Время, мин
            <input
              name="minutes"
              type="number"
              defaultValue={item?.minutes ?? 15}
              min={1}
              max={180}
              required
            />
          </label>
        </div>
        <div>
          Обложка
          <div className="covers">
            {covers.map((name, i) => (
              <button
                type="button"
                aria-label={name}
                aria-pressed={!coverImage && i === cover}
                disabled={busy}
                key={i}
                onClick={() => {
                  choose(i);
                  attach(null);
                }}
              >
                <Cover index={i} />
              </button>
            ))}
          </div>
        </div>
        {coverImage && (
          <div className="row">
            <img className="cover custom-preview" src={coverImage} alt="Своя обложка" />
            <button
              type="button"
              className="icon"
              aria-label="Убрать обложку"
              disabled={busy}
              onClick={() => attach(null)}
            >
              <X />
            </button>
          </div>
        )}
        <ImageInput
          label={coverImage ? 'Заменить обложку' : 'Загрузить обложку'}
          attach={attach}
          fail={fail}
          wait={wait}
          busy={busy}
        />
        <div className="row question-heading">
          <label htmlFor="question-search">Вопросы из банка · {ids.length} из 50</label>
          <button
            type="button"
            className="link"
            disabled={busy || ids.length >= 50}
            onClick={() => toggleQuestion(true)}
          >
            <Plus size={18} />
            Добавить вопрос
          </button>
        </div>
        <input
          id="question-search"
          type="search"
          placeholder="Поиск вопросов"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <div className="choices" ref={choices}>
          {!questions.length && <p>Банк пуст. Создайте первый вопрос для теста.</p>}
          {questions
            .filter((q) => q.text.toLowerCase().includes(query.toLowerCase()))
            .map((q) => (
              <label key={q.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(q.id)}
                  disabled={ids.length >= 50 && !ids.includes(q.id)}
                  onChange={(e) =>
                    set(e.target.checked ? [...ids, q.id] : ids.filter((id) => id !== q.id))
                  }
                />
                <span className="question-choice">
                  {q.text}
                  <QuestionType kind={q.kind} />
                </span>
              </label>
            ))}
        </div>
        <AudiencePicker value={recipients} change={change} groups={groups} students={students} />
        <label className="inline">
          <input name="published" type="checkbox" defaultChecked={item?.published} />
          Опубликовать для студентов
        </label>
        <small>
          При публикации студенты с подключённым Telegram получат уведомление. Статус отправки
          доступен в разделе «Уведомления».
        </small>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || !questions.length}>
          Сохранить тест
        </button>
      </form>
      {adding && (
        <QuestionEditor
          close={() => toggleQuestion(false)}
          done={(question) => {
            addQuestion(question);
            set([...ids, question.id]);
            search('');
            fail('');
            choices.current?.scrollTo(0, 0);
            toggleQuestion(false);
          }}
        />
      )}
    </Modal>
  );
}
export function QuestionEditor({
  item,
  close,
  done,
}: {
  item?: Question;
  close: () => void;
  done: (question: Question) => void;
}) {
  const [kind, setKind] = useState<QuestionKind>(item?.kind ?? 'single');
  const [options, setOptions] = useState(item?.options.length ? item.options : ['', '', '', '']);
  const [marked, mark] = useState(
    item?.kind === 'multiple' ? (item.correctChoices ?? []) : [item?.correct ?? 0],
  );
  const written = kind === 'text';
  const multiple = kind === 'multiple';
  const [image, attach] = useState(item?.image ?? null);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  return (
    <Modal title={item ? 'Редактирование вопроса' : 'Новый вопрос'} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get('text')).trim();
          const values = written ? [] : options.map((option) => option.trim());
          const normalized = values.map((value) => value.toLowerCase());
          if (text.length < 3) return fail('Введите вопрос длиной от 3 символов');
          if (normalized.some((x) => !x) || new Set(normalized).size !== values.length)
            return fail('Заполните все ответы без повторений');
          if (multiple && marked.length < 2) return fail('Отметьте хотя бы два правильных ответа');
          wait(true);
          try {
            const fields = {
              text,
              kind,
              options: values,
              correct: kind === 'single' ? marked[0] : undefined,
              correctChoices: multiple ? marked : undefined,
              image,
            };
            const saved = await api<{ id: number } & Partial<Question>>(
              item ? 'questions/' + item.id : 'questions',
              item ? 'PUT' : 'POST',
              fields,
            );
            done({ ...fields, ...saved });
          } catch (e) {
            fail(message(e));
            wait(false);
          }
        }}
      >
        <label>
          Текст вопроса
          <textarea name="text" defaultValue={item?.text} minLength={3} maxLength={600} required />
        </label>
        {image ? (
          <div className="row">
            <img className="attachment" src={image} alt="Иллюстрация к вопросу" />
            <button
              className="icon"
              aria-label="Убрать картинку"
              type="button"
              onClick={() => attach(null)}
            >
              <X />
            </button>
          </div>
        ) : (
          <ImageInput
            label="Добавить изображение"
            attach={attach}
            fail={fail}
            wait={wait}
            busy={busy}
          />
        )}
        <div className="question-type-picker">
          Тип вопроса
          <div className="tabs" role="group" aria-label="Тип вопроса">
            {kinds.map(({ value, label, Icon }) => (
              <button
                type="button"
                key={value}
                aria-pressed={kind === value}
                onClick={() => {
                  if (value === 'single') mark([marked[0] ?? 0]);
                  setKind(value);
                  fail('');
                }}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </div>
        </div>
        {written ? (
          <small>
            Оцените ответ вручную в разделе «Результаты». За верный ответ студент получит 1 балл, за
            ошибку или пропуск — 0. Итог появится после вашей проверки.
          </small>
        ) : (
          <>
            <div>
              <div className="row answer-instructions">
                {multiple ? 'Отметьте верные ответы' : 'Отметьте правильный ответ'}
                <small>{options.length} из 20</small>
              </div>
              {multiple && (
                <small>
                  Отметьте минимум два ответа. Балл начисляется за точное совпадение всех выбранных
                  вариантов.
                </small>
              )}
            </div>
            {options.map((opt, i) => (
              <div className="row" key={i}>
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name="correct"
                  checked={marked.includes(i)}
                  aria-label={`Верный ответ ${i + 1}`}
                  onChange={(e) => {
                    if (!multiple) mark([i]);
                    else
                      mark(
                        e.target.checked
                          ? [...marked, i].sort((a, b) => a - b)
                          : marked.filter((n) => n !== i),
                      );
                  }}
                />
                <input
                  value={opt}
                  placeholder={`Вариант ${i + 1}`}
                  required
                  maxLength={240}
                  onChange={(e) =>
                    setOptions(options.map((s, n) => (n === i ? e.target.value : s)))
                  }
                />
                <button
                  className="icon"
                  type="button"
                  aria-label="Удалить вариант"
                  disabled={options.length === 2}
                  onClick={() => {
                    setOptions(options.filter((_, n) => n !== i));
                    const remaining = marked.filter((n) => n !== i).map((n) => (n > i ? n - 1 : n));
                    mark(multiple || remaining.length ? remaining : [0]);
                  }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
            {options.length < 20 && (
              <button type="button" className="link" onClick={() => setOptions([...options, ''])}>
                <Plus size={18} />
                Добавить вариант
              </button>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          <Check size={18} />
          Сохранить вопрос
        </button>
      </form>
    </Modal>
  );
}

export type Editor =
  | { type: 'review'; id: number }
  | { type: 'group'; id?: number }
  | { type: 'telegram' }
  | { type: 'quiz'; id?: number; copy?: boolean; adding?: boolean }
  | { type: 'question'; id?: number }
  | { type: 'delete'; path: string; name: string }
  | { type: 'start' | 'preview'; id: number }
  | { type: 'finish' };
