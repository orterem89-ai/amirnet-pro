// Exam readiness — pure functions. Everything here is an INTERNAL learning estimate, never an official AMIRNET score.
import type { AnswerRow, ExamAttempt, ExamResults, MockExam, Question } from './types';

/** Difficulty weights used by our internal estimate (harder questions count more). */
export const DIFF_WEIGHT: Record<number, number> = { 1: 1, 2: 1.3, 3: 1.6, 4: 2 };

/** Internal approximation: 50 + 100 × difficulty-weighted accuracy. Not NITE's formula (which is not published). */
export function estimateFromWeighted(weightedAccuracy: number): number {
  return Math.round(50 + 100 * Math.max(0, Math.min(1, weightedAccuracy)));
}

export function scoreExam(exam: MockExam, questions: Map<string, Question>, answers: Record<string, number>): {
  correct: number; total: number; results: ExamResults; est: number;
} {
  const byType: ExamResults['byType'] = {};
  const bySkill: ExamResults['bySkill'] = {};
  const byDifficulty: ExamResults['byDifficulty'] = {};
  let correct = 0, total = 0, unanswered = 0, wSum = 0, wCorrect = 0;
  const bump = (m: Record<string, { correct: number; total: number }>, k: string, ok: boolean) => {
    m[k] ??= { correct: 0, total: 0 };
    m[k].total++;
    if (ok) m[k].correct++;
  };
  for (const sec of exam.sections) {
    for (const id of sec.question_ids) {
      const q = questions.get(id);
      if (!q) continue;
      total++;
      const sel = answers[id];
      if (sel === undefined || sel === null) unanswered++;
      const ok = sel === q.correct; // a blank answer counts as wrong (as on the real test)
      if (ok) correct++;
      const w = DIFF_WEIGHT[q.difficulty];
      wSum += w;
      if (ok) wCorrect += w;
      bump(byType, q.type, ok);
      bump(bySkill, `${q.type}:${q.skill}`, ok);
      bump(byDifficulty, String(q.difficulty), ok);
    }
  }
  const weightedAccuracy = wSum ? wCorrect / wSum : 0;
  const skillAcc = Object.entries(bySkill).map(([k, v]) => ({ k, acc: v.correct / v.total, n: v.total }));
  const strongest = skillAcc.filter((s) => s.acc >= 0.75).sort((a, b) => b.acc - a.acc || b.n - a.n).slice(0, 3).map((s) => s.k);
  const weakest = skillAcc.filter((s) => s.acc < 0.75).sort((a, b) => a.acc - b.acc || b.n - a.n).slice(0, 3).map((s) => s.k);
  const recommendations: string[] = [];
  const typeAcc = (t: string) => (byType[t] ? byType[t].correct / byType[t].total : 1);
  if (typeAcc('sc') < 0.75) recommendations.push('חזקו את השלמת המשפטים: 15 דקות ביום בתרגול מותאם, עם דגש על מילות קישור ואוצר מילים.');
  if (typeAcc('rs') < 0.75) recommendations.push('תרגלו ניסוח מחדש: השוו כל אפשרות למקור חלק-אחר-חלק, ושימו לב לשלילה ולכיוון סיבה–תוצאה.');
  if (typeAcc('rc') < 0.75) recommendations.push('הבנת הנקרא: תרגלו קטע אחד ביום עם טיימר, וחפשו את משפט ההוכחה לפני שאתם בוחרים תשובה.');
  if (unanswered > 0) recommendations.push(`השארתם ${unanswered} שאלות ללא תשובה. במבחן האמיתי תשובה ריקה נחשבת לשגויה – כדאי תמיד לנחש.`);
  if (!recommendations.length) recommendations.push('ביצוע מצוין! המשיכו למבחן הבא ושמרו על רצף – עקביות לאורך כמה מבחנים היא הסימן האמיתי למוכנות.');
  return {
    correct, total, est: estimateFromWeighted(weightedAccuracy),
    results: { byType, bySkill, byDifficulty, unanswered, weightedAccuracy, strongest, weakest, recommendations },
  };
}

export interface ReadinessInput {
  target: number;
  attempts: ExamAttempt[];           // completed exam attempts (any kind), newest first
  fullExamIds: Set<string>;
  answers: Pick<AnswerRow, 'is_correct' | 'first_seen' | 'mode' | 'qtype' | 'created_at'>[]; // recent answers (e.g. 30 days)
  now?: Date;
}

export interface Criterion { key: string; label: string; met: boolean; value: string; weight: number; score: number }

export interface Readiness {
  percent: number;              // 0–100
  ready: boolean;               // only true when ALL criteria are met
  estScore: number | null;      // internal approximation
  criteria: Criterion[];
  message: string;
}

/**
 * Readiness is never based on a single test. Criteria:
 *  1. at least 3 completed full mock exams
 *  2. the last 3 full mocks all reach the target (internal estimate)
 *  3. consistent across types: each of SC/RS/RC ≥ 75% over recent mocks
 *  4. accuracy on never-before-seen questions (last 30 days) ≥ 80%
 *  5. accuracy under time pressure (exam mode) ≥ 80%
 *  6. improving or stable trend across mocks
 */
