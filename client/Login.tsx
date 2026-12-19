import { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, MailCheck } from 'lucide-react';
import { api, message, type User } from './api';
import { Cover } from './Cover';
import { ThemePicker } from './ThemePicker';

export function Logo({ home }: { home: () => void }) {
  return (
    <button className="logo" aria-label="Тестум — на главную" onClick={home}>
      <img src="/mark.svg" alt="" width="37" height="37" />
      Тестум
    </button>
  );
}
type Challenge = { challengeId: string; retryAfter: number };
type Pending = Challenge & { email: string; until: number };
function readPending(): Pending | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem('testum-confirm') || 'null');
    if (value?.challengeId && value.until + 19 * 60000 > Date.now()) return value;
  } catch {
    return;
  }
}
export function Login({ enter }: { enter: (u: User) => void }) {
  const [reg, toggle] = useState(!!window.history.state?.register);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [demo, enable] = useState(false);
  const [pending, setPending] = useState(readPending);
  const [now, setNow] = useState(Date.now);
  const [code, setCode] = useState('');
  const countdown = pending ? Math.max(0, Math.ceil((pending.until - now) / 1000)) : 0;
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);
  function reset() {
    sessionStorage.removeItem('testum-confirm');
    setPending(undefined);
    setCode('');
    fail('');
  }
  function showLogin() {
    if (pending) return reset();
    if (reg) window.history.back();
  }
  useEffect(() => {
    function restore() {
      reset();
      toggle(!!window.history.state?.register);
      fail('');
    }
    window.addEventListener('popstate', restore);
    api<{ demo: boolean }>('auth/config')
      .then((x) => enable(x.demo))
      .catch((e) => fail(message(e)));
    return () => window.removeEventListener('popstate', restore);
  }, []);
  async function login(
    data: Record<string, unknown>,
    register = false,
    action = register ? 'register' : 'login',
  ) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      const res = await api<{ user: User } | Challenge>('auth/' + action, 'POST', data);
      if ('challengeId' in res) {
        const next = {
          ...res,
          email: pending?.email ?? String(data.email),
          until: Date.now() + res.retryAfter * 1000,
        };
        setNow(Date.now());
        setCode('');
        setPending(next);
        sessionStorage.setItem('testum-confirm', JSON.stringify(next));
        wait(false);
        return;
      }
      reset();
      window.history.replaceState(null, '', location.pathname + location.search);
      enter(res.user);
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <div className="login">
      <section>
        <div className="row">
          <Logo home={showLogin} />
          <ThemePicker />
        </div>
        {pending ? (
          <>
            <h1>Подтвердите почту</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void login({ code, challengeId: pending.challengeId }, false, 'verify');
              }}
            >
              <p role="status" style={{ overflowWrap: 'anywhere' }}>
                Код отправлен на <strong>{pending.email}</strong>. Введите его в течение 10 минут.
                Если письма нет, проверьте папку «Спам».
              </p>
              <label>
                Код из письма
                <input
                  autoFocus
                  required
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  style={{ fontSize: '1.35rem', letterSpacing: '0.3em', textAlign: 'center' }}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy || code.length !== 6}>
                <MailCheck size={18} />
                Подтвердить и войти
              </button>
              <button
                className="secondary"
                type="button"
                disabled={busy || !!countdown}
                onClick={() => void login({ challengeId: pending.challengeId }, false, 'resend')}
              >
                {countdown ? 'Повторить через ' + countdown + ' с' : 'Отправить новый код'}
              </button>
              <button className="link" type="button" disabled={busy} onClick={reset}>
                Вернуться к форме
              </button>
            </form>
          </>
        ) : (
          <>
            <h1>{reg ? 'Регистрация' : 'Вход в систему'}</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void login(Object.fromEntries(new FormData(e.currentTarget)), reg);
              }}
            >
              {reg && (
                <label>
                  Имя и фамилия
                  <input name="name" required minLength={2} maxLength={70} />
                </label>
              )}
              <label>
                Электронная почта
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  placeholder="name@example.ru"
                />
              </label>
              <label>
                Пароль
                <input
                  type="password"
                  name="password"
                  required
                  minLength={8}
                  maxLength={64}
                  autoComplete={reg ? 'new-password' : 'current-password'}
                  placeholder="От 8 символов"
                />
              </label>
              {reg && (
                <label>
                  Код преподавателя
                  <input name="teacherCode" placeholder="Студенты оставляют поле пустым" />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button disabled={busy} className="primary">
                {reg ? 'Создать аккаунт' : 'Войти'}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => {
                  if (reg) return showLogin();
                  window.history.pushState({ register: true }, '', '#register');
                  toggle(true);
                  fail('');
                }}
              >
                {reg ? 'Уже есть аккаунт? Войти' : 'Зарегистрироваться'}
              </button>
            </form>
            {demo && !reg && (
              <div className="demo">
                <p>Демонстрационный вход</p>
                <div className="row">
                  {['teacher', 'student'].map((role, i) => (
                    <button
                      key={role}
                      disabled={busy}
                      className="secondary"
                      onClick={() =>
                        login({ email: role + '@example.test', password: 'Demo2026!' })
                      }
                    >
                      {i ? <GraduationCap size={19} /> : <BookOpen size={18} />}
                      {i ? 'Студент' : 'Преподаватель'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>
      <div className="mosaic">
        {[0, 1, 2, 3].map((i) => (
          <Cover index={i} key={i} />
        ))}
      </div>
    </div>
  );
}
