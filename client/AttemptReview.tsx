import { useEffect, useState, useRef, type Ref } from 'react';
import { CheckCircle2, CircleMinus, CircleX, TextCursorInput } from 'lucide-react';
import {
  api,
  ApiError,
  attemptDate,
  correctLabels,
  message,
  percentage,
  type Result,
  type Review,
  type ReviewedQuestion,
} from './api';
import { Modal } from './Editors';

function needsMark(q: ReviewedQuestion) {
  return q.kind === 'text' && typeof q.choice === 'string' && q.choice.trim().length > 0;
}

function ReviewItem({
  q,
  index,
  pending,
  mark,
  choose,
  disabled,
  firstMissing,
}: {
  q: ReviewedQuestion;
  index: number;
  pending: boolean;
  mark?: boolean;
  choose: (correct: boolean) => void;
  disabled: boolean;
  firstMissing?: Ref<HTMLButtonElement>;
}) {
  const written = q.kind === 'text';
  const skipped = written ? !needsMark(q) : q.choice == null;
  const grading = written && pending && !skipped;
  const ungraded = written && !pending && q.isCorrect === null;
  const correct = grading ? mark : q.isCorrect;
  const neutral = ungraded || (grading && correct === undefined);
  const status = neutral ? 'ungraded' : skipped ? 'skip' : correct ? 'right' : 'wrong';
  const Icon = neutral ? TextCursorInput : skipped ? CircleMinus : correct ? CheckCircle2 : CircleX;
  const label = ungraded
    ? 'Без оценки'
    : skipped
      ? 'Без ответа'
      : neutral
        ? 'На проверке'
        : correct
          ? 'Верно'
          : 'Неверно';
  const selected =
    typeof q.choice === 'string'
      ? [q.choice]
      : (Array.isArray(q.choice) ? q.choice : q.choice == null ? [] : [q.choice]).map(
          (i) => q.options[i],
        );
  return (
    <li className="review-item">
      <div className="review-label">
        <span>Вопрос {index + 1}</span>
        <strong className={status}>
          <Icon size={16} />
          {label}
        </strong>
      </div>
      <h3>{q.text}</h3>
      {q.image && <img className="attachment" src={q.image} alt="Иллюстрация к вопросу" />}
      <dl>
        <dt>{written ? 'Свой ответ' : 'Ответ студента'}</dt>
        <dd>
          {skipped
            ? written
              ? 'Ответ не введён'
              : '—'
            : selected.map((s, i) => <div key={i}>{s}</div>)}
        </dd>
        {!written && (
          <>
            <dt>{q.kind === 'multiple' ? 'Верные варианты' : 'Верный ответ'}</dt>
            <dd className="right">
              {correctLabels(q).map((s, i) => (
                <div key={i}>{s}</div>
              ))}
            </dd>
          </>
        )}
      </dl>
      {grading && (
        <div className="review-marks" role="group" aria-label={`Оценка за вопрос ${index + 1}`}>
          {[true, false].map((value) => (
            <button
              className={value ? 'right' : 'wrong'}
              key={String(value)}
              ref={value ? firstMissing : undefined}
              aria-pressed={mark === value}
              aria-label={value ? 'Верно' : 'Неверно'}
              disabled={disabled}
              onClick={() => choose(value)}
            >
              {value ? 'Верно · 1 балл' : 'Неверно · 0 баллов'}
            </button>
          ))}
        </div>
      )}
      {written && skipped && !ungraded && <small>За пропуск — 0 баллов.</small>}
    </li>
  );
}

