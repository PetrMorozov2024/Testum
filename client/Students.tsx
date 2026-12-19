import { useRef } from 'react';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { plural, type Group, type Result, type Student } from './api';
import { studentsCount } from './Audience';
import { Pagination } from './Pagination';
import { Results, ReviewFilter } from './Results';
import type { View } from './navigation';
import './students.css';

type StudentCard = { student: Student; groups: Group[]; attempts: Result[] };
type Props = {
  view: View;
  visit: (next: View, replace?: boolean) => void;
  students: Student[];
  groups: Group[];
  results: Result[];
  busy: boolean;
  error: string;
  retry: () => void;
  review: (id: number) => void;
};

const size = 10;
const normalize = (text: string) => text.toLowerCase().replaceAll('ё', 'е');
const pageNumber = (number: number, count: number) =>
  Math.min(number, Math.ceil(count / size) || 1);

function StudentDetails({ card, profile = false }: { card: StudentCard; profile?: boolean }) {
  const { student, groups } = card;
  return (
    <>
      <span className="avatar" aria-hidden="true">
        {student.name
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join('')}
      </span>

      {profile ? (
        <div className="student-name">
          <h1>{student.name}</h1>
          <small>{student.email}</small>
        </div>
      ) : (
        <span className="student-name">
          <strong>{student.name}</strong>
          <small>{student.email}</small>
        </span>
      )}
      <span className="student-groups">
        {groups.length ? (
          groups.map((g) => (
            <span className="count-badge" key={g.id}>
              {g.name}
            </span>
          ))
        ) : (
          <small>Без группы</small>
        )}
      </span>
    </>
  );
}

function StudentProfile({
  card,
  view,
  visit,
  review,
}: Pick<Props, 'view' | 'visit' | 'review'> & { card: StudentCard }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { attempts } = card;
  const quizzes = new Map(attempts.map((a) => [a.quizId, a.title]));
  const quizId = view.historyQuizId && quizzes.has(view.historyQuizId) ? view.historyQuizId : 0;
  const filtered = quizId ? attempts.filter((a) => a.quizId === quizId) : attempts;
  const pending = filtered.filter((a) => a.pendingReview);
  const history = view.pendingOnly ? pending : filtered;
  const number = pageNumber(view.historyNumber ?? 1, history.length);
  return (
    <>
      <section className="student-profile">
        <StudentDetails card={card} profile />
      </section>
      <div className="toolbar row student-history">
        <div>
          <h2 tabIndex={-1} ref={heading}>
            История попыток
          </h2>
          <small>
            Всего — {filtered.length} · Завершено — {filtered.filter((a) => a.finishedAt).length}
          </small>
        </div>
        {quizzes.size > 0 && (
          <select
            aria-label="Фильтр по тесту"
            value={quizId}
            onChange={(e) =>
              visit({ ...view, historyQuizId: Number(e.target.value), historyNumber: 1 }, true)
            }
          >
            <option value={0}>Все тесты</option>
            {[...quizzes].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        )}
      </div>
      {!!attempts.length && (
        <ReviewFilter
          total={filtered.length}
          pending={pending.length}
          pendingOnly={view.pendingOnly}
          change={(pendingOnly) => visit({ ...view, pendingOnly, historyNumber: 1 }, true)}
        />
      )}
      {history.length ? (
        <Results
          items={history.slice((number - 1) * size, number * size)}
          teacher
          studentProfile
          review={review}
        />
      ) : (
        <div className="empty">
          {view.pendingOnly ? 'Нет попыток на проверке' : 'Пока нет попыток по вашим тестам'}
        </div>
      )}
      <Pagination
        count={history.length}
        size={size}
        number={number}
        paginate={(historyNumber) => {
          visit({ ...view, historyNumber }, true);
          heading.current?.focus();
          heading.current?.scrollIntoView({ block: 'start' });
        }}
      />
    </>
  );
}

export function Students({
  view,
  visit,
  students,
  groups,
  results,
  busy,
  error,
  retry,
  review,
}: Props) {
  if (error)
    return (
      <div className="empty" role="alert">
        {error}
        <button className="link" onClick={retry}>
          Повторить
        </button>
      </div>
    );
  if (busy) return <div className="empty">Загрузка…</div>;
  const cards = new Map<number, StudentCard>();
  for (const student of students) cards.set(student.id, { student, groups: [], attempts: [] });
  for (const group of groups) {
    for (const id of group.studentIds) cards.get(id)?.groups.push(group);
  }
  for (const attempt of results) cards.get(attempt.studentId)?.attempts.push(attempt);
  if (view.studentId) {
    const card = cards.get(view.studentId);
    return (
      <>
        <button className="link" onClick={() => window.history.back()}>
          <ArrowLeft size={18} />К списку студентов
        </button>
        {card ? (
          <StudentProfile card={card} view={view} visit={visit} review={review} />
        ) : (
          <div className="empty">Студент не найден</div>
        )}
      </>
    );
  }
  const terms = normalize(view.query.trim()).split(/\s+/);
  const filter = view.filter === -1 || groups.some((g) => g.id === view.filter) ? view.filter : 0;
  const visible = [...cards.values()].filter(({ student, groups }) => {
    if (filter === -1 && groups.length) return false;
    if (filter > 0 && !groups.some((g) => g.id === filter)) return false;
    const text = normalize(student.name + ' ' + student.email);
    return terms.every((term) => text.includes(term));
  });
  const number = pageNumber(view.number, visible.length);
  return (
    <>
      <div className="row title">
        <h1>Студенты</h1>
        <span className="count-badge" aria-live="polite">
          {studentsCount(visible.length)}
        </span>
      </div>
      <div className="toolbar student-filters">
        <div className="search">
          <Search size={18} />
          <input
            type="search"
            aria-label="Поиск по имени или почте"
            placeholder="Имя или почта"
            value={view.query}
            onChange={(e) => visit({ ...view, query: e.target.value, number: 1 }, true)}
          />
        </div>
        <select
          aria-label="Фильтр по группе"
          value={filter}
          onChange={(e) => visit({ ...view, filter: Number(e.target.value), number: 1 }, true)}
        >
          <option value={0}>Все группы</option>
          <option value={-1}>Без группы</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        {(view.query || filter !== 0) && (
          <button
            className="link"
            onClick={() => visit({ ...view, number: 1, filter: 0, query: '' }, true)}
          >
            Сбросить фильтры
          </button>
        )}
      </div>
      {visible.length ? (
        <ul className="student-list">
          {visible.slice((number - 1) * size, number * size).map((card) => (
            <li key={card.student.id}>
              <button
                className="student-row"
                onClick={() => {
                  visit({ ...view, studentId: card.student.id });
                  window.scrollTo(0, 0);
                }}
                aria-label={`Открыть карточку · ${card.student.name} · ${card.student.email}`}
              >
                <StudentDetails card={card} />
                <small className="student-attempts">
                  {plural(card.attempts.length, ['попытка', 'попытки', 'попыток'])}
                </small>
                <ChevronRight size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          {students.length
            ? 'По вашему запросу ничего не найдено'
            : 'Пока нет зарегистрированных студентов'}
        </div>
      )}
      <Pagination
        count={visible.length}
        size={size}
        number={number}
        paginate={(number) => {
          visit({ ...view, number });
          window.scrollTo(0, 0);
        }}
      />
    </>
  );
}
