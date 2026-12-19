import { Clock3, Ellipsis, Pencil, Trash2, Users, FileQuestion, Copy, Eye } from 'lucide-react';
import { Cover } from './Cover';
import { plural, type Quiz } from './api';
import type { Editor } from './Editors';
export function QuizCard({
  q,
  teacher,
  expanded,
  toggle,
  edit,
  start,
  results,
}: {
  q: Quiz;
  teacher: boolean;
  expanded: boolean;
  toggle: React.MouseEventHandler;
  edit: (v: Editor) => void;
  start: (v: Quiz) => void;
  results: () => void;
}) {
  return (
    <article className="card">
      <div className="art">
        {q.coverImage ? (
          <img className="cover" src={q.coverImage} alt="" />
        ) : (
          <Cover index={q.cover} />
        )}
        <span className={'status ' + (q.published ? 'live' : '')}>
          {teacher
            ? q.published
              ? 'Опубликован'
              : 'Черновик'
            : q.activeId
              ? 'В процессе'
              : q.attempts
                ? 'Пройден'
                : 'Доступен'}
        </span>
      </div>
      {teacher && (
        <div className="more">
          <button
            aria-label={'Действия · ' + q.title}
            aria-expanded={expanded}
            className="icon"
            onClick={toggle}
          >
            <Ellipsis size={19} />
          </button>
          {expanded && (
            <div className="pop">
              <button onClick={() => edit({ type: 'preview', id: q.id })}>
                <Eye size={16} />
                Просмотр
              </button>
              <button onClick={() => edit({ type: 'quiz', id: q.id })}>
                <Pencil size={16} />
                Изменить
              </button>
              <button onClick={() => edit({ type: 'quiz', id: q.id, copy: true })}>
                <Copy size={16} />
                Копировать
              </button>
              <button
                className="danger"
                onClick={() => edit({ type: 'delete', path: 'quizzes/' + q.id, name: q.title })}
              >
                <Trash2 size={16} />
                Удалить
              </button>
            </div>
          )}
        </div>
      )}
      <div className="info">
        <h3>
          <button onClick={() => (teacher ? edit({ type: 'quiz', id: q.id }) : start(q))}>
            {q.title}
          </button>
        </h3>
        <div className="meta">
          <span>
            <FileQuestion size={17} />
            {plural(q.count, ['вопрос', 'вопроса', 'вопросов'])}
          </span>
          <span>
            <Clock3 size={17} />
            {q.minutes} мин
          </span>
        </div>
      </div>
      <div className="foot">
        <span>
          <Users size={17} />
          {plural(q.attempts, ['попытка', 'попытки', 'попыток'])}
        </span>
        {teacher ? (
          q.published || q.attempts ? (
            <button className="link" onClick={results}>
              Результаты
            </button>
          ) : (
            <button className="link" onClick={() => edit({ type: 'quiz', id: q.id })}>
              Изменить
            </button>
          )
        ) : (
          <button className="link" onClick={() => start(q)}>
            {q.activeId ? 'Продолжить' : q.attempts ? 'Пройти снова' : 'Начать тест'}
          </button>
        )}
      </div>
    </article>
  );
}
