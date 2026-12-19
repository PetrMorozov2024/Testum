export type User = { id: number; name: string; email: string; role: 'teacher' | 'student' };
export type Student = Pick<User, 'id' | 'name' | 'email'>;
export type Group = { id: number; name: string; studentIds: number[] };
export type Audience = { audience: 'all' | 'selected'; groupIds: number[]; studentIds: number[] };
export type Delivery = {
  id: number;
  quizId: number;
  title: string;
  studentId: number;
  student: string;
  groups: string[];
  status: 'pending' | 'sent' | 'failed' | 'cancelled' | 'unlinked';
  revoked: boolean;
  createdAt: string;
  sentAt: string | null;
};
export type TelegramStatus = {
  enabled: boolean;
  username: string;
  linked: boolean;
  account: string | null;
  pending: string | null;
  pendingId: string | null;
};
export type Quiz = {
  id: number;
  title: string;
  minutes: number;
  cover: number;
  coverImage: string | null;
  published: boolean;
  questionIds?: number[];
  count: number;
  attempts: number;
  activeId?: number;
} & Partial<Audience>;
export type QuestionKind = 'single' | 'multiple' | 'text';
export type Choice = number | number[] | string;
export type Question = {
  id: number;
  kind?: QuestionKind;
  text: string;
  options: string[];
  correct?: number;
  correctChoices?: number[];
  image: string | null;
};
export function correctLabels(q: Question): string[] {
  if (q.kind === 'text') return [];
  if (q.kind === 'multiple') return (q.correctChoices ?? []).map((i) => q.options[i]);
  return q.correct === undefined ? [] : [q.options[q.correct]];
}
export type ReviewedQuestion = Question & { choice: Choice | null; isCorrect: boolean | null };
export type Result = {
  id: number;
  title: string;
  quizId: number;
  student: string;
  studentId: number;
  gradedTotal: number;
  pendingReview: boolean;
  manualReview: boolean;
  score: number | null;
  unanswered?: number;
  total: number;
  startedAt: string;
  deadline: string;
  finishedAt: string | null;
};
export type Attempt = Omit<Result, 'student'> & {
  serverTime: string;
  questions: Omit<Question, 'correct' | 'correctChoices'>[];
  choices: Record<number, Choice>;
};
export type Review = Pick<
  Result,
  'id' | 'score' | 'total' | 'gradedTotal' | 'pendingReview' | 'manualReview'
> & { questions: ReviewedQuestion[] };
export function attemptDate(value: string) {
  return new Date(value).toLocaleString('ru', { dateStyle: 'short', timeStyle: 'short' });
}
export function percentage({ score, gradedTotal }: Pick<Result, 'score' | 'gradedTotal'>) {
  return score !== null && gradedTotal > 0
    ? Math.round((100 * score) / gradedTotal) + '%'
    : 'Без оценки';
}
let currentUser: number | undefined;
export function setApiUser(id?: number) {
  currentUser = id;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const expectedUser = currentUser;
  const res = await fetch('/api/' + path, {
    method,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'X-Testum-Client': 'web',
      ...(expectedUser && path !== 'auth/me' ? { 'X-Testum-User': String(expectedUser) } : {}),
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && expectedUser && expectedUser === currentUser && path !== 'auth/me') {
    window.dispatchEvent(new Event('session-changed'));
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      data.message || 'Не удалось выполнить запрос. Попробуйте ещё раз.',
    );
  }
  return res.json();
}
export function message(e: unknown) {
  return e instanceof Error && e.message !== 'Failed to fetch'
    ? e.message
    : 'Сервер недоступен. Проверьте подключение.';
}
export function plural(n: number, forms: string[]) {
  return (
    n +
    ' ' +
    forms[
      new Intl.PluralRules('ru').select(n) === 'one'
        ? 0
        : new Intl.PluralRules('ru').select(n) === 'few'
          ? 1
          : 2
    ]
  );
}
