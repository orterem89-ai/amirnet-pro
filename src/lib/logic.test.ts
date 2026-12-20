import { describe, expect, it } from 'vitest';
import { dueQueue, markStatus, newCard, review, gradeFromQuiz } from './srs';
import { buildHistory, initSession, pickNext, ratingToScore, updateSession, overallEstimate } from './adaptive';
import { computeReadiness, scoreExam, streak } from './readiness';
import { generatePlan } from './planner';
import type { ExamAttempt, MockExam, Question, SkillRating } from './types';

const t0 = new Date('2026-12-01T10:00:00Z');
const days = (n: number) => new Date(t0.getTime() + n * 86400000);

describe('spaced repetition', () => {
  it('grows intervals for consistently remembered words', () => {
    let c = newCard('w1', t0);
    c = review(c, 4, t0);
    expect(c.interval_days).toBe(1);
    c = review(c, 4, days(1));
    expect(c.interval_days).toBe(3);
    c = review(c, 4, days(4));
    expect(c.interval_days).toBeGreaterThan(6);
    c = review(c, 5, days(12));
    expect(c.interval_days).toBeGreaterThan(15);
    c = review(c, 5, days(30));
    expect(c.status).toBe('known');
  });

  it('brings failed words back in minutes and marks repeated failures as difficult + personal list', () => {
    let c = newCard('w2', t0);
    c = review(c, 4, t0);
    c = review(c, 1, days(1));
    expect(new Date(c.due_at).getTime() - days(1).getTime()).toBe(10 * 60000);
    expect(c.reps).toBe(0);
    c = review(c, 4, days(1.01));
    c = review(c, 1, days(2));
    expect(c.lapses).toBeGreaterThanOrEqual(2);
    expect(c.status).toBe('difficult');
    expect(c.in_my_list).toBe(true);
  });

  it('manual "known" pushes review far away; difficult words come first in the queue', () => {
    const k = markStatus(newCard('a', t0), 'known', t0);
    expect(new Date(k.due_at).getTime()).toBeGreaterThan(days(29).getTime());
    const d = markStatus(newCard('b', t0), 'difficult', t0);
    const l = { ...newCard('c', t0), due_at: days(-3).toISOString() };
    const q = dueQueue([l, k, d], days(0.01));
    expect(q.map((x) => x.word_id)).toEqual(['b', 'c']);
  });

  it('maps quiz speed to grade', () => {
    expect(gradeFromQuiz(false, 1000)).toBe(1);
    expect(gradeFromQuiz(true, 2000)).toBe(5);
    expect(gradeFromQuiz(true, 20000)).toBe(3);
  });
});

const mkQ = (id: string, d: 1 | 2 | 3 | 4, skill = 'vocabulary', type: 'sc' | 'rs' | 'rc' = 'sc'): Question => ({
  id, type, difficulty: d, skill, stem: id, options: ['a', 'b', 'c', 'd'], correct: 0, explanation_he: '', distractor_notes_he: [],
  hint_he: null, passage_id: null, evidence: null, pool: 'practice', validation_status: 'passed',
});

describe('adaptive engine', () => {
  it('raises difficulty after two correct and lowers after two wrong', () => {
    let s = initSession(1000);
    expect(s.target).toBe(2);
    s = updateSession(updateSession(s, true), true);
    expect(s.target).toBe(3);
    s = updateSession(updateSession(s, false), false);
    expect(s.target).toBe(2);
  });

  it('keeps fixed difficulty when the student chose one', () => {
    let s = initSession(1000, 4);
    s = updateSession(updateSession(s, false), false);
    expect(s.target).toBe(4);
  });

  it('prefers unseen questions at the target difficulty', () => {
    const pool = [mkQ('a', 2), mkQ('b', 2), mkQ('c', 3), mkQ('d', 1)];
    const history = buildHistory([{ question_id: 'a', is_correct: true, created_at: t0.toISOString() }]);
    const s = initSession(1000);
    const q = pickNext(s, { pool, history, mistakes: [], ratings: [], rand: () => 0.9 });
    expect(q?.id).toBe('b');
  });

  it('serves a due unmastered mistake ~20% of the time', () => {
    const pool = [mkQ('a', 2), mkQ('m', 4)];
    const mistakes = [{ question_id: 'm', qtype: 'sc' as const, skill: 'vocabulary', wrong_count: 1, correct_streak: 0, first_wrong_at: t0.toISOString(), last_wrong_at: t0.toISOString(), last_attempt_at: t0.toISOString(), last_selected: 1, mastered_at: null }];
    const q = pickNext(initSession(1000), { pool, history: buildHistory([]), mistakes, ratings: [], rand: () => 0.1, now: days(2).getTime() });
    expect(q?.id).toBe('m');
  });

  it('maps ratings to the 50–150 internal scale', () => {
    expect(ratingToScore(1000)).toBe(96);
    expect(ratingToScore(2000)).toBe(150);
    const r: SkillRating[] = [{ skill: 'sc', rating: 1300, n: 5, correct: 4, updated_at: '' }];
    expect(overallEstimate(r)).toBe(142);
    expect(overallEstimate([])).toBeNull();
  });
});

