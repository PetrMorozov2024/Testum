import { BadRequestException } from '@nestjs/common';
import type { Attempt, Choice, Snapshot } from './models';

// И сайт, и Telegram проверяют ответ относительно неизменяемого снимка.
export function validateChoice(question: Snapshot, value: Choice): Choice | null {
  const validIndex = (n: unknown) =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < question.options.length;
  if (question.kind === 'text') {
    if (typeof value !== 'string' || value.length > 240 || value.includes('\0'))
      throw new BadRequestException('Введите ответ до 240 символов');
    return value.trim() ? value : null;
  }
  if (question.kind === 'multiple') {
    if (
      !Array.isArray(value) ||
      value.length > question.options.length ||
      !value.every(validIndex) ||
      new Set(value).size !== value.length
    )
      throw new BadRequestException('Проверьте выбранные варианты');
    return value.length ? [...value].sort((a, b) => a - b) : null;
  }
  if (!validIndex(value)) throw new BadRequestException('Проверьте выбранный ответ');
  return value;
}

type Key = Pick<Snapshot, 'id' | 'kind' | 'correct' | 'correctChoices'>;
type ReviewState = Pick<Attempt, 'manualReview' | 'marks' | 'finishedAt'>;

export function isCorrect(
  question: Key,
  choice: Choice | null | undefined,
  state: ReviewState,
): boolean | null {
  if (question.kind === 'text') {
    if (!state.manualReview || !state.marks) return null;
    return choice != null && state.marks[question.id] === true;
  }
  if (question.kind === 'multiple') {
    const key = question.correctChoices ?? [];
    return (
      Array.isArray(choice) && choice.length === key.length && key.every((i) => choice.includes(i))
    );
  }
  return typeof choice === 'number' && choice === question.correct;
}

export function summarize(
  items: (Key & { choice: Choice | null | undefined })[],
  state: ReviewState,
) {
  let gradedTotal = 0,
    score = 0,
    unanswered = 0,
    pendingReview = false;
  for (const item of items) {
    // Старые попытки сохраняют прежний знаменатель и правила подсчёта.
    if (item.kind === 'text' && !state.manualReview) continue;
    const correct = isCorrect(item, item.choice, state);
    if (correct === null && state.finishedAt) pendingReview = true;
    gradedTotal++;
    if (correct) score++;
    if (item.choice == null) unanswered++;
  }
  return {
    gradedTotal,
    score: state.finishedAt && !pendingReview ? score : null,
    unanswered,
    pendingReview,
  };
}
