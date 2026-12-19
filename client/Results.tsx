import { ChevronRight } from 'lucide-react';
import { attemptDate, percentage, plural, type Result } from './api';
import './results.css';

export function ReviewFilter({
  total,
  pending,
  pendingOnly = false,
  change,
}: {
  total: number;
  pending: number;
  pendingOnly?: boolean;
  change: (pendingOnly: boolean) => void;
}) {
  return (
    <div className="tabs review-filter" role="group" aria-label="Статус попытки">
      <button
        aria-label="Все попытки"
        aria-pressed={!pendingOnly}
        onClick={() => {
          if (pendingOnly) change(false);
        }}
      >
        Все попытки <span>{total}</span>
      </button>
      <button
        aria-label="На проверке"
        aria-pressed={pendingOnly}
        onClick={() => {
          if (!pendingOnly) change(true);
        }}
      >
        На проверке <span>{pending}</span>
      </button>
    </div>
  );
}

export function Reports({ attempts }: { attempts: Result[] }) {
  const bins = [0, 0, 0, 0, 0];
  let total = 0,
    correct = 0,
    skipped = 0,
    points = 0,
    count = 0;
  for (const a of attempts) {
    if (a.pendingReview || a.score === null || !a.finishedAt || !a.gradedTotal) continue;
    count++;
    total += a.gradedTotal;
    correct += a.score;
    skipped += a.unanswered ?? 0;
    const percent = Math.round((100 * a.score) / a.gradedTotal);
    points += a.score / a.gradedTotal;
    bins[Math.min(4, Math.floor(percent / 20))]++;
  }
  if (!count) return <p>Графики появятся после первой оценённой попытки.</p>;
  const correctEnd = (100 * correct) / total;
  const wrongEnd = (100 * (total - skipped)) / total;
  const peak = Math.max(...bins);
  return (
    <section className="reports" aria-label="Статистика завершённых попыток">
      <div className="report-card">
        <h3>Оцениваемые вопросы</h3>
        <div className="report-breakdown">
          <div
            className="report-ring"
            aria-hidden="true"
            style={{
              background: `conic-gradient(var(--right) ${correctEnd}%, var(--wrong) ${correctEnd}% ${wrongEnd}%, var(--skip) ${wrongEnd}%)`,
            }}
          >
            <div>
              <b>{Math.round(correctEnd)}%</b>
              <small>верно</small>
            </div>
          </div>
          <dl>
            {[
              ['Верно', correct],
              ['Неверно', total - correct - skipped],
              ['Без ответа', skipped],
            ].map(([label, amount]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{amount}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="report-card">
        <div className="report-header">
          <h3>Распределение результатов</h3>
          <small>
            Средний результат <b>{Math.round((100 * points) / count)}%</b>
          </small>
        </div>
        <div className="histogram">
          {['0–19%', '20–39%', '40–59%', '60–79%', '80–100%'].map((label, index) => (
            <div
              key={label}
              aria-label={label + ' — ' + plural(bins[index], ['попытка', 'попытки', 'попыток'])}
            >
              <b>{bins[index]}</b>
              <span style={{ height: (bins[index] / peak) * 56 + 'px' }} />
              <small>{label}</small>
            </div>
          ))}
        </div>
        <div className="report-count">Попыток с оценкой — {count}</div>
      </div>
    </section>
  );
}

export function Results({
  items,
  teacher,
  play,
  studentProfile = false,
  review,
}: {
  items: Result[];
  teacher: boolean;
  play?: (id: number) => void;
  studentProfile?: boolean;
  review: (id: number) => void;
}) {
  return (
    <div className="table">
      <table className="results-table">
        <thead>
          <tr>
            <th>Тест</th>
            {teacher && !studentProfile && <th>Студент</th>}
            <th>Начало</th>
            <th>Баллы</th>
            <th>Результат</th>
            {teacher && <th>Разбор</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id}>
              <td data-label="Тест">{a.title}</td>
              {teacher && !studentProfile && <td data-label="Студент">{a.student}</td>}
              <td data-label="Начало">{attemptDate(a.startedAt)}</td>
              <td data-label="Баллы">
                {a.pendingReview || a.score === null || !a.gradedTotal
                  ? '—'
                  : a.score + ' / ' + a.gradedTotal}
              </td>
              <td data-label="Результат">
                {a.pendingReview ? (
                  <span className="count-badge review-pending">На проверке</span>
                ) : a.score === null ? (
                  teacher || !play ? (
                    'В процессе'
                  ) : (
                    <button className="link" onClick={() => play(a.id)}>
                      Продолжить
                    </button>
                  )
                ) : a.gradedTotal ? (
                  <b>{percentage(a)}</b>
                ) : (
                  <span>Без оценки</span>
                )}
              </td>
              {teacher && (
                <td data-label="Разбор">
                  {a.finishedAt ? (
                    <button
                      className="link"
                      aria-label={`${a.pendingReview ? 'Проверить' : 'Ответы'} · ${a.student} · ${a.title} · ${attemptDate(a.startedAt)}`}
                      onClick={() => review(a.id)}
                    >
                      {a.pendingReview ? 'Проверить' : 'Ответы'} <ChevronRight size={16} />
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
