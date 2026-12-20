// Adaptive learning engine — pure functions (unit-tested in adaptive.test.ts).
import type { AnswerRow, Mistake, Question, QType, SkillRating } from './types';

export const DIFF_RATING: Record<number, number> = { 1: 850, 2: 1000, 3: 1150, 4: 1300 };
export const DIFF_LABEL: Record<number, string> = { 1: 'בינוני', 2: 'בינוני-מתקדם', 3: 'מתקדם', 4: 'מומחה' };
export const TYPE_LABEL: Record<string, string> = { sc: 'השלמת משפטים', rs: 'ניסוח מחדש', rc: 'הבנת הנקרא', vocab: 'אוצר מילים' };

export const SKILL_LABEL: Record<string, string> = {
  vocabulary: 'אוצר מילים בהקשר', connectors: 'מילות קישור', prepositions: 'מילות יחס', 'verb-forms': 'צורות פועל וזמנים',
  'academic-expressions': 'ביטויים אקדמיים', 'complex-structures': 'מבנים תחביריים מורכבים', logic: 'קשרים לוגיים',
  collocations: 'צירופים קבועים', synonyms: 'מילים נרדפות', paraphrase: 'פרפרזה', 'cause-effect': 'סיבה ותוצאה',
  conditionals: 'משפטי תנאי', 'passive-active': 'סביל ופעיל', negation: 'שלילה', comparison: 'השוואה', contrast: 'ניגוד',
  'time-sequence': 'רצף זמנים', 'main-idea': 'רעיון מרכזי', detail: 'פרט ספציפי', inference: 'הסקת מסקנות',
  'vocab-in-context': 'מילה בהקשר', purpose: 'מטרת הכותב', reference: 'הפניה (למה מתייחסת מילה)', tone: 'עמדת הכותב',
};

/** Broad weakness categories used by mistake analysis. */
export const SKILL_CATEGORY: Record<string, 'vocabulary' | 'grammar' | 'logic' | 'reading'> = {
  vocabulary: 'vocabulary', collocations: 'vocabulary', 'academic-expressions': 'vocabulary', synonyms: 'vocabulary', 'vocab-in-context': 'vocabulary',
  connectors: 'logic', logic: 'logic', 'cause-effect': 'logic', contrast: 'logic', 'time-sequence': 'logic', comparison: 'logic',
  prepositions: 'grammar', 'verb-forms': 'grammar', 'complex-structures': 'grammar', conditionals: 'grammar', 'passive-active': 'grammar', negation: 'grammar', paraphrase: 'grammar',
  'main-idea': 'reading', detail: 'reading', inference: 'reading', purpose: 'reading', reference: 'reading', tone: 'reading',
};
export const CATEGORY_LABEL = { vocabulary: 'אוצר מילים', grammar: 'דקדוק ומבנה משפט', logic: 'קשרים לוגיים', reading: 'הבנה והסקה' };

