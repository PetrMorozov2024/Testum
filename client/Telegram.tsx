import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Link2Off, Send, RotateCw, Clock3, CircleAlert, Ban } from 'lucide-react';
import { api, message, type TelegramStatus, type Delivery, type User } from './api';
import { Modal } from './Editors';

type Link = { url: string; expiresAt: string };
const time = (stamp: string) =>
  new Date(stamp).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

export function TelegramProfile({ user, close }: { user: User; close: () => void }) {
  const [status, set] = useState<TelegramStatus>();
  const [link, offer] = useState<Link>();
  const [disconnect, ask] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [refreshError, alert] = useState('');
  const lock = useRef(false);
  const seq = useRef(0);

  async function check() {
    if (lock.current) return;
    const request = ++seq.current;
    try {
      const current = await api<TelegramStatus>('telegram');
      if (request !== seq.current) return;
      alert('');
      set(current);
      if (current.linked || current.pendingId) offer(undefined);
      if (!current.linked) ask(false);
    } catch (e) {
      if (request === seq.current) alert(message(e));
    }
  }
  useEffect(() => {
    void check();
    const timer = setInterval(() => {
      if (!document.hidden) void check();
    }, 3000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      seq.current++;
    };
  }, []);
  useEffect(() => {
    if (!link) return;
    const timer = setTimeout(
      () => {
        offer(undefined);
        fail('Срок ссылки истёк. Создайте новую ссылку.');
      },
      Math.max(Date.parse(link.expiresAt) - Date.now(), 0),
    );
    return () => clearTimeout(timer);
  }, [link]);

  async function run(action: 'link' | 'confirm' | 'unlink') {
    if (lock.current) return;
    seq.current++;
    lock.current = true;
    wait(true);
    fail('');
    try {
      if (action === 'link') {
        const data = await api<Link>('telegram/link', 'POST');
        if (new URL(data.url).origin !== 'https://t.me')
          throw new Error('Проверьте настройки бота');
        offer(data);
      } else if (action === 'confirm') {
        await api('telegram/confirm', 'POST', { pendingId: status?.pendingId });
      } else {
        await api('telegram', 'DELETE');
        offer(undefined);
      }
    } catch (e) {
      fail(message(e));
    } finally {
      lock.current = false;
      wait(false);
      void check();
    }
  }
  return (
    <Modal title="Профиль Telegram" close={close}>
      <div className="row tg-account">
        <div className="group-mark">
          <Send size={23} />
        </div>
        <div>
          <strong>{user.name}</strong>
          <small>
            {user.role === 'teacher' ? 'Преподаватель' : 'Студент'} · {user.email}
          </small>
        </div>
      </div>
      {status && (
        <>
          {!status.enabled && (
            <p className="notice">Бот временно недоступен. Проверьте подключение позже.</p>
          )}
          {status.linked ? (
            <>
              <p className="tg-connected">
                <CheckCircle2 size={19} /> Подключён аккаунт {status.account}
              </p>
              <p>
                {user.role === 'teacher'
                  ? 'В боте можно создавать тесты, просматривать результаты и отправленные уведомления.'
                  : 'В боте можно получать уведомления, проходить тесты и смотреть результаты.'}
              </p>
              {disconnect ? (
                <>
                  <p>Отключить Telegram? История тестов на сайте сохранится.</p>
                  <div className="row">
                    <button className="secondary" disabled={busy} onClick={() => ask(false)}>
                      Отмена
                    </button>
                    <button
                      className="primary remove"
                      disabled={busy}
                      onClick={() => run('unlink')}
                    >
                      Отключить
                    </button>
                  </div>
                </>
              ) : (
                <div className="row tg-actions">
                  {status.enabled && (
                    <a
                      className="primary tg-link"
                      href={'https://t.me/' + status.username.replace(/^@/, '')}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Send size={17} />
                      Открыть бота
                    </a>
                  )}
                  <button className="link danger" onClick={() => ask(true)}>
                    <Link2Off size={17} />
                    Отключить Telegram
                  </button>
                </div>
              )}
            </>
          ) : status.pendingId ? (
            <>
              <p>
                Подтвердите привязку только своего аккаунта Telegram. Он получит доступ к функциям
                вашей роли.
              </p>
              <strong className="tg-pending">{status.pending}</strong>
              <div className="row tg-actions">
                <button className="secondary" disabled={busy} onClick={() => run('unlink')}>
                  Отклонить
                </button>
                <button className="primary" disabled={busy} onClick={() => run('confirm')}>
                  Подтвердить привязку
                </button>
              </div>
            </>
          ) : (
            status.enabled && (
              <>
                <p>
                  Подключите @{status.username.replace(/^@/, '')}, чтобы{' '}
                  {user.role === 'teacher'
                    ? 'создавать тесты и просматривать результаты в Telegram.'
                    : 'получать уведомления о новых тестах и отвечать в Telegram.'}
                </p>
                {link ? (
                  <>
                    <p>
                      Откройте бота, нажмите «Запустить» и вернитесь сюда для подтверждения. Не
                      пересылайте эту ссылку.
                    </p>
                    <div className="row tg-actions">
                      <a
                        className="primary tg-link"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Send size={17} />
                        Открыть Telegram
                      </a>
                      <small>Ссылка действует до {time(link.expiresAt)}</small>
                    </div>
                    <button className="link" disabled={busy} onClick={() => run('unlink')}>
                      Отменить привязку
                    </button>
                  </>
                ) : (
                  <button className="primary" disabled={busy} onClick={() => run('link')}>
                    <Send size={17} />
                    Подключить Telegram
                  </button>
                )}
              </>
            )
          )}
        </>
      )}
      {!status && !refreshError && <p>Проверяем подключение…</p>}
      {(error || refreshError) && <p role="alert">{error || refreshError}</p>}
    </Modal>
  );
}

const labels = {
  pending: ['В очереди', Clock3],
  unlinked: ['Telegram не подключён', Link2Off],
  sent: ['Отправлено', CheckCircle2],
  failed: ['Ошибка отправки', CircleAlert],
  cancelled: ['Отменено', Ban],
} as const;

export function DeliveryList({ items, refresh }: { items: Delivery[]; refresh: () => void }) {
  const [busy, wait] = useState<number>();
  const [error, fail] = useState('');
  async function retry(id: number) {
    wait(id);
    fail('');
    try {
      await api('telegram/retry/' + id, 'POST');
      refresh();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(undefined);
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="table">
        {items.map((item) => {
          const [label, Icon] = labels[item.status];
          return (
            <div key={item.id} className="entry delivery">
              <div>
                <h3>{item.title}</h3>
                <small>
                  {new Date(item.sentAt ?? item.createdAt).toLocaleString('ru', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </small>
              </div>
              <div>
                {item.student}
                <small>
                  {item.groups.length ? 'Группы · ' + item.groups.join(', ') : 'Без группы'}
                </small>
              </div>
              <div>
                <span className={'delivery-status ' + item.status}>
                  <Icon size={16} />
                  {label}
                </span>
                {item.revoked && item.status === 'sent' && <small>Доступ отозван</small>}
                {item.status === 'failed' && !item.revoked && (
                  <button
                    className="link"
                    disabled={busy !== undefined}
                    onClick={() => retry(item.id)}
                  >
                    <RotateCw size={15} />
                    Повторить отправку
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
