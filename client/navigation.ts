import { useEffect, useState } from 'react';
import type { Editor } from './Editors';

export type Page = 'quizzes' | 'questions' | 'attempts' | 'groups' | 'students' | 'notifications';
export type View = {
  page: Page;
  filter: number;
  query: string;
  number: number;
  studentId?: number;
  resultGroupId?: number;
  resultStudentId?: number;
  pendingOnly?: boolean;
  historyNumber?: number;
  historyQuizId?: number;
  playing?: number;
  modal?: Editor;
};

export const home: View = { page: 'quizzes', filter: 0, query: '', number: 1 };

// В истории храним только параметры страницы и идентификаторы, без файлов и ответов.
export function useNavigation(userId: number, teacher: boolean) {
  function current(): View {
    const state = window.history.state;
    if (new URLSearchParams(location.search).has('quiz')) return home;
    return state?.userId === userId ? state.view : home;
  }
  const [view, setView] = useState(current);

  useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get('quiz'));
    if (Number.isSafeInteger(id) && id > 0) {
      window.history.replaceState({ userId, view: home }, '', location.pathname);
      visit({ ...home, modal: { type: teacher ? 'preview' : 'start', id } });
    }
    function restore() {
      setView(current());
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [userId, teacher]);

  function visit(next: View, replace = false) {
    const method = replace ? 'replaceState' : 'pushState';
    const hash = next.playing
      ? 'attempts/' + next.playing
      : next.studentId
        ? 'students/' + next.studentId
        : next.page;
    window.history[method]({ userId, view: next }, '', '#' + hash);
    setView(next);
  }
  function edit(modal: Editor) {
    visit({ ...view, modal });
  }
  function close() {
    if (window.history.state?.view?.modal) window.history.back();
  }
  function play(playing: number) {
    visit({ ...home, playing }, view.modal?.type === 'start');
  }
  return { view, visit, edit, close, play };
}
