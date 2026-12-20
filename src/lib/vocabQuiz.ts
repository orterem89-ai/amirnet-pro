import type { VocabWord } from './types';
import { shuffle } from './adaptive';

export type ExerciseKind = 'en_he' | 'he_en' | 'fill' | 'context';
export interface VocabExercise {
  kind: ExerciseKind;
  word: VocabWord;
  prompt: string;          // what is shown
  promptLang: 'en' | 'he';
  options: string[];
  optionsLang: 'en' | 'he';
  correct: number;
  instruction: string;
}

export const EXERCISE_LABEL: Record<ExerciseKind, string> = {
  en_he: 'אנגלית ← עברית', he_en: 'עברית ← אנגלית', fill: 'השלמת המשפט', context: 'זיהוי משמעות בהקשר',
};

function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** Find the word (or an inflected form of it) inside the example sentence. */
export function locateWord(example: string, word: string): { start: number; end: number } | null {
  const w = word.toLowerCase();
  const stem = w.length > 4 ? w.replace(/(e|y)$/, '') : w;
  const re = new RegExp(`\\b${escapeRe(stem).replace(/ /g, '\\s+')}[a-z]*\\b`, 'i');
  const m = re.exec(example);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

function distractors(word: VocabWord, all: VocabWord[], n: number, rand: () => number, key: (v: VocabWord) => string): VocabWord[] {
  const samePos = all.filter((v) => v.id !== word.id && v.pos === word.pos && key(v) !== key(word));
  const near = samePos.filter((v) => Math.abs(v.level - word.level) <= 1);
  const pool = near.length >= n ? near : samePos.length >= n ? samePos : all.filter((v) => v.id !== word.id && key(v) !== key(word));
  const picked: VocabWord[] = [];
  const seen = new Set([key(word)]);
  for (const v of shuffle(pool, rand)) {
    if (seen.has(key(v))) continue;
    seen.add(key(v)); picked.push(v);
    if (picked.length === n) break;
  }
  return picked;
}

export function makeExercise(word: VocabWord, all: VocabWord[], kind: ExerciseKind, rand = Math.random): VocabExercise {
  const loc = locateWord(word.example, word.word);
  if ((kind === 'fill' || kind === 'context') && !loc) kind = 'en_he';
  if (kind === 'en_he' || kind === 'context') {
    const ds = distractors(word, all, 3, rand, (v) => v.he);
    const opts = shuffle([word, ...ds], rand);
    return {
      kind, word, promptLang: 'en', optionsLang: 'he', options: opts.map((v) => v.he), correct: opts.indexOf(word),
      prompt: kind === 'context' ? word.example : word.word,
      instruction: kind === 'context' ? `מה פירוש המילה המודגשת במשפט?` : 'מה הפירוש של המילה?',
    };
  }
  const ds = distractors(word, all, 3, rand, (v) => v.word.toLowerCase());
  const opts = shuffle([word, ...ds], rand);
  if (kind === 'he_en') {
    return { kind, word, promptLang: 'he', optionsLang: 'en', options: opts.map((v) => v.word), correct: opts.indexOf(word), prompt: word.he, instruction: 'בחרו את המילה באנגלית:' };
  }
  // fill: blank out the word in its example sentence; the options are base forms
  const prompt = word.example.slice(0, loc!.start) + '___' + word.example.slice(loc!.end);
  return { kind, word, promptLang: 'en', optionsLang: 'en', options: opts.map((v) => v.word), correct: opts.indexOf(word), prompt, instruction: 'איזו מילה מתאימה לחסר? (ייתכן שבמשפט היא מופיעה בצורה מוטה)' };
}

export function pickKind(i: number, rand = Math.random): ExerciseKind {
  const kinds: ExerciseKind[] = ['en_he', 'he_en', 'fill', 'context'];
  return kinds[(i + Math.floor(rand() * 4)) % 4];
}
