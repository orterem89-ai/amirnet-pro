import { getAnswers, getAttempts, getDailyProgress, getMistakes, getPlan, getRatings, getUserVocab, savePlan, startOfTodayIso, todayLocal } from './api';
import { generatePlan, taskProgress } from './planner';
import { computeReadiness, streak, type Readiness } from './readiness';
import { overallEstimate, weakestSkills } from './adaptive';
import { dueQueue } from './srs';
import type { AnswerRow, DailyPlan, DailyProgress, ExamAttempt, Mistake, Profile, SkillRating, UserVocab } from './types';
import type { ContentStore } from './content';

export interface Snapshot {
  ratings: SkillRating[];
  cards: UserVocab[];
  mistakes: Mistake[];
  progress: DailyProgress[];
  attempts: ExamAttempt[];
  recent: AnswerRow[];       // last 30 days of question answers
  today: AnswerRow[];        // today's answers (questions + vocab)
  plan: DailyPlan;
  planProgress: Record<string, number>;
  readiness: Readiness;
  estimate: number | null;
  streak: number;
  dueWords: number;
  openMistakes: number;
  weak: string[];
}

export async function loadSnapshot(profile: Profile, content: ContentStore, opts: { regenerate?: boolean } = {}): Promise<Snapshot> {
  const day = todayLocal();
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const since90day = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const [ratings, cards, mistakes, progress, attempts, recent, today, existingPlan] = await Promise.all([
    getRatings(), getUserVocab(), getMistakes(), getDailyProgress(since90day), getAttempts(),
    getAnswers(since30, 'question'), getAnswers(startOfTodayIso()), getPlan(day),
  ]);
  const dueWords = dueQueue(cards, new Date(), 9999).length;
  const openMistakes = mistakes.filter((m) => !m.mastered_at).length;
  const completed = attempts.filter((a) => a.status === 'completed');
  const lastMock = completed.find((a) => content.exams.find((e) => e.id === a.exam_id)?.kind === 'full');
  const daysSinceLastMock = lastMock ? Math.floor((Date.now() - new Date(lastMock.finished_at!).getTime()) / 86400000) : null;

  // A plan is regenerated when the profile inputs it was built from change (daily minutes, target, split, placement).
  // Progress is derived from saved answers, so regenerating never loses completed work.
  const basis = [profile.daily_minutes, profile.target_score, profile.placement_done ? 1 : 0, JSON.stringify(profile.plan_prefs ?? {})].join('|');
  let plan = existingPlan;
  if (!plan || opts.regenerate || plan.focus?.basis !== basis) {
    plan = generatePlan({
      profile, ratings, dueWords, openMistakes, learnedWords: cards.length, daysSinceLastMock, day,
      weekday: new Date().getDay(),
    });
    plan.focus = { ...plan.focus, basis };
    await savePlan(plan);
  }
  const mocksToday = completed.filter((a) => a.finished_at && a.finished_at >= startOfTodayIso()).length;
  const planProgress = Object.fromEntries(plan.tasks.map((t) => [t.id, taskProgress(t, today, mocksToday)]));
  const readiness = computeReadiness({
    target: profile.target_score, attempts: completed, fullExamIds: new Set(content.exams.filter((e) => e.kind === 'full').map((e) => e.id)), answers: recent,
  });
  const activeDays = progress.filter((p) => p.questions + p.words_reviewed > 0 || p.study_seconds > 60).map((p) => p.day);
  return {
    ratings, cards, mistakes, progress, attempts, recent, today, plan, planProgress, readiness,
    estimate: overallEstimate(ratings) ?? profile.level_estimate, streak: streak(activeDays, day),
    dueWords, openMistakes, weak: weakestSkills(ratings, undefined, 3),
  };
}