export const SKILL_HINT: Record<string, string> = {
  connectors: 'זהו את היחס בין שני חלקי המשפט: ניגוד, סיבה, תוצאה או תוספת? רק אז בחרו מילת קישור.',
  logic: 'קראו את כל המשפט ושאלו: האם החלק השני מחזק את הראשון או סותר אותו?',
  vocabulary: 'נסו לנחש בעצמכם מילה מתאימה לפני שאתם מסתכלים בתשובות, ואז חפשו את הקרובה ביותר.',
  collocations: 'חלק מהמילים "הולכות יחד" באנגלית. חשבו איזו מילה נשמעת טבעית בצירוף.',
  prepositions: 'בדקו איזו מילת יחס מתחברת באופן קבוע לפועל או לשם העצם שלפני החסר.',
  'verb-forms': 'חפשו סמני זמן (since, by the time, yesterday) והתאמה בין הנושא לפועל.',
  'academic-expressions': 'ביטויים אקדמיים הם צירופים קבועים – זהו את הביטוי השלם.',
  'complex-structures': 'פרקו את המשפט: מצאו את הנושא ואת הפועל הראשי, ובדקו מה חסר מבחינה תחבירית.',
  synonyms: 'חפשו תשובה ששומרת על המשמעות, גם אם המילים שונות. היזהרו ממילים שנראות דומות אך משנות את המשמעות.',
  paraphrase: 'סמנו את הרעיון המרכזי במשפט המקורי ובדקו שכל חלקיו מופיעים בתשובה – בלי תוספות.',
  'cause-effect': 'מי הסיבה ומי התוצאה? תשובה שהופכת את הכיוון – שגויה.',
  conditionals: 'משפטי תנאי: בדקו אם התנאי אמיתי, היפותטי או שלילי (unless = if not).',
  'passive-active': 'בדקו מי מבצע את הפעולה ועל מי היא מתבצעת – הכיוון חייב להישמר.',
  negation: 'ספרו את השלילות. שתי שלילות יכולות לבטל זו את זו.',
  comparison: 'מה בדיוק מושווה למה, ובאיזה כיוון (יותר/פחות)?',
  contrast: 'מילים כמו although, despite, whereas מסמנות ניגוד – ודאו שהניגוד נשמר.',
  'time-sequence': 'מה קרה קודם ומה אחר כך? before/after/until משנים את הסדר.',
  'main-idea': 'הרעיון המרכזי מכסה את כל הקטע, לא רק פסקה אחת.',
  detail: 'חזרו לקטע ומצאו את המשפט המדויק שעונה על השאלה.',
  inference: 'התשובה לא כתובה במפורש – אבל חייבת לנבוע ישירות ממה שכתוב.',
  'vocab-in-context': 'החליפו את המילה בכל אחת מהתשובות וקראו את המשפט מחדש.',
  purpose: 'שאלו: למה הכותב הביא את המידע הזה? להסביר, להוכיח, לבקר או להשוות?',
  reference: 'חפשו את שם העצם הקרוב שמתאים במספר (יחיד/רבים) ובמשמעות.',
  tone: 'חפשו מילים שמביעות עמדה: unfortunately, remarkably, questionable.',
};

export function ratingToDifficulty(r: number): 1 | 2 | 3 | 4 {
  if (r < 925) return 1;
  if (r < 1075) return 2;
  if (r < 1225) return 3;
  return 4;
}

/** Internal approximation only — maps an Elo-style ability rating to the 50–150 scale. NOT an official AMIRNET score. */
export function ratingToScore(r: number): number {
  return Math.max(50, Math.min(150, Math.round(50 + ((r - 700) * 100) / 650)));
}

export function ratingOf(ratings: SkillRating[], skill: string, fallback = 1000): number {
  return ratings.find((r) => r.skill === skill)?.rating ?? fallback;
}

/** Overall internal estimate weighted like the scored sections (12 SC, 6 RS, 5 RC). */
export function overallEstimate(ratings: SkillRating[]): number | null {
  const has = ['sc', 'rs', 'rc'].filter((t) => (ratings.find((r) => r.skill === t)?.n ?? 0) > 0);
  if (!has.length) return null;
  const w: Record<string, number> = { sc: 12, rs: 6, rc: 5 };
  let sum = 0, tw = 0;
  for (const t of has) { sum += ratingOf(ratings, t) * w[t]; tw += w[t]; }
  return ratingToScore(sum / tw);
}

export interface History {
  /** per question: number of attempts and whether the last attempt was correct */
  seen: Map<string, { n: number; lastCorrect: boolean; lastAt: number }>;
}

export function buildHistory(answers: Pick<AnswerRow, 'question_id' | 'is_correct' | 'created_at'>[]): History {
  const seen = new Map<string, { n: number; lastCorrect: boolean; lastAt: number }>();
  const sorted = [...answers].filter((a) => a.question_id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const a of sorted) {
    const prev = seen.get(a.question_id!) ?? { n: 0, lastCorrect: false, lastAt: 0 };
    seen.set(a.question_id!, { n: prev.n + 1, lastCorrect: a.is_correct, lastAt: new Date(a.created_at).getTime() });
  }
  return { seen };
}

export interface SessionState {
  target: number;          // current target difficulty (1–4)
  streak: number;          // +n consecutive correct, -n consecutive wrong
  asked: Set<string>;
  fixed: boolean;          // student chose a fixed difficulty
}

export function initSession(rating: number, fixedDifficulty?: number): SessionState {
  return { target: fixedDifficulty ?? ratingToDifficulty(rating), streak: 0, asked: new Set(), fixed: !!fixedDifficulty };
}

