import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import {
  BookOpen,
  Bell,
  Users,
  Send,
  ChartNoAxesColumn,
  ChevronDown,
  GraduationCap,
  Files,
  LayoutGrid,
  List,
  LogOut,
  Plus,
  Search,
} from 'lucide-react';
import '@fontsource-variable/manrope';
import './styles.css';
import './winter.css';
import './motion.css';
import { api, correctLabels, message, type User, type Quiz } from './api';
import { Logo } from './Login';
import { Session } from './Session';
import { GroupList, GroupEditor } from './Groups';
import { TelegramProfile, DeliveryList } from './Telegram';
import { useCatalog } from './useCatalog';
import { Modal, QuestionEditor, QuizEditor } from './Editors';
import { Player } from './Player';
import { home, useNavigation, type Page } from './navigation';
import { QuizCard } from './QuizCard';
import { QuestionList } from './QuestionList';
import { Results, Reports, ReviewFilter } from './Results';
import { AttemptReview } from './AttemptReview';
import { resultRoster } from './resultFilters';
import { ThemePicker } from './ThemePicker';
import { Students } from './Students';
import { Pagination } from './Pagination';

function App() {
  return (
    <Session>{(user, logout) => <Dashboard key={user.id} user={user} logout={logout} />}</Session>
  );
}