export function AttemptReview({
  id,
  result,
  close,
  refresh,
}: {
  id: number;
  result?: Result;
  close: () => void;
  refresh: () => void;
}) {
  const [review, setReview] = useState<Review>();
  const [error, fail] = useState('');
  const [marks, setMarks] = useState<Record<number, boolean>>({});
  const [busy, wait] = useState(false);
  const [mistakesOnly, filter] = useState(false);
  const [textOnly, filterText] = useState(true);
  const [notice, notify] = useState('');
  const [revision, reload] = useState(0);
  const firstMissing = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const path = 'attempts/' + id;

  useEffect(() => {
    const controller = new AbortController();
    api<Review>(path + '/review', 'GET', undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setReview(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(message(e));
      });
    return () => controller.abort();
  }, [path, revision]);

  const questions = review?.questions ?? [];
  const pending = review?.pendingReview ?? result?.pendingReview ?? false;
  const written = questions.filter(needsMark);
  const remaining = written.filter((q) => marks[q.id] === undefined);
  const mistakes = questions.filter((q) => q.isCorrect === false).length;
  async function submit() {
    if (!pending || busy || remaining.length || !review) return;
    fail('');
    wait(true);
    try {
      const data = await api<Review>(path + '/grade', 'POST', {
        marks: written.map((q) => ({ questionId: q.id, correct: marks[q.id] })),
      });
      setReview(data);
      notify('Оценка сохранена и доступна студенту.');
      refresh();
      summary.current?.scrollIntoView({ block: 'start' });
      summary.current?.focus();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        notify('Эта попытка уже проверена. Показан сохранённый результат.');
        setReview(undefined);
        reload((value) => value + 1);
        refresh();
      } else fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      title={pending ? 'Проверка попытки' : 'Разбор попытки'}
      close={() => {
        if (busy) return;
        if (review && result && review.pendingReview !== result.pendingReview) refresh();
        close();
      }}
    >
      <div className="attempt-review">
        <div className="review-summary" ref={summary} tabIndex={-1}>
          {result && (
            <>
              <h3>{result.title}</h3>
              <div>
                {result.student} · {attemptDate(result.startedAt)}
              </div>
            </>
          )}
          {review && (
            <>
              {notice && <strong role="status">{notice}</strong>}
              {pending ? (
                <>
                  <b>На проверке</b>
                  <small>
                    {written.length
                      ? 'Оцените каждый текстовый ответ. За пропуски автоматически начисляется 0 баллов.'
                      : 'Все текстовые вопросы пропущены. Подтвердите результат с нулём баллов за пропуски.'}
                  </small>
                </>
              ) : review.gradedTotal ? (
                <b>
                  Верно — {review.score} из {review.gradedTotal} ({percentage(review)})
                </b>
              ) : (
                <b>Без оценки</b>
              )}
              {!pending && review.gradedTotal < review.total && (
                <small>В этой попытке текстовые ответы не учитывались.</small>
              )}
            </>
          )}
        </div>
        {!review ? (
          error ? (
            <div role="alert">
              {error}{' '}
              <button
                className="link"
                onClick={() => {
                  fail('');
                  reload((value) => value + 1);
                }}
              >
                Повторить
              </button>
            </div>
          ) : (
            <p>Загружаем ответы…</p>
          )
        ) : (
          <>
            {pending
              ? questions.some((q) => q.kind !== 'text') && (
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={textOnly}
                      onChange={(e) => filterText(e.target.checked)}
                    />
                    Только текстовые ответы
                  </label>
                )
              : mistakes > 0 && (
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={mistakesOnly}
                      onChange={(e) => filter(e.target.checked)}
                    />
                    Только ошибки и пропуски ({mistakes})
                  </label>
                )}
            <ol>
              {questions.map((q, index) => {
                if (pending ? textOnly && q.kind !== 'text' : mistakesOnly && q.isCorrect !== false)
                  return null;
                return (
                  <ReviewItem
                    key={q.id}
                    q={q}
                    firstMissing={remaining[0]?.id === q.id ? firstMissing : undefined}
                    index={index}
                    pending={pending}
                    mark={marks[q.id]}
                    disabled={busy}
                    choose={(correct) => setMarks((prev) => ({ ...prev, [q.id]: correct }))}
                  />
                );
              })}
            </ol>
            {pending && (
              <div className="review-submit">
                {error && <div role="alert">{error}</div>}
                {remaining.length > 0 ? (
                  <button className="link" onClick={() => firstMissing.current?.focus()}>
                    Осталось проверить — {remaining.length}
                  </button>
                ) : (
                  <b>После отправки изменить оценку нельзя.</b>
                )}
                <button
                  className="primary"
                  disabled={busy || remaining.length > 0}
                  onClick={submit}
                >
                  {busy ? 'Отправляем…' : 'Отправить результат'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
