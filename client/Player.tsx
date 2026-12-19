import { useEffect, useState, useRef } from 'react';
import { Clock3, CheckCircle2, Hourglass } from 'lucide-react';
import { api, message, percentage, type Attempt, type Choice } from './api';
import { Modal } from './Editors';

type Answer = { questionId: number; choice: Choice };

export function Player({
  id,
  exit,
  confirm,
  ask,
  close,
}: {
  id: number;
  exit: () => void;
  confirm: boolean;
  ask: () => void;
  close: () => void;
}) {
  const [a, set] = useState<Attempt>();
  const [end, deadline] = useState(0);
  const [left, tick] = useState(0);
  const [index, select] = useState(0);
  const [busy, wait] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, fail] = useState('');
  const [offline, setOffline] = useState(false);
  const foreground = useRef(false);
  const polling = useRef<AbortController | null>(null);
  const pending = useRef<Answer | null>(null);
  const writing = useRef<Promise<boolean> | null>(null);
  const debounce = useRef<number | undefined>(undefined);
  const [draft, setDraft] = useState<Answer | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  async function send(path = '', body?: unknown, background = false) {
    // Устаревший фоновый ответ не должен затереть выбор в браузере.
    if (foreground.current || (background && polling.current)) return false;
    const request = new AbortController();
    if (background) polling.current = request;
    else {
      polling.current?.abort();
      foreground.current = true;
      wait(true);
      fail('');
    }
    try {
      const data = await api<Attempt>(
        'attempts/' + id + path,
        path === '/answer' ? 'PUT' : path ? 'POST' : 'GET',
        body,
        request.signal,
      );
      if (request.signal.aborted) return false;
      setOffline(false);
      const ms = Date.parse(data.deadline) - Date.parse(data.serverTime);
      deadline(Date.now() + ms);
      tick(Math.max(0, Math.ceil(ms / 1000)));
      set(data);
      return !data.finishedAt;
    } catch (e) {
      if (!request.signal.aborted) {
        if (background) setOffline(true);
        else fail(message(e));
      }
      return false;
    } finally {
      if (background) polling.current = null;
      else {
        foreground.current = false;
        wait(false);
      }
    }
  }
  // Пока идёт запрос, новые изменения заменяют предыдущий черновик.
  // Записываем их строго по очереди, чтобы последний ответ остался на сервере.
  async function savePending() {
    while (pending.current) {
      const next = pending.current;
      if (!(await send('/answer', next))) return false;
      if (next === pending.current) {
        pending.current = null;
        setDraft(null);
      }
    }
    return true;
  }
  function flush() {
    window.clearTimeout(debounce.current);
    if (!pending.current) return Promise.resolve(true);
    writing.current ??= savePending().finally(() => {
      writing.current = null;
    });
    return writing.current;
  }
  function answer(questionId: number, choice: Choice) {
    pending.current = { questionId, choice };
    setDraft(pending.current);
    fail('');
    window.clearTimeout(debounce.current);
    if (typeof choice === 'string' && left > 2) {
      debounce.current = window.setTimeout(() => void flush(), 300);
    } else void flush();
  }
  async function proceed(action: () => void | Promise<boolean>) {
    setMoving(true);
    try {
      if (await flush()) {
        setTyping(null);
        await action();
      }
    } finally {
      setMoving(false);
    }
  }
  useEffect(() => {
    void send();
    return () => {
      void flush();
    };
  }, [id]);
  useEffect(() => {
    if (!a || (a.finishedAt && !a.pendingReview)) return;
    const sync = () => {
      if (!document.hidden) void send('', undefined, true);
      else if (!a.finishedAt) void flush();
    };
    const interval = setInterval(sync, a.pendingReview ? 7000 : 3000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(interval);
      polling.current?.abort();
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [a?.id, a?.finishedAt, a?.pendingReview]);
  useEffect(() => {
    if (!end || a?.finishedAt) return;
    const timer = setInterval(() => tick(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 300);
    return () => clearInterval(timer);
  }, [end, a?.finishedAt]);
  useEffect(() => {
    if (!left && !busy && a && !a.finishedAt && !error) void send();
  }, [left, busy, a, error]);
  const retry = error && (
    <div role="alert">
      {error}
      <button className="link" onClick={() => (draft ? flush() : send())}>
        Повторить
      </button>
    </div>
  );
  if (!a) return <section className="panel">{retry || 'Загружаем вопросы…'}</section>;
  if (a.finishedAt)
    return (
      <section className="panel score" aria-live="polite">
        {a.pendingReview ? <Hourglass size={54} /> : <CheckCircle2 size={54} />}
        <h1>{a.title}</h1>
        <p>
          {a.deadline === a.finishedAt
            ? 'Время истекло. Попытка завершена автоматически.'
            : 'Тест завершён'}
        </p>
        {a.pendingReview ? (
          <>
            <h2>На проверке</h2>
            <p>
              Преподаватель проверит текстовые ответы. Итог появится здесь и в разделе «Результаты».
            </p>
            {offline && (
              <small role="alert">Не удалось обновить статус. Повторяем подключение…</small>
            )}
          </>
        ) : a.gradedTotal > 0 && a.score !== null ? (
          <>
            <strong>{percentage(a)}</strong>
            <p>
              Верных ответов — {a.score} из {a.gradedTotal}
            </p>
            {a.gradedTotal < a.total && <p>В этой попытке текстовые ответы не учитывались.</p>}
          </>
        ) : (
          <>
            <h2>Без оценки</h2>
            <p>Ваши ответы доступны преподавателю.</p>
          </>
        )}
        <button className="primary" onClick={exit}>
          К тестам
        </button>
      </section>
    );
  const needsReview = a.manualReview && a.questions.some((question) => question.kind === 'text');
  const q = a.questions[index];
  const chosen = draft?.questionId === q.id ? draft.choice : a.choices[q.id];
  const selected = Array.isArray(chosen) ? chosen : [];
  const written = typing ?? (typeof chosen === 'string' ? chosen : '');
  const multiple = q.kind === 'multiple';
  const locked = !left || moving;
  const answered = Object.keys(a.choices).length;
  return (
    <section className="panel">
      <div className="row">
        <h2>{a.title}</h2>
        <b className={left < 60 ? 'timer danger' : 'timer'}>
          <Clock3 size={20} />
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </b>
      </div>
      <div className="steps">
        {a.questions.map((q, i) => (
          <button
            key={q.id}
            disabled={locked}
            className={index === i ? 'primary' : q.id in a.choices ? 'saved' : ''}
            onClick={() => proceed(() => select(i))}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <p>
        Вопрос {index + 1} из {a.total}
      </p>
      <h2>{q.text}</h2>
      {q.image && <img className="attachment" src={q.image} alt="Иллюстрация к вопросу" />}
      {q.kind === 'text' ? (
        <label className="written-answer">
          Свой ответ · {needsReview ? 'проверит преподаватель' : 'без оценки'}
          <textarea
            aria-label="Ваш ответ"
            placeholder="Введите ответ"
            value={written}
            maxLength={240}
            disabled={locked}
            onChange={(e) => {
              setTyping(e.target.value);
              answer(q.id, e.target.value);
            }}
            onBlur={() => {
              setTyping(null);
              void flush();
            }}
          />
          <small>
            {needsReview
              ? 'За верный ответ — 1 балл, за ошибку или пропуск — 0.'
              : 'Можно пропустить. Ответ увидит преподаватель.'}{' '}
            {written.length} / 240
          </small>
        </label>
      ) : (
        <>
          {multiple && <p>Выберите все верные варианты.</p>}
          <div className="options">
            {q.options.map((s, i) => (
              <label key={i}>
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name="answer"
                  checked={multiple ? selected.includes(i) : chosen === i}
                  disabled={locked}
                  onChange={(e) => {
                    if (!multiple) answer(q.id, i);
                    else
                      answer(
                        q.id,
                        e.target.checked ? [...selected, i] : selected.filter((n) => n !== i),
                      );
                  }}
                />
                {s}
              </label>
            ))}
          </div>
        </>
      )}
      {retry}
      {offline && !error && (
        <small role="alert">Не удалось обновить ответы. Повторяем подключение…</small>
      )}
      <p>
        {busy || (draft && !error) ? 'Сохраняем…' : `Сохранено ответов — ${answered} из ${a.total}`}
      </p>
      <div className="row">
        <button className="secondary" disabled={locked} onClick={() => proceed(ask)}>
          Завершить тест
        </button>
        {index < a.total - 1 && (
          <button
            className="primary"
            disabled={locked}
            onClick={() => proceed(() => select(index + 1))}
          >
            Далее
          </button>
        )}
      </div>
      {confirm && (
        <Modal title="Завершить тест?" close={close}>
          <p>
            Получено ответов — {answered} из {a.total}. Изменить их после завершения уже нельзя.
            {needsReview && ' Итог появится после проверки преподавателем.'}
          </p>
          <button
            className="primary"
            disabled={locked}
            onClick={() => {
              close();
              void proceed(() => send('/finish'));
            }}
          >
            {needsReview
              ? 'Отправить на проверку'
              : a.gradedTotal
                ? 'Показать результат'
                : 'Завершить без оценки'}
          </button>
        </Modal>
      )}
    </section>
  );
}
