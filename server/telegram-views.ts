import { button, Keys } from './telegram-api';

export interface Screen {
  text: string;
  keys: Keys;
  command?: string;
  photo?: string;
  until?: Date;
}
export const home = [button('🏠 Меню', 'menu')];
export function pages<T>(items: T[], page: number, size: number, key: string) {
  const last = Math.max(0, Math.ceil(items.length / size) - 1);
  const index = Math.min(last, Math.max(0, page || 0));
  const nav = [];
  if (index > 0) nav.push(button('⬅️ Назад', key + ':' + (index - 1)));
  if (index < last) nav.push(button('➡️ Далее', key + ':' + (index + 1)));
  return {
    items: items.slice(index * size, index * size + size),
    nav: nav.length ? [nav] : [],
    index,
  };
}
export const short = (s: string, length = 48) =>
  s.length > length ? s.slice(0, length - 1) + '…' : s;
export function toggle(values: number[], id: number) {
  return values.includes(id) ? values.filter((v) => v !== id) : [...values, id];
}

export function scoreLabel(a: {
  score: number | null;
  gradedTotal: number;
  pendingReview: boolean;
}) {
  if (a.pendingReview) return 'На проверке у преподавателя';
  if (a.score === null) return 'В процессе';
  if (a.gradedTotal === 0) return 'Без оценки';
  return (
    a.score + ' / ' + a.gradedTotal + ' · ' + Math.round((100 * a.score) / a.gradedTotal) + '%'
  );
}
