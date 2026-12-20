import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { endSession, getAnswers, getMistakes, getRatings, recordAnswer, startSession } from '../lib/api';
import { buildHistory, DIFF_LABEL, initSession, pickNext, ratingOf, ratingToDifficulty, SKILL_LABEL, TYPE_LABEL, updateSession, weakestSkills, type History, type SessionState } from '../lib/adaptive';
import type { Activity, Mistake, Question, QType, SkillRating } from '../lib/types';
import { QuestionCard, Explanation, Stem } from '../components/QuestionCard';
import { Bar, Empty, ErrorBox, fmtClock, PageHead, pct, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { useTick } from '../lib/hooks';

const SECONDS_PER_Q: Record<QType, number> = { sc: 60, rs: 120, rc: 180 }; // from the published section timing (4q/4min, 3q/6min)

export function PracticeHub() {
  return (
    <div className="container">
      <PageHead title="תרגול" sub="בחרו סוג שאלות. כל תרגול מתאים את עצמו לרמה ולטעויות שלכם." />
      <div className="grid g2">
        {[
          { to: '/practice/sc', icon: 'pen', t: 'השלמת משפטים', d: 'מילות קישור, אוצר מילים בהקשר, מבנים תחביריים' },
          { to: '/practice/rs', icon: 'repeat', t: 'ניסוח מחדש', d: 'פרפרזה, שלילה, סיבה ותוצאה, סביל ופעיל' },
          { to: '/reading', icon: 'read', t: 'הבנת הנקרא', d: 'קטעים אקדמיים עם שאלות רעיון מרכזי, הסקה ופרטים' },
          { to: '/vocab', icon: 'cards', t: 'אוצר מילים', d: 'כרטיסיות, חידונים וחזרה מרווחת' },
          { to: '/mistakes', icon: 'alert', t: 'הטעויות שלי', d: 'חזרה ממוקדת על מה שעוד לא נשלט' },
          { to: '/exams', icon: 'timer', t: 'מבחני סימולציה', d: 'מבחנים מלאים וקצרים בתנאי זמן' },
        ].map((x) => (
          <Link key={x.to} to={x.to} className="card row" style={{ color: 'inherit', textDecoration: 'none', alignItems: 'flex-start' }}>
            <div className="task" style={{ border: 0, padding: 0, gridTemplateColumns: '44px 1fr', background: 'none' }}>
              <div className="ico"><Icon name={x.icon} /></div>
              <div><h3 style={{ margin: 0 }}>{x.t}</h3><span className="muted small">{x.d}</span></div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

interface Ctx { history: History; mistakes: Mistake[]; ratings: SkillRating[] }

function useLearnerContext(): { ctx: Ctx | null; error: string | null } {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([getAnswers(undefined, 'question'), getMistakes(), getRatings()])
      .then(([a, m, r]) => setCtx({ history: buildHistory(a), mistakes: m, ratings: r }))
      .catch((e) => setError(e.message));
  }, []);
  return { ctx, error };
}

export function PracticeSetup() {
  const { type } = useParams<{ type: 'sc' | 'rs' }>();
  const [sp] = useSearchParams();
  const { content } = useContent();
  const { ctx, error } = useLearnerContext();
  const { profile } = useAuth();
  const [mode, setMode] = useState<'learning' | 'exam'>('learning');
  const [diff, setDiff] = useState<number | 0>(0);
  const [skill, setSkill] = useState<string>(sp.get('skill') ?? '');
  const [len, setLen] = useState(10);
  const [run, setRun] = useState(sp.get('autostart') === '1');
  if (type !== 'sc' && type !== 'rs') return <Empty title="סוג תרגול לא מוכר" />;
  if (error) return <ErrorBox error={error} />;
  if (!content || !ctx) return <Spinner />;

  const pool = content.questions.filter((q) => q.type === type && q.pool === 'practice');
  if (run) return <PracticeRunner key={`${type}-${mode}-${diff}-${skill}-${len}`} type={type} pool={pool} ctx={ctx} mode={mode} fixed={diff || undefined} skill={skill || undefined} length={len} activity={type} />;

  const rating = ratingOf(ctx.ratings, type, 1000 + ((profile?.start_difficulty ?? 2) - 2) * 150);
  const skills = [...new Set(pool.map((q) => q.skill))];
  const weak = weakestSkills(ctx.ratings, type, 2);
  const seen = pool.filter((q) => ctx.history.seen.has(q.id)).length;
  return (
    <div className="narrow">
      <PageHead title={TYPE_LABEL[type]} sub={type === 'sc' ? 'השלימו את המילה או הביטוי החסרים במשפט.' : 'בחרו את המשפט ששומר בדיוק על משמעות המשפט המקורי.'} />
      <div className="card stack">
        <div className="row between">
          <div><span className="faint">הרמה המותאמת שלכם כרגע</span><h3 style={{ margin: 0 }}>{DIFF_LABEL[ratingToDifficulty(rating)]}</h3></div>
          <div className="faint">נענו {seen} מתוך {pool.length} שאלות במאגר</div>
        </div>
        {weak.length > 0 && <div className="alert alert-info small">זוהו נקודות לשיפור: <b>{weak.map((s) => SKILL_LABEL[s]).join(', ')}</b>. התרגול ישלב אותן אוטומטית.</div>}
        <div>
          <div className="faint mb-sm">מצב</div>
          <div className="seg" role="group" aria-label="מצב">
            <button aria-pressed={mode === 'learning'} onClick={() => setMode('learning')}>מצב למידה</button>
            <button aria-pressed={mode === 'exam'} onClick={() => setMode('exam')}>מצב מבחן</button>
          </div>
          <p className="faint mt-sm">{mode === 'learning' ? 'משוב מיידי, הסבר בעברית אחרי כל שאלה, ורמזים.' : `תנאי מבחן: טיימר (${SECONDS_PER_Q[type] / 60} דק׳ לשאלה), בלי רמזים ובלי משוב – תוצאות והסברים רק בסוף.`}</p>
        </div>
        <div>
          <div className="faint">רמת קושי</div>
          <div className="chips mt-sm" role="group" aria-label="רמת קושי">
            <button className="chip" aria-pressed={diff === 0} onClick={() => setDiff(0)}>מותאם אישית (מומלץ)</button>
            {[1, 2, 3, 4].map((d) => <button key={d} className="chip" aria-pressed={diff === d} onClick={() => setDiff(d)}>{DIFF_LABEL[d]}</button>)}
          </div>
        </div>
        <div>
          <div className="faint">מיקוד (לא חובה)</div>
          <select className="input mt-sm" value={skill} onChange={(e) => setSkill(e.target.value)} aria-label="מיקוד מיומנות">
            <option value="">כל המיומנויות</option>
            {skills.map((s) => <option key={s} value={s}>{SKILL_LABEL[s] ?? s}</option>)}
          </select>
        </div>
        <div>
          <div className="faint">אורך</div>
          <div className="chips mt-sm" role="group" aria-label="מספר שאלות">
            {[5, 10, 20].map((n) => <button key={n} className="chip" aria-pressed={len === n} onClick={() => setLen(n)}>{n} שאלות</button>)}
          </div>
        </div>
        <button className="btn btn-primary btn-lg" onClick={() => setRun(true)}><Icon name="play" size={18} />התחלה</button>
      </div>
    </div>
  );
}

export interface RunnerProps {
  type: QType | 'mixed';
  pool: Question[];
  ctx: Ctx;
  mode: 'learning' | 'exam' | 'review';
  fixed?: number;
  skill?: string;
  length: number;
  activity: Activity;
  ordered?: boolean; // use pool in given order (mistakes review)
  title?: string;
}

/** Runs a practice session. Every answer is saved immediately to the database. */
export function PracticeRunner({ type, pool, ctx, mode, fixed, skill, length, activity, ordered, title }: RunnerProps) {
  const { uid } = useAuth();
  const nav = useNavigate();
  const startRating = ratingOf(ctx.ratings, type === 'mixed' ? 'sc' : type, 1000);
  const state = useRef<SessionState>(initSession(startRating, fixed));
  const [q, setQ] = useState<Question | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [log, setLog] = useState<{ q: Question; selected: number | null; correct: boolean; ms: number }[]>([]);
  const [finished, setFinished] = useState(false);
  const sessionId = useRef<string | null>(null);
  const shownAt = useRef(Date.now());
  const deadline = useRef<number | null>(null);
  const finishing = useRef(false);
  useTick(mode === 'exam' ? 500 : 60000);

  const next = useCallback(() => {
    if (ordered) return pool.find((x) => !state.current.asked.has(x.id)) ?? null;
    return pickNext(state.current, { pool, history: ctx.history, mistakes: ctx.mistakes, ratings: ctx.ratings, focusSkill: skill });
  }, [pool, ctx, skill, ordered]);

  useEffect(() => {
    let alive = true;
    startSession(activity, mode, { type, fixed, skill }).then((id) => { if (alive) sessionId.current = id; });
    const first = next();
    if (first) state.current.asked.add(first.id);
    setQ(first);
    shownAt.current = Date.now();
    if (mode === 'exam') deadline.current = Date.now() + Math.min(length, pool.length) * SECONDS_PER_Q[type === 'mixed' ? 'sc' : type] * 1000;
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback(async (finalLog: typeof log) => {
    if (finishing.current) return;
    finishing.current = true;
    await endSession(sessionId.current, finalLog.length, finalLog.filter((l) => l.correct).length);
    setFinished(true);
  }, []);

  const answer = async (sel: number | null) => {
    if (!q || !uid) return;
    const ms = Date.now() - shownAt.current;
    const correct = sel === q.correct;
    const entry = { q, selected: sel, correct, ms };
    const newLog = [...log, entry];
    setLog(newLog);
    recordAnswer(uid, { item_kind: 'question', question_id: q.id, qtype: q.type, selected: sel, is_correct: correct, response_ms: ms, mode: mode === 'review' ? 'review' : mode, activity, session_id: sessionId.current })
      .catch(() => { /* surfaced by the outbox banner */ });
    state.current = updateSession(state.current, correct);
    if (mode === 'learning' || mode === 'review') { setRevealed(true); return; }
    advance(newLog);
  };

  const advance = (currentLog = log) => {
    if (currentLog.length >= length) return finish(currentLog);
    const n = next();
    if (!n) return finish(currentLog);
    state.current.asked.add(n.id);
    setQ(n); setSelected(null); setRevealed(false);
    shownAt.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // exam mode: time limit for the whole session — unanswered questions count as wrong
  const remaining = deadline.current ? (deadline.current - Date.now()) / 1000 : null;
  useEffect(() => {
    if (mode === 'exam' && remaining !== null && remaining <= 0 && !finished && !finishing.current) {
      finish(log);
    }
  });

  if (!q && !finished) {
    return <div className="narrow"><Empty icon="check" title="אין כרגע שאלות זמינות בקטגוריה הזו" action={<Link className="btn btn-primary" to="/">חזרה לדשבורד</Link>}>נסו רמת קושי אחרת או מיקוד אחר.</Empty></div>;
  }

  if (finished) return <SessionSummary log={log} mode={mode} title={title ?? (type === 'mixed' ? 'חזרה על טעויות' : TYPE_LABEL[type])} onAgain={() => window.location.reload()} onHome={() => nav('/')} />;

  const correctCount = log.filter((l) => l.correct).length;
  return (
    <div className="narrow">
      <div className="exam-bar">
        <div className="row" style={{ gap: 8 }}>
          <span className="badge primary">{title ?? (type === 'mixed' ? 'חזרה על טעויות' : TYPE_LABEL[type])}</span>
          <span className="faint num">{log.length + (revealed ? 0 : 1)}/{Math.min(length, pool.length)}</span>
        </div>
        {mode === 'exam' && remaining !== null ? <span className={`timer${remaining < 30 ? ' low' : ''}`} aria-live="off">{fmtClock(remaining)}</span>
          : <span className="faint">✓ <span className="num">{correctCount}</span> · ✗ <span className="num">{log.length - correctCount}</span></span>}
        <button className="btn btn-ghost btn-sm" onClick={() => finish(log)}>סיום</button>
      </div>
      <div className="progress-dots mb" aria-hidden="true">
        {Array.from({ length: Math.min(length, pool.length) }, (_, i) => <span key={i} className={i < log.length ? (mode === 'exam' ? 'cur' : log[i].correct ? 'ok' : 'bad') : i === log.length ? 'cur' : ''} />)}
      </div>
      <div className="card">
        <QuestionCard q={q!} mode={mode} selected={selected} onSelect={(i) => { if (!revealed) setSelected(i); }} revealed={revealed} />
      </div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        {!revealed ? (
          <>
            {mode === 'exam' && <button className="btn btn-ghost" onClick={() => answer(null)}>דילוג</button>}
            <button className="btn btn-primary btn-lg" disabled={selected === null} onClick={() => answer(selected)}>{mode === 'exam' ? 'הבא' : 'בדיקה'}<Icon name="arrow" size={18} /></button>
          </>
        ) : (
          <button className="btn btn-primary btn-lg" autoFocus onClick={() => advance()}>{log.length >= length ? 'לסיכום' : 'לשאלה הבאה'}<Icon name="arrow" size={18} /></button>
        )}
      </div>
    </div>
  );
}

export function SessionSummary({ log, mode, title, onAgain, onHome }: {
  log: { q: Question; selected: number | null; correct: boolean; ms: number }[]; mode: string; title: string; onAgain: () => void; onHome: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const correct = log.filter((l) => l.correct).length;
  const avg = log.length ? log.reduce((s, l) => s + l.ms, 0) / log.length / 1000 : 0;
  const bySkill: Record<string, { c: number; t: number }> = {};
  log.forEach((l) => { bySkill[l.q.skill] ??= { c: 0, t: 0 }; bySkill[l.q.skill].t++; if (l.correct) bySkill[l.q.skill].c++; });
  return (
    <div className="narrow stack">
      <div className="hero">
        <span className="badge" style={{ background: 'rgba(255,255,255,.18)', color: '#fff' }}>{title} · סיכום</span>
        <h1 className="mt-sm">{log.length === 0 ? 'לא נענו שאלות' : `${correct} מתוך ${log.length} נכונות (${pct(correct / Math.max(1, log.length))})`}</h1>
        <p className="muted">זמן תגובה ממוצע: <span className="num">{avg.toFixed(1)}</span> שניות לשאלה{mode === 'exam' ? ' · מצב מבחן' : ''}</p>
      </div>
      {Object.keys(bySkill).length > 0 && (
        <div className="card">
          <h3>לפי מיומנות</h3>
          <div className="stack-sm">
            {Object.entries(bySkill).map(([s, v]) => (
              <div key={s}><div className="row between small"><span>{SKILL_LABEL[s] ?? s}</span><span className="num">{v.c}/{v.t}</span></div><Bar value={v.c / v.t} tone={v.c / v.t >= 0.75 ? 'ok' : 'warn'} /></div>
            ))}
          </div>
        </div>
      )}
      {log.length > 0 && (
        <div className="card">
          <h3>סקירת שאלות</h3>
          <div className="list">
            {log.map((l, i) => (
              <div key={i}>
                <button className="list-item" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'start' }} onClick={() => setOpen(open === l.q.id + i ? null : l.q.id + i)} aria-expanded={open === l.q.id + i}>
                  <span className={`badge ${l.correct ? 'ok' : 'bad'}`}>{l.correct ? '✓' : '✗'}</span>
                  <span className="en small" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.q.stem}</span>
                </button>
                {open === l.q.id + i && <div style={{ padding: '0 4px 12px' }}><Stem q={l.q} /><Explanation q={l.q} selected={l.selected} /></div>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="row">
        <button className="btn btn-primary" onClick={onAgain}>סבב נוסף</button>
        <button className="btn btn-secondary" onClick={onHome}>לדשבורד</button>
      </div>
    </div>
  );
}

export { useLearnerContext };
