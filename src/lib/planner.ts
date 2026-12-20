// Personalised daily study planner — pure functions (unit-tested in planner.test.ts).
import type { AnswerRow, DailyPlan, PlanTask, Profile, SkillRating } from './types';
import { ratingOf, SKILL_LABEL, TYPE_LABEL, weakestSkills } from './adaptive';

export const DEFAULT_SPLIT: Record<string, number> = {
  vocab_review: 10, vocab_new: 10, sc: 10, rs: 10, rc: 15, mistakes: 5,
};

export interface PlanInput {
  profile: Pick<Profile, 'daily_minutes' | 'target_score' | 'exam_date' | 'plan_prefs' | 'level_estimate'>;
  ratings: SkillRating[];
  dueWords: number;
  openMistakes: number;
  learnedWords: number;
  daysSinceLastMock: number | null;
  day: string;              // YYYY-MM-DD
  weekday: number;          // 0 = Sunday
}

/** Items per minute used to turn minutes into concrete, countable targets. */
const RATE: Record<string, number> = { vocab_review: 3, vocab_new: 1, sc: 1, rs: 0.6, rc: 1 / 15, mistakes: 1.5 };

export function generatePlan(inp: PlanInput): DailyPlan {
  const total = inp.profile.daily_minutes;
  // 1. weights start from the default split (or the student's own adjusted split)
  const w: Record<string, number> = { ...DEFAULT_SPLIT };
  for (const k of Object.keys(DEFAULT_SPLIT)) {
    const v = inp.profile.plan_prefs?.[k];
    if (typeof v === 'number' && v >= 0) w[k] = v;
  }

  // 2. adapt: the weaker a question type is relative to the target, the more time it gets
  const targetRating = 700 + ((inp.profile.target_score - 50) * 650) / 100; // inverse of ratingToScore
  for (const t of ['sc', 'rs', 'rc']) {
    const r = ratingOf(inp.ratings, t, 1000);
    const gap = Math.max(0, targetRating - r) / 300; // 0 … ~1
    w[t] = w[t] * (1 + 0.6 * Math.min(1, gap));
  }
  // vocabulary review load follows what is actually due; no due words → no review block
  if (inp.dueWords === 0) w.vocab_review = 0;
  else if (inp.dueWords > 40) w.vocab_review *= 1.4;
  if (inp.openMistakes === 0) w.mistakes = 0;
  else if (inp.openMistakes > 20) w.mistakes *= 1.6;

  // 3. weekly full mock exam when it is due and there is time for it (~40 min)
  const mockDue = (inp.daysSinceLastMock === null && inp.learnedWords >= 30) || (inp.daysSinceLastMock !== null && inp.daysSinceLastMock >= 7);
  const tasks: PlanTask[] = [];
  let remaining = total;
  if (mockDue && total >= 45) {
    tasks.push({
      id: 'mock', kind: 'mock', title: 'מבחן סימולציה מלא', minutes: 40, target: 1, unit: 'מבחן', route: '/exams',
      reason: inp.daysSinceLastMock === null
        ? 'מבחן ראשון בתנאי אמת ייתן תמונת מצב מדויקת ויכייל את התוכנית שלכם.'
        : `עברו ${inp.daysSinceLastMock} ימים מהמבחן האחרון. מבחן שבועי מודד התקדמות אמיתית על שאלות שלא ראיתם.`,
    });
    remaining -= 40;
    w.rc = 0; w.rs *= 0.5; w.sc *= 0.5;
  }

  const sum = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  const order = ['vocab_review', 'vocab_new', 'sc', 'rs', 'rc', 'mistakes'] as const;
  const minutes: Record<string, number> = {};
  for (const k of order) minutes[k] = Math.round((w[k] / sum) * remaining);
  // reading needs a whole passage; give it 15 min or fold it into SC/RS
  if (minutes.rc > 0 && minutes.rc < 12) { minutes.sc += Math.ceil(minutes.rc / 2); minutes.rs += Math.floor(minutes.rc / 2); minutes.rc = 0; }
  else if (minutes.rc >= 12) {
    // round to whole passages (≈15 min each); move the remainder to SC
    const passages = Math.max(1, Math.round(minutes.rc / 15));
    minutes.sc += minutes.rc - passages * 15;
    minutes.rc = passages * 15;
    if (minutes.sc < 0) { minutes.rs += minutes.sc; minutes.sc = 0; }
  }

  const weak = weakestSkills(inp.ratings, undefined, 3);
  const weakestType = ['sc', 'rs', 'rc'].sort((a, b) => ratingOf(inp.ratings, a) - ratingOf(inp.ratings, b))[0];
  const reasons: Record<string, string> = {
    vocab_review: `${inp.dueWords} מילים מחכות לחזרה היום. חזרה בזמן הנכון היא מה שמעביר מילה לזיכרון לטווח ארוך.`,
    vocab_new: 'אוצר מילים אקדמי הוא הבסיס לכל סוגי השאלות במבחן – במיוחד ברמות הגבוהות.',
    sc: weak.some((s) => ['connectors', 'vocabulary', 'prepositions', 'verb-forms', 'collocations', 'academic-expressions', 'logic', 'complex-structures'].includes(s))
      ? `השלמת משפטים היא כמחצית מהשאלות במבחן. היום נתמקד גם ב${SKILL_LABEL[weak[0]] ?? 'נקודות החולשה'}.`
      : 'השלמת משפטים היא כמחצית מהשאלות במבחן – תרגול יומי שומר על קצב ודיוק.',
    rs: 'ניסוח מחדש בודק הבנה מדויקת של מבנה המשפט – מיומנות שמשתפרת עם תרגול שיטתי.',
    rc: 'קטע קריאה עם טיימר בונה קצב קריאה אקדמי והבנה של רעיון מרכזי והסקה.',
    mistakes: `${inp.openMistakes} שאלות שטעיתם בהן עדיין לא נשלטו. חזרה ממוקדת סוגרת פערים.`,
  };
  const titles: Record<string, string> = {
    vocab_review: 'חזרה על אוצר מילים', vocab_new: 'מילים חדשות', sc: 'השלמת משפטים', rs: 'ניסוח מחדש', rc: 'הבנת הנקרא', mistakes: 'חזרה על טעויות',
  };
  const units: Record<string, string> = { vocab_review: 'מילים', vocab_new: 'מילים', sc: 'שאלות', rs: 'שאלות', rc: 'קטעים', mistakes: 'שאלות' };
  const routes: Record<string, string> = {
    vocab_review: '/vocab/session?mode=review', vocab_new: '/vocab/session?mode=new', sc: '/practice/sc', rs: '/practice/rs', rc: '/reading', mistakes: '/mistakes/practice',
  };
  for (const k of order) {
    const m = minutes[k];
    if (m < 3) continue;
    let target = Math.max(1, Math.round(m * RATE[k]));
    if (k === 'vocab_review') target = Math.min(target, inp.dueWords);
    if (k === 'mistakes') target = Math.min(target, inp.openMistakes);
    if (target <= 0) continue;
    tasks.push({ id: k, kind: k, title: titles[k], minutes: m, target, unit: units[k], reason: reasons[k], route: routes[k] });
  }

  const message = weak.length
    ? `המיקוד להיום: ${weak.map((s) => SKILL_LABEL[s] ?? s).join(', ')}. סוג השאלה החלש ביותר כרגע: ${TYPE_LABEL[weakestType]}.`
    : 'עדיין אוספים נתונים על החוזקות והחולשות שלכם. כל תשובה משפרת את דיוק התוכנית.';
  return { day: inp.day, tasks, focus: { weakest: weak, message } };
}

/** Progress for a plan task, computed from today's actual saved answers. */
export function taskProgress(task: PlanTask, todays: Pick<AnswerRow, 'activity' | 'mode' | 'exam_attempt_id'>[], completedMocksToday: number): number {
  if (task.kind === 'mock') return Math.min(1, completedMocksToday);
  const n = todays.filter((a) => a.activity === task.kind).length;
  return Math.min(1, n / Math.max(1, task.target));
}

export function weeklyGoals(dailyMinutes: number, studyDays: number[]) {
  const days = studyDays.length || 7;
  return {
    days,
    minutes: dailyMinutes * days,
    questions: Math.round(dailyMinutes * 0.6 * days),
    newWords: Math.round((dailyMinutes / 6) * days),
    mocks: 1,
  };
}
