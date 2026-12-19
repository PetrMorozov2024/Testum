import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, message, setApiUser, type User } from './api';
import { Login } from './Login';

type SessionView = { user?: User; error?: string; loading?: boolean };

// Cookie с JWT управляется сервером. Между вкладками передаём только сигнал о смене сеанса.
export function Session({ children }: { children: (user: User, logout: () => void) => ReactNode }) {
  const [view, setView] = useState<SessionView>({ loading: true });
  const sequence = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  function accept(user?: User, notify = false) {
    sequence.current++;
    setApiUser(user?.id);
    setView({ user });
    if (notify) channel.current?.postMessage('refresh');
  }
  async function check() {
    const request = ++sequence.current;
    try {
      const me = await api<User>('auth/me');
      if (sequence.current === request) accept(me);
    } catch (e) {
      if (sequence.current !== request) return;
      if (e instanceof ApiError && e.status === 401) accept();
      else setView((prev) => ({ user: prev.user, error: message(e) }));
    }
  }
  async function logout() {
    try {
      await api('auth/logout', 'POST');
      window.history.replaceState(null, '', location.pathname);
      accept(undefined, true);
    } catch (e) {
      setView((prev) => ({ ...prev, error: message(e) }));
    }
  }
  useEffect(() => {
    sessionStorage.removeItem('token'); // Удаляем остатки старого способа входа.
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('testum-session');
      channel.current.onmessage = check;
    }
    void check();
    window.addEventListener('focus', check);
    window.addEventListener('session-changed', check);
    return () => {
      channel.current?.close();
      window.removeEventListener('focus', check);
      window.removeEventListener('session-changed', check);
    };
  }, []);
  if (view.loading) return <div className="empty">Проверяем вход…</div>;
  return (
    <>
      {view.error && (
        <div role="alert" className="notice">
          {view.error}{' '}
          <button className="link" onClick={check}>
            Проверить сеанс
          </button>
        </div>
      )}
      {view.user
        ? children(view.user, logout)
        : !view.error && <Login enter={(user) => accept(user, true)} />}
    </>
  );
}
