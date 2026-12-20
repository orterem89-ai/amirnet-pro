// Data access layer. The database (Supabase/Postgres with RLS) is the single source of truth.
// The only local storage used for learning data is a short-lived OUTBOX: if a write fails because the
// device is offline, it is queued and replayed as soon as the connection returns.
import { supabase } from './supabase';
import type {
  Activity, AnswerRow, DailyPlan, DailyProgress, ExamAttempt, Mistake, Mode, Profile, SkillRating, UserVocab,
} from './types';

type OutboxItem = { table: string; op: 'insert' | 'upsert'; row: Record<string, unknown>; onConflict?: string; uid: string };
const OUTBOX_KEY = 'amirnet-outbox-v1';

function readOutbox(): OutboxItem[] {
  try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]'); } catch { return []; }
}
function writeOutbox(items: OutboxItem[]) { localStorage.setItem(OUTBOX_KEY, JSON.stringify(items)); }
export function pendingWrites(): number { return readOutbox().length; }

function isNetworkError(e: unknown): boolean {
  const msg = String((e as { message?: string })?.message ?? e);
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg);
}

async function write(item: Omit<OutboxItem, 'uid'>, uid: string): Promise<void> {
  try {
    const q = supabase.from(item.table);
    const { error } = item.op === 'insert' ? await q.insert(item.row) : await q.upsert(item.row, { onConflict: item.onConflict });
    if (error) throw error;
  } catch (e) {
    if (isNetworkError(e)) { writeOutbox([...readOutbox(), { ...item, uid }]); return; }
    throw e;
  }
}

let flushing = false;
export async function flushOutbox(uid: string): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    const items = readOutbox();
    const keep: OutboxItem[] = [];
    for (const it of items) {
      if (it.uid !== uid) { keep.push(it); continue; } // never replay another account's writes
      const q = supabase.from(it.table);
      const { error } = it.op === 'insert' ? await q.insert(it.row) : await q.upsert(it.row, { onConflict: it.onConflict });
      if (error && /Failed to fetch|NetworkError/i.test(error.message)) keep.push(it);
      else sent++;
    }
    writeOutbox(keep);
  } finally { flushing = false; }
  return sent;
}

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

