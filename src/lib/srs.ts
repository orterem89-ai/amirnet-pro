// Spaced repetition (SM-2 variant) — pure functions, unit-tested in srs.test.ts.
import type { UserVocab } from './types';

export type Grade = 0 | 1 | 2 | 3 | 4 | 5; // 0-2 = failed recall, 3 = hard, 4 = good, 5 = easy

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

export function newCard(wordId: string, now = new Date()): UserVocab {
  return {
    word_id: wordId, status: 'learning', ease: 2.5, interval_days: 0, reps: 0, lapses: 0,
    due_at: now.toISOString(), last_reviewed_at: null, correct_count: 0, wrong_count: 0,
    in_my_list: false, manual_status: false,
  };
}

/** Map a quiz result + response time to an SM-2 grade. */
export function gradeFromQuiz(correct: boolean, responseMs: number): Grade {
  if (!correct) return 1;
  if (responseMs < 4000) return 5;
  if (responseMs < 10000) return 4;
  return 3;
}

export function review(card: UserVocab, grade: Grade, now = new Date()): UserVocab {
  const c = { ...card };
  const correct = grade >= 3;
  c.last_reviewed_at = now.toISOString();
  if (correct) {
    c.correct_count += 1;
    c.reps += 1;
    if (c.reps === 1) c.interval_days = 1;
    else if (c.reps === 2) c.interval_days = grade === 5 ? 4 : 3;
    else c.interval_days = Math.round(c.interval_days * c.ease * (grade === 3 ? 0.8 : grade === 5 ? 1.15 : 1) * 10) / 10;
    c.interval_days = Math.min(c.interval_days, 180);
    c.ease = Math.max(1.3, c.ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
    c.due_at = new Date(now.getTime() + c.interval_days * DAY).toISOString();
  } else {
    c.wrong_count += 1;
    c.lapses += c.reps > 0 || c.wrong_count > 1 ? 1 : 0;
    c.reps = 0;
    c.interval_days = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.due_at = new Date(now.getTime() + 10 * MIN).toISOString(); // relearn in the same session/day
  }
  if (!c.manual_status) c.status = statusFor(c);
  // words the student repeatedly gets wrong are added to the personal review list automatically
  if (c.wrong_count >= 3 || c.lapses >= 2) c.in_my_list = true;
  return c;
}

export function statusFor(c: UserVocab): UserVocab['status'] {
  if (c.lapses >= 2 || (c.wrong_count >= 3 && c.wrong_count > c.correct_count)) return 'difficult';
  if (c.interval_days >= 21 && c.reps >= 3) return 'known';
  return 'learning';
}

/** Student manually marks a word. Known → long interval so it stops taking review time (but is still re-checked). */
export function markStatus(card: UserVocab, status: UserVocab['status'], now = new Date()): UserVocab {
  const c = { ...card, status, manual_status: true };
  if (status === 'known') {
    c.interval_days = Math.max(c.interval_days, 30);
    c.reps = Math.max(c.reps, 3);
    c.due_at = new Date(now.getTime() + c.interval_days * DAY).toISOString();
  } else if (status === 'difficult') {
    c.in_my_list = true;
    c.interval_days = 0;
    c.due_at = now.toISOString();
  } else {
    c.manual_status = false;
  }
  return c;
}

export function isDue(c: UserVocab, now = new Date()): boolean {
  return new Date(c.due_at).getTime() <= now.getTime();
}

/** Order due cards: difficult first, then most overdue. */
export function dueQueue(cards: UserVocab[], now = new Date(), limit = 50): UserVocab[] {
  return cards
    .filter((c) => isDue(c, now))
    .sort((a, b) => {
      const pa = a.status === 'difficult' ? 0 : 1;
      const pb = b.status === 'difficult' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
    })
    .slice(0, limit);
}