function Dashboard({ user, logout }: { user: User; logout: () => void }) {
  const teacher = user.role === 'teacher';
  const { view, visit, edit, close, play } = useNavigation(user.id, teacher);
  const { page, modal, playing, query, filter } = view;
  const reporting = teacher && page === 'attempts';

  const {
    quizzes,
    questions,
    results,
    groups,
    students,
    deliveries,
    telegram,
    error,
    busy,
    refresh,
    addQuestion,
  } = useCatalog(page, teacher, !!playing, !!modal);
  const [list, switchList] = useState(false);
  const [menu, open] = useState<number>();
  const [saving, save] = useState(false);
  const [actionError, report] = useState('');
  useEffect(() => {
    open(undefined);
    report('');
  }, [view]);
  const pages: [Page, string, typeof Files][] = [
    ['quizzes', teacher ? 'Мои тесты' : 'Тесты', Files],
    ['questions', 'Банк вопросов', BookOpen],
    ['groups', 'Группы', Users],
    ['students', 'Студенты', GraduationCap],
    ['attempts', 'Результаты', ChartNoAxesColumn],
    ['notifications', 'Уведомления', Bell],
  ];
  useEffect(() => {
    function close() {
      open(undefined);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('click', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', key);
    };
  }, []);
  function navigate(next: Page, filterBy = 0) {
    if (
      page === next &&
      !playing &&
      !view.studentId &&
      !view.resultGroupId &&
      !view.resultStudentId &&
      !view.pendingOnly &&
      filter === filterBy &&
      !query &&
      view.number === 1
    )
      refresh();
    else visit({ ...home, page: next, filter: filterBy });
  }
  function done() {
    close();
    refresh();
  }
  function choose(filter: number) {
    if (view.filter !== filter) visit({ ...view, filter, number: 1 });
  }
  function paginate(number: number) {
    visit({ ...view, number });
  }
  async function action(run: () => Promise<void>) {
    save(true);
    report('');
    try {
      await run();
    } catch (e) {
      report(message(e));
    } finally {
      save(false);
    }
  }
  const includes = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const found = quizzes.filter((q) => includes(q.title));
  const quizTabs = [
    found,
    found.filter((q) => (teacher ? q.published : !q.attempts)),
    found.filter((q) => (teacher ? !q.published : q.attempts > 0)),
  ];
  const filtered = questions.filter((q) => includes(q.text));
  const roster = reporting
    ? resultRoster(groups, students, view.resultGroupId, view.resultStudentId)
    : undefined;
  const hasFilters = !!(
    query ||
    filter ||
    roster?.groupId ||
    roster?.studentId ||
    view.pendingOnly
  );
  const matchingAttempts = results.filter(
    (a) =>
      (!filter || a.quizId === filter) &&
      (!roster || roster.matches(a)) &&
      includes(a.title + ' ' + a.student),
  );
  const pendingAttempts = matchingAttempts.filter((a) => a.pendingReview);
  const attempts = view.pendingOnly ? pendingAttempts : matchingAttempts;
  const matchingIds = new Set(
    students.filter((s) => includes(s.name + ' ' + s.email)).map((s) => s.id),
  );
  const visibleGroups = groups.filter(
    (g) => includes(g.name) || g.studentIds.some((id) => matchingIds.has(id)),
  );
  const visibleDeliveries = deliveries.filter(
    (d) =>
      (!filter || d.quizId === filter) && includes([d.title, d.student, ...d.groups].join(' ')),
  );
  const count =
    page === 'groups'
      ? visibleGroups.length
      : page === 'notifications'
        ? visibleDeliveries.length
        : page === 'quizzes'
          ? quizTabs[filter]?.length
          : page === 'questions'
            ? filtered.length
            : attempts.length;
  const size = page === 'quizzes' ? 6 : 10;
  const number = Math.min(view.number, Math.ceil(count / size) || 1);
  const slice = <T,>(items: T[]) => items.slice((number - 1) * size, number * size);
  const choices = new Map(results.map((a) => [a.quizId, a.title]));
  for (const q of quizzes) choices.set(q.id, q.title);
  for (const d of deliveries) if (!choices.has(d.quizId)) choices.set(d.quizId, d.title);
  const nav = pages.filter(([key]) => teacher || key === 'quizzes' || key === 'attempts');
  function popup(id: number) {
    return (e: React.MouseEvent) => {
      e.stopPropagation();
      open(menu === id ? undefined : id);
    };
  }
  function start(q: Quiz) {
    if (q.activeId) play(q.activeId);
    else edit({ type: 'start', id: q.id });
  }
  const quiz = modal && 'id' in modal ? quizzes.find((q) => q.id === modal.id) : undefined;
  const group = modal?.type === 'group' ? groups.find((g) => g.id === modal.id) : undefined;
  const question =
    modal?.type === 'question' ? questions.find((q) => q.id === modal.id) : undefined;
  return (
    <>
      <header>
        <div className="wrap header">
          <Logo home={() => navigate('quizzes')} />
          {!playing && (
            <nav className={teacher ? 'teacher-nav' : ''}>
              {nav.map(([key, title, Icon]) => (
                <button
                  key={key}
                  aria-label={title}
                  title={title}
                  aria-current={page === key ? 'page' : undefined}
                  onClick={() => navigate(key)}
                >
                  <Icon size={19} />
                  <span>{title}</span>
                  {teacher && (
                    <span className="short-label" aria-hidden="true">
                      {
                        {
                          quizzes: 'Тесты',
                          questions: 'Вопросы',
                          groups: 'Группы',
                          students: 'Студенты',
                          attempts: 'Итоги',
                          notifications: 'Отправки',
                        }[key]
                      }
                    </span>
                  )}
                </button>
              ))}
            </nav>
          )}
          <div className="account-tools">
            <ThemePicker />
            {!playing && (
              <button
                className="icon telegram-shortcut"
                title="Подключение Telegram"
                aria-label="Профиль Telegram"
                onClick={() => edit({ type: 'telegram' })}
              >
                <Send size={18} />
              </button>
            )}
            <div className="relative">
              <button className="profile" onClick={popup(-1)} aria-expanded={menu === -1}>
                <span className="avatar">
                  {user.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((s) => s[0])
                    .join('')}
                </span>
                <span>
                  {user.name}
                  <small>{teacher ? 'Преподаватель' : 'Студент'}</small>
                </span>
                <ChevronDown size={17} />
              </button>
              {menu === -1 && (
                <div className="pop">
                  <small>{user.email}</small>
                  <button onClick={() => edit({ type: 'telegram' })}>
                    <Send size={17} />
                    Telegram
                  </button>
                  <button onClick={logout}>
                    <LogOut size={17} />
                    Выйти
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className="wrap" data-playing={playing ? true : undefined}>
        {playing ? (
          <Player
            key={playing}
            id={playing}
            exit={() => navigate('quizzes')}
            confirm={modal?.type === 'finish'}
            ask={() => edit({ type: 'finish' })}
            close={close}
          />
        ) : page === 'students' && teacher ? (
          <Students
            view={view}
            visit={visit}
            students={students}
            groups={groups}
            results={results}
            busy={busy}
            error={error}
            retry={refresh}
            review={(id) => edit({ type: 'review', id })}
          />
        ) : (
          <>
            <div className="row title">
              <h1>{nav.find((x) => x[0] === page)?.[1]}</h1>
              {reporting && hasFilters && (
                <button className="link" onClick={() => visit({ ...home, page })}>
                  Сбросить фильтры
                </button>
              )}
              {teacher && page === 'groups' && (
                <button className="primary" onClick={() => edit({ type: 'group' })}>
                  <Plus size={20} />
                  Создать группу
                </button>
              )}
              {teacher && (page === 'quizzes' || page === 'questions') && (
                <button
                  className="primary"
                  onClick={() => edit(page === 'quizzes' ? { type: 'quiz' } : { type: 'question' })}
                >
                  <Plus size={20} />
                  {page === 'quizzes' ? 'Создать тест' : 'Добавить вопрос'}
                </button>
              )}
            </div>
            <div className={reporting ? 'toolbar result-filters' : 'row toolbar'}>
              {page === 'quizzes' && (
                <div className="tabs">
                  {(teacher
                    ? ['Все', 'Опубликованные', 'Черновики']
                    : ['Все', 'Новые', 'Мои попытки']
                  ).map((text, i) => (
                    <button key={i} aria-pressed={i === filter} onClick={() => choose(i)}>
                      {text} <span>{quizTabs[i].length}</span>
                    </button>
                  ))}
                </div>
              )}
              {(page === 'notifications' || page === 'attempts') && (
                <select
                  aria-label="Фильтр по тесту"
                  value={filter}
                  onChange={(e) => choose(+e.target.value)}
                >
                  <option value="0">Все тесты</option>
                  {[...choices].map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              )}
              {roster && (
                <>
                  <select
                    aria-label="Фильтр по группе"
                    value={roster.groupId}
                    onChange={(e) => {
                      const next = resultRoster(
                        groups,
                        students,
                        +e.target.value,
                        roster.studentId,
                      );
                      visit({
                        ...view,
                        resultGroupId: next.groupId,
                        resultStudentId: next.studentId,
                        number: 1,
                      });
                    }}
                  >
                    <option value={0}>Все группы</option>
                    <option value={-1}>Без группы</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Фильтр по студенту"
                    title={roster.options.find((s) => s.id === roster.studentId)?.label}
                    value={roster.studentId}
                    onChange={(e) =>
                      visit({ ...view, resultStudentId: +e.target.value, number: 1 })
                    }
                  >
                    <option value={0}>Все студенты</option>
                    {roster.options.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <div className="tools">
                <label className="search">
                  <Search size={19} />
                  <input
                    aria-label="Поиск"
                    type="search"
                    value={query}
                    placeholder={
                      page === 'quizzes'
                        ? 'Поиск тестов'
                        : page === 'questions'
                          ? 'Поиск вопросов'
                          : page === 'groups'
                            ? 'Поиск групп и студентов'
                            : page === 'notifications'
                              ? 'Студент, группа или тест'
                              : 'Поиск результатов'
                    }
                    onChange={(e) => visit({ ...view, query: e.target.value, number: 1 }, true)}
                  />
                </label>
                {page === 'quizzes' && (
                  <div className="view">
                    {[LayoutGrid, List].map((Icon, i) => (
                      <button
                        className="icon"
                        aria-label={i ? 'Список' : 'Сетка'}
                        aria-pressed={list === !!i}
                        key={i}
                        onClick={() => switchList(!!i)}
                      >
                        <Icon size={19} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {page === 'attempts' && (
              <ReviewFilter
                total={matchingAttempts.length}
                pending={pendingAttempts.length}
                pendingOnly={view.pendingOnly}
                change={(pendingOnly) => visit({ ...view, pendingOnly, number: 1 })}
              />
            )}
            {page === 'notifications' && telegram && !telegram.enabled && (
              <p className="notice">Бот временно недоступен. Уведомления ожидают подключения.</p>
            )}
            {error ? (
              <div className="empty" role="alert">
                {error}
                <button className="link" onClick={done}>
                  Повторить
                </button>
              </div>
            ) : busy ? (
              <div className="empty">Загрузка…</div>
            ) : !count ? (
              <div className="empty">
                {view.pendingOnly
                  ? 'Нет попыток на проверке'
                  : hasFilters
                    ? 'По вашему запросу ничего не найдено'
                    : page === 'notifications'
                      ? 'Пока нет уведомлений. Здесь появятся отправки после публикации теста.'
                      : page === 'groups'
                        ? 'Создайте первую группу, чтобы назначать тесты нескольким студентам сразу.'
                        : page === 'attempts'
                          ? 'Пока нет попыток'
                          : page === 'questions'
                            ? 'В банке пока нет вопросов'
                            : 'Пока нет тестов'}
              </div>
            ) : (
              <>
                {page === 'quizzes' && (
                  <div className={list ? 'cards list' : 'cards'}>
                    {slice(quizTabs[filter]).map((q) => (
                      <QuizCard
                        key={q.id}
                        q={q}
                        teacher={teacher}
                        expanded={menu === q.id}
                        toggle={popup(q.id)}
                        edit={edit}
                        start={start}
                        results={() => navigate('attempts', q.id)}
                      />
                    ))}
                  </div>
                )}
                {page === 'groups' && (
                  <GroupList items={slice(visibleGroups)} students={students} edit={edit} />
                )}
                {page === 'notifications' && (
                  <DeliveryList items={slice(visibleDeliveries)} refresh={refresh} />
                )}
                {page === 'questions' && <QuestionList items={slice(filtered)} edit={edit} />}
                {page === 'attempts' && (
                  <>
                    {teacher && !view.pendingOnly && <Reports attempts={attempts} />}
                    <Results
                      items={slice(attempts)}
                      teacher={teacher}
                      play={play}
                      review={(id) => edit({ type: 'review', id })}
                    />
                  </>
                )}
                <Pagination count={count} size={size} number={number} paginate={paginate} />
              </>
            )}
          </>
        )}
      </main>
      {modal?.type === 'telegram' && <TelegramProfile user={user} close={close} />}
      {teacher && modal?.type === 'review' && (
        <AttemptReview
          key={modal.id}
          id={modal.id}
          result={results.find((a) => a.id === modal.id)}
          refresh={refresh}
          close={close}
        />
      )}
      {modal?.type === 'group' && (!modal.id || group) && (
        <GroupEditor item={group} students={students} close={close} done={done} />
      )}
      {!busy && !error && (modal?.type === 'start' || modal?.type === 'preview') && !quiz && (
        <Modal title="Тест недоступен" close={close}>
          <p>Проверьте, что вы вошли в нужный аккаунт и тест всё ещё опубликован.</p>
          <button className="primary" onClick={close}>
            К тестам
          </button>
        </Modal>
      )}
      {modal?.type === 'quiz' && (!modal.id || quiz) && (
        <QuizEditor
          item={
            modal.copy && quiz
              ? { ...quiz, id: 0, title: quiz.title + ' (копия)', published: false }
              : quiz
          }
          close={close}
          done={done}
          groups={groups}
          students={students}
          questions={questions}
          adding={!!modal.adding}
          toggleQuestion={(adding) => (adding ? edit({ ...modal, adding }) : close())}
          addQuestion={addQuestion}
        />
      )}
      {modal?.type === 'question' && (!modal.id || question) && (
        <QuestionEditor item={question} close={close} done={done} />
      )}
      {modal?.type === 'delete' && (
        <Modal title="Удалить запись?" close={close}>
          <p>{modal.name}</p>
          {actionError && <p role="alert">{actionError}</p>}
          <button
            disabled={saving}
            className="primary remove"
            onClick={() =>
              action(async () => {
                await api(modal.path, 'DELETE');
                done();
              })
            }
          >
            Удалить
          </button>
        </Modal>
      )}
      {modal?.type === 'start' && quiz && (
        <Modal title={quiz.title} close={close}>
          <p>
            {quiz.activeId ? (
              'Вы уже начали этот тест. Ответы сохранены, таймер продолжает идти.'
            ) : (
              <>
                Время на тест — {quiz.minutes} мин. Ответы сохраняются автоматически. После старта
                таймер нельзя остановить.
              </>
            )}
          </p>
          {actionError && <p role="alert">{actionError}</p>}
          <button
            disabled={saving}
            className="primary"
            onClick={() =>
              action(async () => {
                if (quiz.activeId) return play(quiz.activeId);
                const { id } = await api<{ id: number }>('attempts/start/' + quiz.id, 'POST');
                play(id);
              })
            }
          >
            {quiz.activeId ? 'Продолжить' : 'Начать тест'}
          </button>
        </Modal>
      )}
      {modal?.type === 'preview' && quiz && (
        <Modal title={quiz.title} close={close}>
          {quiz.questionIds?.map((id, i) => {
            const q = questions.find((x) => x.id === id);
            return (
              q && (
                <div key={id} className="preview">
                  <h3>
                    {i + 1}. {q.text}
                  </h3>
                  {q.image && (
                    <img className="attachment" src={q.image} alt="Иллюстрация к вопросу" />
                  )}
                  {q.kind === 'text' && (
                    <p>
                      Свой ответ · ручная проверка. За верный ответ — 1 балл, за ошибку или пропуск
                      — 0.
                    </p>
                  )}
                  {q.kind !== 'text' &&
                    q.options.map((s, n) => (
                      <p key={n}>
                        {correctLabels(q).includes(s) ? '✓ ' : ''}
                        {s}
                      </p>
                    ))}
                </div>
              )
            );
          })}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
