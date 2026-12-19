import { useEffect, useRef, useState } from 'react';
import {
  api,
  message,
  type Group,
  type Quiz,
  type Student,
  type Question,
  type Result,
  type Delivery,
  type TelegramStatus,
} from './api';
import type { Page } from './navigation';

type Catalog = {
  quizzes: Quiz[];
  questions: Question[];
  results: Result[];
  groups: Group[];
  students: Student[];
  deliveries: Delivery[];
  telegram?: TelegramStatus;
};
const empty: Catalog = {
  quizzes: [],
  questions: [],
  results: [],
  groups: [],
  students: [],
  deliveries: [],
};

async function load(page: Page, teacher: boolean, signal: AbortSignal): Promise<Catalog> {
  const get = <T>(path: string) => api<T>(path, 'GET', undefined, signal);
  const roster = teacher && ['groups', 'quizzes', 'students', 'attempts'].includes(page);
  const [quizzes, questions, results, groups, students, deliveries, telegram] = await Promise.all([
    page === 'quizzes' || page === 'attempts' ? get<Quiz[]>('quizzes') : [],
    teacher && (page === 'quizzes' || page === 'questions') ? get<Question[]>('questions') : [],
    page === 'attempts' || (teacher && page === 'students') ? get<Result[]>('attempts') : [],
    roster ? get<Group[]>('groups') : [],
    roster ? get<Student[]>('students') : [],
    teacher && page === 'notifications' ? get<Delivery[]>('notifications') : [],
    teacher && page === 'notifications' ? get<TelegramStatus>('telegram') : undefined,
  ]);
  return { quizzes, questions, results, groups, students, deliveries, telegram };
}

export function useCatalog(page: Page, teacher: boolean, playing: boolean, editing: boolean) {
  const [data, setData] = useState<Catalog>(empty);
  const [busy, wait] = useState(true);
  const [error, fail] = useState('');
  const [revision, update] = useState(0);
  const paused = useRef(editing);
  useEffect(() => {
    paused.current = editing;
  }, [editing]);

  useEffect(() => {
    if (playing) return;
    const controller = new AbortController();
    let loading = false;
    async function sync(initial = false) {
      if (loading || (!initial && (document.hidden || paused.current))) return;
      loading = true;
      try {
        const result = await load(page, teacher, controller.signal);
        if (!controller.signal.aborted && (initial || !paused.current)) {
          setData(result);
          fail('');
        }
      } catch (e) {
        if (!controller.signal.aborted) fail(message(e));
      } finally {
        loading = false;
        if (!controller.signal.aborted) wait(false);
      }
    }
    const resume = () => void sync();
    wait(true);
    fail('');
    void sync(true);
    const interval = setInterval(resume, 5000);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [page, teacher, playing, revision]);

  const refresh = () => update((n) => n + 1);
  function addQuestion(q: Question) {
    setData((prev) => ({
      ...prev,
      questions: [q, ...prev.questions.filter((item) => item.id !== q.id)],
    }));
  }
  return { ...data, error, busy, refresh, addQuestion };
}