/** Dynamic difficulty: two in a row correct → harder; two in a row wrong → easier. */
export function updateSession(s: SessionState, correct: boolean): SessionState {
  const streak = correct ? Math.max(1, s.streak + 1) : Math.min(-1, s.streak - 1);
  let target = s.target;
  if (!s.fixed) {
    if (streak >= 2 && target < 4) return { ...s, target: target + 1, streak: 0 };
    if (streak <= -2 && target > 1) { target -= 1; return { ...s, target, streak: 0 }; }
  }
  return { ...s, streak };
}

export interface PickContext {
  pool: Question[];              // candidate questions of the requested type (practice pool)
  history: History;
  mistakes: Mistake[];
  ratings: SkillRating[];
  now?: number;
  rand?: () => number;
  focusSkill?: string;
}

/**
 * Pick the next question.
 * Priority mix: ~20% an unmastered past mistake that is due (≥ 1 day since last attempt),
 * ~25% the student's weakest sub-skill, otherwise a never-seen question near the target difficulty.
 * Already-mastered questions are avoided so the student doesn't just memorise answers.
 */
export function pickNext(s: SessionState, ctx: PickContext): Question | null {
  const rand = ctx.rand ?? Math.random;
  const now = ctx.now ?? Date.now();
  const avail = ctx.pool.filter((q) => !s.asked.has(q.id));
  if (!avail.length) return null;
  const type = avail[0].type;

  const roll = rand();
  if (!ctx.focusSkill && roll < 0.2) {
    const due = ctx.mistakes
      .filter((m) => !m.mastered_at && m.qtype === type && now - new Date(m.last_attempt_at).getTime() > 20 * 3600 * 1000)
      .map((m) => avail.find((q) => q.id === m.question_id))
      .filter((q): q is Question => !!q);
    if (due.length) return due[Math.floor(rand() * due.length)];
  }

  let skill = ctx.focusSkill;
  if (!skill && roll < 0.45) skill = weakestSkills(ctx.ratings, type, 1)[0];

  const unseen = avail.filter((q) => !ctx.history.seen.has(q.id));
  const notMastered = avail.filter((q) => { const h = ctx.history.seen.get(q.id); return !h || !h.lastCorrect; });
  const base = unseen.length ? unseen : notMastered.length ? notMastered : avail;

  const bySkill = skill ? base.filter((q) => q.skill === skill) : base;
  const candidates = bySkill.length ? bySkill : base;
  // prefer target difficulty, then ±1, then anything
  for (const delta of [0, 1, -1, 2, -2, 3, -3]) {
    const d = s.target + delta;
    const list = candidates.filter((q) => q.difficulty === d);
    if (list.length) return list[Math.floor(rand() * list.length)];
  }
  return candidates[Math.floor(rand() * candidates.length)];
}

/** Sub-skills sorted by weakness (lowest rating first), only those with evidence (n ≥ 3). */
export function weakestSkills(ratings: SkillRating[], type?: QType | string, k = 3): string[] {
  return ratings
    .filter((r) => r.skill.includes(':') && r.n >= 3 && (!type || r.skill.startsWith(type + ':')))
    .sort((a, b) => a.rating - b.rating)
    .slice(0, k)
    .map((r) => r.skill.split(':')[1]);
}

export function strongestSkills(ratings: SkillRating[], k = 3): string[] {
  return ratings
    .filter((r) => r.skill.includes(':') && r.n >= 3)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, k)
    .map((r) => r.skill.split(':')[1]);
}

export function shuffle<T>(a: T[], rand = Math.random): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

/** Hebrew labels for content topics (vocabulary and reading passages). */
export const TOPIC_HE: Record<string, string> = {
  academic: 'אקדמי', culture: 'תרבות', economics: 'כלכלה', education: 'חינוך', engineering: 'הנדסה', environment: 'סביבה', general: 'כללי',
  health: 'בריאות', history: 'היסטוריה', law: 'משפט', linguistics: 'בלשנות', medicine: 'רפואה', nature: 'טבע', psychology: 'פסיכולוגיה',
  science: 'מדע', society: 'חברה', technology: 'טכנולוגיה',
};
export const topicHe = (t: string) => TOPIC_HE[t] ?? t;