describe('exam scoring & readiness', () => {
  const qs = [mkQ('q1', 1), mkQ('q2', 4), mkQ('q3', 2, 'synonyms', 'rs')];
  const exam: MockExam = { id: 'mock-01', title: '', kind: 'full', description: '', sort: 1, sections: [
    { type: 'sc', title: '', minutes: 4, question_ids: ['q1', 'q2'] }, { type: 'rs', title: '', minutes: 6, question_ids: ['q3'] }] };
  const map = new Map(qs.map((q) => [q.id, q]));

  it('scores, counts blanks as wrong, and weights difficulty', () => {
    const r = scoreExam(exam, map, { q1: 0, q3: 2 });
    expect(r.correct).toBe(1);
    expect(r.total).toBe(3);
    expect(r.results.unanswered).toBe(1);
    expect(r.results.weightedAccuracy).toBeCloseTo(1 / (1 + 2 + 1.3));
    expect(r.est).toBe(Math.round(50 + 100 / 4.3));
    expect(scoreExam(exam, map, { q1: 0, q2: 0, q3: 0 }).est).toBe(150);
  });

  const att = (score: number, i: number): ExamAttempt => ({
    id: String(i), exam_id: 'mock-01', status: 'completed', started_at: days(-i).toISOString(), finished_at: days(-i).toISOString(),
    current_section: 0, section_started_at: '', answers: {}, flagged: [], section_seconds: [], correct: 20, total: 23, est_score: score, duration_sec: 2000,
    results: { byType: { sc: { correct: 11, total: 12 }, rs: { correct: 5, total: 6 }, rc: { correct: 5, total: 5 } }, bySkill: {}, byDifficulty: {}, unanswered: 0, weightedAccuracy: 0.9, strongest: [], weakest: [], recommendations: [] },
  });
  const goodAnswers = Array.from({ length: 60 }, (_, i) => ({ is_correct: i % 10 !== 0, first_seen: true, mode: (i < 45 ? 'exam' : 'learning') as 'exam' | 'learning', qtype: 'sc' as const, created_at: '' }));

  it('never declares readiness from a single test', () => {
    const r = computeReadiness({ target: 134, attempts: [att(145, 1)], fullExamIds: new Set(['mock-01']), answers: goodAnswers });
    expect(r.ready).toBe(false);
    expect(r.criteria.find((c) => c.key === 'count')?.met).toBe(false);
  });

  it('declares readiness only when all criteria hold', () => {
    const r = computeReadiness({ target: 134, attempts: [att(140, 1), att(138, 2), att(136, 3)], fullExamIds: new Set(['mock-01']), answers: goodAnswers });
    expect(r.ready).toBe(true);
    expect(r.estScore).toBe(138);
    const r2 = computeReadiness({ target: 134, attempts: [att(140, 1), att(138, 2), att(120, 3)], fullExamIds: new Set(['mock-01']), answers: goodAnswers });
    expect(r2.ready).toBe(false);
  });

  it('computes streaks', () => {
    expect(streak(['2026-12-18', '2026-12-19', '2026-12-20'], '2026-12-20')).toBe(3);
    expect(streak(['2026-12-18', '2026-12-19'], '2026-12-20')).toBe(2);
    expect(streak(['2026-12-17'], '2026-12-20')).toBe(0);
  });
});

describe('planner', () => {
  const base = {
    profile: { daily_minutes: 60, target_score: 134, exam_date: null, plan_prefs: {}, level_estimate: 100 },
    ratings: [] as SkillRating[], dueWords: 25, openMistakes: 8, learnedWords: 10, daysSinceLastMock: null, day: '2026-12-20', weekday: 0,
  };
  it('produces a plan that fits the available time', () => {
    const p = generatePlan(base);
    const total = p.tasks.reduce((s, t) => s + t.minutes, 0);
    expect(total).toBeGreaterThanOrEqual(55);
    expect(total).toBeLessThanOrEqual(65);
    expect(p.tasks.map((t) => t.kind)).toContain('vocab_review');
    expect(p.tasks.every((t) => t.reason.length > 10)).toBe(true);
  });
  it('drops review blocks when nothing is due and gives weak types more time', () => {
    const weakRs: SkillRating[] = [
      { skill: 'sc', rating: 1250, n: 30, correct: 25, updated_at: '' },
      { skill: 'rs', rating: 850, n: 30, correct: 10, updated_at: '' },
      { skill: 'rc', rating: 1250, n: 30, correct: 25, updated_at: '' },
    ];
    const p = generatePlan({ ...base, dueWords: 0, openMistakes: 0, ratings: weakRs });
    expect(p.tasks.find((t) => t.kind === 'vocab_review')).toBeUndefined();
    expect(p.tasks.find((t) => t.kind === 'mistakes')).toBeUndefined();
    const rs = p.tasks.find((t) => t.kind === 'rs')!.minutes;
    const sc = p.tasks.find((t) => t.kind === 'sc')!.minutes;
    expect(rs).toBeGreaterThan(sc);
  });
  it('schedules a weekly mock exam', () => {
    const p = generatePlan({ ...base, daysSinceLastMock: 8 });
    expect(p.tasks[0].kind).toBe('mock');
  });
});