export function computeReadiness(inp: ReadinessInput): Readiness {
  const full = inp.attempts.filter((a) => a.status === 'completed' && inp.fullExamIds.has(a.exam_id) && a.est_score != null);
  const last3 = full.slice(0, 3);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const estScore = last3.length ? Math.round(avg(last3.map((a) => a.est_score!))) : null;

  const typeTotals: Record<string, { c: number; t: number }> = {};
  for (const a of full.slice(0, 5)) for (const [t, v] of Object.entries(a.results?.byType ?? {})) {
    typeTotals[t] ??= { c: 0, t: 0 };
    typeTotals[t].c += v.correct; typeTotals[t].t += v.total;
  }
  const typeAcc = ['sc', 'rs', 'rc'].map((t) => (typeTotals[t]?.t ? typeTotals[t].c / typeTotals[t].t : 0));
  const minTypeAcc = full.length ? Math.min(...typeAcc) : 0;

  const unseen = inp.answers.filter((a) => a.first_seen && a.qtype !== 'vocab');
  const unseenAcc = unseen.length ? unseen.filter((a) => a.is_correct).length / unseen.length : 0;
  const timed = inp.answers.filter((a) => a.mode === 'exam');
  const timedAcc = timed.length ? timed.filter((a) => a.is_correct).length / timed.length : 0;

  let trendOk = false, trendVal = '—';
  if (full.length >= 2) {
    const chron = [...full].reverse().map((a) => a.est_score!);
    const half = Math.floor(chron.length / 2);
    const early = avg(chron.slice(0, half)), late = avg(chron.slice(half));
    trendOk = late >= early - 2;
    trendVal = `${late >= early ? '+' : ''}${Math.round(late - early)}`;
  }
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const criteria: Criterion[] = [
    { key: 'count', label: 'לפחות 3 מבחני סימולציה מלאים', met: full.length >= 3, value: `${full.length}/3`, weight: 15, score: Math.min(1, full.length / 3) },
    { key: 'target', label: `3 המבחנים האחרונים בהערכה ≥ ${inp.target}`, met: last3.length === 3 && last3.every((a) => a.est_score! >= inp.target), value: estScore ? String(estScore) : '—', weight: 30, score: estScore ? Math.min(1, Math.max(0, (estScore - 50) / (inp.target - 50))) * (last3.length / 3) : 0 },
    { key: 'consistency', label: 'עקביות: כל סוג שאלה ≥ 75% במבחנים', met: full.length >= 2 && minTypeAcc >= 0.75, value: full.length ? pct(minTypeAcc) : '—', weight: 15, score: Math.min(1, minTypeAcc / 0.75) },
    { key: 'unseen', label: 'דיוק בשאלות חדשות שלא נראו קודם ≥ 80%', met: unseen.length >= 30 && unseenAcc >= 0.8, value: unseen.length ? `${pct(unseenAcc)} (${unseen.length})` : '—', weight: 15, score: Math.min(1, unseenAcc / 0.8) * Math.min(1, unseen.length / 30) },
    { key: 'timed', label: 'דיוק תחת לחץ זמן ≥ 80%', met: timed.length >= 40 && timedAcc >= 0.8, value: timed.length ? `${pct(timedAcc)} (${timed.length})` : '—', weight: 15, score: Math.min(1, timedAcc / 0.8) * Math.min(1, timed.length / 40) },
    { key: 'trend', label: 'מגמת שיפור או יציבות', met: trendOk, value: trendVal, weight: 10, score: trendOk ? 1 : full.length >= 2 ? 0.4 : 0 },
  ];
  const percent = Math.round(criteria.reduce((s, c) => s + c.weight * c.score, 0));
  const ready = criteria.every((c) => c.met);
  const missing = criteria.filter((c) => !c.met);
  const message = ready
    ? 'כל קריטריוני המוכנות מתקיימים לאורך זמן ובשאלות חדשות. נראה שאתם מוכנים – זכרו שמדובר בהערכה פנימית בלבד.'
    : full.length === 0
      ? 'עדיין אין מספיק נתונים. השלימו מבחן סימולציה מלא ראשון כדי לקבל הערכת מוכנות.'
      : `כדי להגיע למוכנות: ${missing.map((c) => c.label).slice(0, 2).join('; ')}.`;
  return { percent: Math.min(ready ? 100 : 95, percent), ready, estScore, criteria, message };
}

/** Consecutive-day streak ending today (or yesterday, if today has no activity yet). */
export function streak(days: string[], today: string): number {
  const set = new Set(days);
  const d = new Date(today + 'T12:00:00Z');
  if (!set.has(today)) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0;
  while (set.has(d.toISOString().slice(0, 10))) { n++; d.setUTCDate(d.getUTCDate() - 1); }
  return n;
}