/** Fetch every row, paging past PostgREST's max-rows limit. */
export async function fetchAll<T>(table: string, select = '*', build?: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    let q = supabase.from(table).select(select).range(from, from + page - 1);
    if (build) q = build(q);
    const rows = must<T[]>((await q) as unknown as { data: T[] | null; error: { message: string } | null });
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

// ── profile ──
export async function getProfile(uid: string): Promise<Profile | null> {
  return must(await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()) as Profile | null;
}
export async function updateProfile(uid: string, patch: Partial<Profile>): Promise<Profile> {
  return must(await supabase.from('profiles').update(patch).eq('id', uid).select().single()) as Profile;
}

// ── sessions & answers ──
export async function startSession(activity: Activity, mode: Mode, meta: Record<string, unknown> = {}): Promise<string | null> {
  try {
    const r = await supabase.from('learning_sessions').insert({ activity, mode, meta }).select('id').single();
    return r.data?.id ?? null;
  } catch { return null; }
}
export async function endSession(id: string | null, total: number, correct: number): Promise<void> {
  if (!id) return;
  try { await supabase.from('learning_sessions').update({ ended_at: new Date().toISOString(), total, correct }).eq('id', id); } catch { /* offline: time not credited */ }
}

export async function recordAnswer(uid: string, a: Omit<AnswerRow, 'created_at'> & { created_at?: string }): Promise<void> {
  const row: Record<string, unknown> = { ...a, created_at: a.created_at ?? new Date().toISOString() };
  delete row.first_seen; // computed server-side
  await write({ table: 'answers', op: 'insert', row }, uid);
}

export async function getAnswers(sinceIso?: string, kind?: 'question' | 'vocab'): Promise<AnswerRow[]> {
  return fetchAll<AnswerRow>('answers', 'id,question_id,word_id,item_kind,qtype,skill,difficulty,selected,is_correct,response_ms,mode,activity,first_seen,created_at,exam_attempt_id,exercise,meta', (q) => {
    let x = q.order('created_at', { ascending: false });
    if (sinceIso) x = x.gte('created_at', sinceIso);
    if (kind) x = x.eq('item_kind', kind);
    return x;
  });
}

// ── vocabulary progress ──
export async function getUserVocab(): Promise<UserVocab[]> {
  return fetchAll<UserVocab>('user_vocab');
}
export async function saveUserVocab(uid: string, card: UserVocab): Promise<void> {
  const row = { ...card } as Record<string, unknown>;
  delete row.user_id;
  await write({ table: 'user_vocab', op: 'upsert', row, onConflict: 'user_id,word_id' }, uid);
}

// ── analytics tables (maintained by DB triggers) ──
export async function getMistakes(): Promise<Mistake[]> {
  return fetchAll<Mistake>('mistakes', '*', (q) => q.order('last_wrong_at', { ascending: false }));
}
export async function getRatings(): Promise<SkillRating[]> {
  return must(await supabase.from('skill_ratings').select('*')) as SkillRating[];
}
export async function getDailyProgress(sinceDay?: string): Promise<DailyProgress[]> {
  let q = supabase.from('daily_progress').select('*').order('day', { ascending: true });
  if (sinceDay) q = q.gte('day', sinceDay);
  return must(await q) as DailyProgress[];
}

// ── plans ──
export async function getPlan(day: string): Promise<DailyPlan | null> {
  return must(await supabase.from('daily_plans').select('day,tasks,focus').eq('day', day).maybeSingle()) as DailyPlan | null;
}
export async function savePlan(plan: DailyPlan): Promise<void> {
  must(await supabase.from('daily_plans').upsert({ day: plan.day, tasks: plan.tasks, focus: plan.focus, generated_at: new Date().toISOString() }, { onConflict: 'user_id,day' }));
}

// ── exams ──
export async function getAttempts(): Promise<ExamAttempt[]> {
  return must(await supabase.from('exam_attempts').select('*').order('started_at', { ascending: false })) as ExamAttempt[];
}
export async function getAttempt(id: string): Promise<ExamAttempt | null> {
  return must(await supabase.from('exam_attempts').select('*').eq('id', id).maybeSingle()) as ExamAttempt | null;
}
export async function createAttempt(examId: string): Promise<ExamAttempt> {
  const now = new Date().toISOString();
  return must(await supabase.from('exam_attempts').insert({ exam_id: examId, started_at: now, section_started_at: now }).select().single()) as ExamAttempt;
}
export async function updateAttempt(id: string, patch: Partial<ExamAttempt>): Promise<void> {
  must(await supabase.from('exam_attempts').update(patch).eq('id', id));
}

export async function saveReadiness(day: string, readiness: number, est_score: number | null, details: Record<string, unknown>) {
  await supabase.from('readiness_snapshots').upsert({ day, readiness, est_score, details }, { onConflict: 'user_id,day' });
}
export async function getReadinessHistory() {
  return must(await supabase.from('readiness_snapshots').select('day,readiness,est_score').order('day')) as { day: string; readiness: number; est_score: number | null }[];
}

export function todayLocal(d = new Date()): string {
  // Asia/Jerusalem calendar day, matching the DB's local_day()
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function startOfTodayIso(): string {
  // midnight Jerusalem time expressed as an instant
  const midnightUtc = new Date(`${todayLocal()}T00:00:00Z`);
  const asJerusalem = new Date(midnightUtc.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const asUtc = new Date(midnightUtc.toLocaleString('en-US', { timeZone: 'UTC' }));
  const offsetMs = asJerusalem.getTime() - asUtc.getTime(); // +2h / +3h
  return new Date(midnightUtc.getTime() - offsetMs).toISOString();
}
