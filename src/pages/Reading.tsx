import { topicHe } from '../lib/adaptive';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { endSession, getAnswers, recordAnswer, startSession } from '../lib/api';
import { DIFF_LABEL, SKILL_LABEL } from '../lib/adaptive';
import type { Question } from '../lib/types';
import { QuestionCard, Explanation, Stem } from '../components/QuestionCard';
import { Empty, ErrorBox, fmtClock, PageHead, pct, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { useAsync, useTick } from '../lib/hooks';

export function ReadingLibrary() {
  const { content } = useContent();
  const { data: answers, error } = useAsync(() => getAnswers(undefined, 'question'), []);
  const [topic, setTopic] = useState('');
  const [diff, setDiff] = useState(0);
  if (error) return <ErrorBox error={error} />;
  if (!content || !answers) return <Spinner />;
  const passages = content.passages.filter((p) => p.pool === 'practice');
  const topics = [...new Set(passages.map((p) => p.topic))].sort();
  const stats = new Map<string, { c: number; t: number }>();
  for (const a of answers) {
    if (a.qtype !== 'rc' || !a.question_id) continue;
    const pid = content.questionById.get(a.question_id)?.passage_id;
    if (!pid) continue;
    const s = stats.get(pid) ?? { c: 0, t: 0 };
    s.t++; if (a.is_correct) s.c++;
    stats.set(pid, s);
  }
  const list = passages.filter((p) => (!topic || p.topic === topic) && (!diff || p.difficulty === diff)).sort((a, b) => a.difficulty - b.difficulty);
  return (
    <div className="container">
      <PageHead title="הבנת הנקרא" sub={`${passages.length} קטעים אקדמיים מקוריים בנושאים מגוונים. במבחן עצמו יש פרק של קטע אחד עם 5 שאלות ב-15 דקות.`} />
      <div className="row mb">
        <select className="input" style={{ maxWidth: 220 }} value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="נושא"><option value="">כל הנושאים</option>{topics.map((t) => <option key={t} value={t}>{topicHe(t)}</option>)}</select>
        <div className="chips" role="group" aria-label="רמת קושי">
          <button className="chip" aria-pressed={!diff} onClick={() => setDiff(0)}>הכול</button>
          {[1, 2, 3, 4].map((d) => <button className="chip" key={d} aria-pressed={diff === d} onClick={() => setDiff(d)}>{DIFF_LABEL[d]}</button>)}
        </div>
      </div>
      <div className="grid g3">
        {list.map((p) => {
          const s = stats.get(p.id);
          return (
            <Link key={p.id} to={`/reading/${p.id}`} className="card stack-sm" style={{ color: 'inherit', textDecoration: 'none' }}>
              <div className="row between"><span className="badge accent">{topicHe(p.topic)}</span><span className="badge">{DIFF_LABEL[p.difficulty]}</span></div>
              <h3 className="en" style={{ margin: 0 }}>{p.title}</h3>
              <span className="faint">{p.word_count} מילים · {content.questions.filter((q) => q.passage_id === p.id).length} שאלות</span>
              {s ? <span className={`badge ${s.c / s.t >= 0.75 ? 'ok' : 'warn'}`}>תורגל · {pct(s.c / s.t)}</span> : <span className="badge primary">חדש</span>}
            </Link>
          );
        })}
      </div>
      {!list.length && <Empty icon="read" title="אין קטעים בסינון הזה" />}
    </div>
  );
}

export function ReadingPassage() {
  const { id } = useParams();
  const { content } = useContent();
  const { uid } = useAuth();
  const nav = useNavigate();
  const [mode, setMode] = useState<'learning' | 'exam' | null>(null);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState(false);
  const sessionId = useRef<string | null>(null);
  const shownAt = useRef(Date.now());
  const deadline = useRef<number | null>(null);
  const submitted = useRef(false);
  useTick(mode === 'exam' && !done ? 500 : 60000);
  const passage = id ? content?.passageById.get(id) : undefined;
  const questions = useMemo(() => (content && id ? content.questions.filter((q) => q.passage_id === id) : []), [content, id]);

  const remaining = deadline.current ? (deadline.current - Date.now()) / 1000 : null;
  useEffect(() => {
    if (mode === 'exam' && remaining !== null && remaining <= 0 && !done) submitExam();
  });

  if (!content) return <Spinner />;
  if (!passage) return <Empty title="הקטע לא נמצא" action={<Link to="/reading" className="btn btn-primary">לספריית הקטעים</Link>} />;
  if (passage.pool === 'exam') return <Empty title="הקטע שמור למבחני הסימולציה" action={<Link to="/reading" className="btn btn-primary">לספריית הקטעים</Link>}>כדי למדוד ביצועים על שאלות שלא ראיתם, חלק מהקטעים מופיעים רק במבחנים.</Empty>;

  const start = async (m: 'learning' | 'exam') => {
    setMode(m);
    sessionId.current = await startSession('rc', m, { passage: passage.id });
    shownAt.current = Date.now();
    if (m === 'exam') deadline.current = Date.now() + 15 * 60 * 1000; // official RC section length
  };

  const save = (q: Question, sel: number | null, m: 'learning' | 'exam') => {
    if (!uid) return;
    recordAnswer(uid, { item_kind: 'question', question_id: q.id, qtype: 'rc', selected: sel, is_correct: sel === q.correct, response_ms: Date.now() - shownAt.current, mode: m, activity: 'rc', session_id: sessionId.current }).catch(() => {});
    shownAt.current = Date.now();
  };

  async function submitExam() {
    if (submitted.current) return;
    submitted.current = true;
    questions.forEach((q) => save(q, answers[q.id] ?? null, 'exam'));
    await endSession(sessionId.current, questions.length, questions.filter((q) => answers[q.id] === q.correct).length);
    setDone(true);
  }

  if (!mode) {
    return (
      <div className="narrow">
        <PageHead title={passage.title} back="/reading" sub={`${topicHe(passage.topic)} · ${DIFF_LABEL[passage.difficulty]} · ${passage.word_count} מילים · ${questions.length} שאלות`} />
        <div className="grid g2">
          <button className="card" style={{ textAlign: 'start', cursor: 'pointer' }} onClick={() => start('learning')}>
            <h3><Icon name="bulb" size={20} /> מצב למידה</h3><p className="muted small">משוב והסבר מפורט אחרי כל שאלה, כולל המשפט הרלוונטי מהקטע.</p>
          </button>
          <button className="card" style={{ textAlign: 'start', cursor: 'pointer' }} onClick={() => start('exam')}>
            <h3><Icon name="timer" size={20} /> מצב מבחן – 15 דקות</h3><p className="muted small">כמו בפרק הבנת הנקרא: טיימר, אפשר לעבור בין השאלות, תוצאות בסוף.</p>
          </button>
        </div>
      </div>
    );
  }

  const correctCount = questions.filter((q) => answers[q.id] === q.correct).length;
  if (done) {
    return (
      <div className="container stack">
        <div className="hero"><h1>{correctCount} מתוך {questions.length} נכונות</h1><p className="muted">{passage.title}</p></div>
        <div className="reading-layout">
          <div className="card passage-col"><div className="passage en">{passage.body}</div></div>
          <div className="stack">
            {questions.map((q, k) => (
              <div className="card" key={q.id}><span className="badge">{k + 1} · {SKILL_LABEL[q.skill]}</span><div className="mt-sm"><Stem q={q} /></div><Explanation q={q} selected={answers[q.id] ?? null} /></div>
            ))}
            <div className="row"><Link className="btn btn-primary" to="/reading">לקטע הבא</Link><button className="btn btn-secondary" onClick={() => nav('/')}>לדשבורד</button></div>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[idx];
  const isRevealed = mode === 'learning' && revealed[q.id];
  return (
    <div className="container">
      <div className="exam-bar">
        <span className="badge primary">הבנת הנקרא{mode === 'exam' ? ' · מצב מבחן' : ''}</span>
        {mode === 'exam' && remaining !== null && <span className={`timer${remaining < 60 ? ' low' : ''}`}>{fmtClock(remaining)}</span>}
        <div className="qnav" aria-label="ניווט בין שאלות">
          {questions.map((x, k) => <button key={x.id} className={`${answers[x.id] !== undefined ? 'answered' : ''} ${k === idx ? 'current' : ''}`} onClick={() => setIdx(k)} aria-label={`שאלה ${k + 1}`}>{k + 1}</button>)}
        </div>
      </div>
      <div className="reading-layout">
        <div className="card passage-col"><h3 className="en">{passage.title}</h3><div className="passage en">{passage.body}</div></div>
        <div className="card">
          <QuestionCard q={q} mode={mode} number={`${idx + 1}/${questions.length}`} selected={answers[q.id] ?? null} revealed={!!isRevealed}
            onSelect={(i) => { if (!isRevealed) setAnswers((a) => ({ ...a, [q.id]: i })); }} />
          <div className="row mt" style={{ justifyContent: 'space-between' }}>
            <button className="btn btn-ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><Icon name="arrowNext" size={18} />הקודמת</button>
            {mode === 'learning' && !isRevealed ? (
              <button className="btn btn-primary" disabled={answers[q.id] === undefined} onClick={() => { setRevealed((r) => ({ ...r, [q.id]: true })); save(q, answers[q.id], 'learning'); }}>בדיקה</button>
            ) : idx < questions.length - 1 ? (
              <button className="btn btn-primary" onClick={() => setIdx(idx + 1)}>הבאה<Icon name="arrow" size={18} /></button>
            ) : mode === 'exam' ? (
              <button className="btn btn-primary" onClick={() => { if (Object.keys(answers).length < questions.length && !confirm('יש שאלות ללא תשובה. להגיש בכל זאת?')) return; submitExam(); }}>הגשה</button>
            ) : (
              <button className="btn btn-primary" onClick={async () => { await endSession(sessionId.current, questions.length, correctCount); setDone(true); }}>סיכום</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
