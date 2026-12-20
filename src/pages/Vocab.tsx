import { TOPIC_HE } from '../lib/adaptive';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { endSession, getUserVocab, recordAnswer, saveUserVocab, startSession } from '../lib/api';
import { dueQueue, gradeFromQuiz, markStatus, newCard, review, type Grade } from '../lib/srs';
import { EXERCISE_LABEL, locateWord, makeExercise, pickKind, type VocabExercise } from '../lib/vocabQuiz';
import { shuffle } from '../lib/adaptive';
import type { UserVocab, VocabWord } from '../lib/types';
import { Bar, Empty, ErrorBox, PageHead, pct, Spinner, Stat } from '../components/ui';
import { Icon } from '../components/Icon';
import { speak, useAsync } from '../lib/hooks';

const LEVEL_LABEL: Record<number, string> = { 1: 'בינוני', 2: 'בינוני-מתקדם', 3: 'מתקדם' };
const STATUS_LABEL: Record<string, string> = { learning: 'בלמידה', known: 'יודע/ת', difficult: 'קשה' };
const POS_HE: Record<string, string> = { noun: 'שם עצם', verb: 'פועל', adjective: 'שם תואר', adverb: 'תואר הפועל', conjunction: 'מילת חיבור', preposition: 'מילת יחס', phrase: 'ביטוי', 'phrasal verb': 'פועל צירופי' };

export function Vocab() {
  const { content } = useContent();
  const { data: cards, loading, error, reload } = useAsync(getUserVocab, []);
  const [tab, setTab] = useState<'overview' | 'browse'>('overview');
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!content || loading || !cards) return <Spinner />;
  const now = new Date();
  const due = dueQueue(cards, now, 9999).length;
  const known = cards.filter((c) => c.status === 'known').length;
  const difficult = cards.filter((c) => c.status === 'difficult').length;
  const myList = cards.filter((c) => c.in_my_list).length;
  const reviewed = cards.filter((c) => c.correct_count + c.wrong_count > 0);
  const acc = reviewed.reduce((s, c) => s + c.correct_count, 0) / Math.max(1, reviewed.reduce((s, c) => s + c.correct_count + c.wrong_count, 0));
  const byLevel = [1, 2, 3].map((l) => ({ l, total: content.vocab.filter((v) => v.level === l).length, started: cards.filter((c) => content.vocabById.get(c.word_id)?.level === l).length }));

  return (
    <div className="container">
      <PageHead title="אוצר מילים" sub={`${content.vocab.length} מילים אקדמיות בשלוש רמות, עם חזרה מרווחת שמתאימה את עצמה לזיכרון שלכם.`}
        actions={<div className="seg"><button aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>סקירה</button><button aria-pressed={tab === 'browse'} onClick={() => setTab('browse')}>כל המילים</button></div>} />
      {tab === 'overview' ? (
        <div className="stack">
          <div className="grid g4">
            <Stat icon="repeat" label="לחזרה היום" value={due} sub="לפי החזרה המרווחת" />
            <Stat icon="check" label="מילים שנלמדו" value={cards.length} sub={`${known} בשליטה מלאה`} />
            <Stat icon="alert" label="מילים קשות" value={difficult} sub={`${myList} ברשימה האישית`} />
            <Stat icon="target" label="דיוק בחזרות" value={pct(reviewed.length ? acc : null)} />
          </div>
          <div className="grid g3">
            <ActionCard icon="repeat" title="חזרה יומית" desc={due ? `${due} מילים מחכות לחזרה. הקשות קודם.` : 'אין מילים לחזרה כרגע – מצוין!'} to="/vocab/session?mode=review" disabled={!due} cta="להתחיל חזרה" />
            <ActionCard icon="star" title="מילים חדשות" desc="10 מילים חדשות: היכרות עם כרטיסיות ואז חידון קצר." to="/vocab/session?mode=new" cta="ללמוד מילים חדשות" />
            <ActionCard icon="list" title="הרשימה האישית" desc={myList ? `${myList} מילים שסימנתם או שהמערכת זיהתה כקשות.` : 'מילים שתסמנו כקשות או שתטעו בהן שוב ושוב יופיעו כאן.'} to="/vocab/session?mode=list" disabled={!myList} cta="תרגול הרשימה" />
          </div>
          <div className="card">
            <h3>התקדמות לפי רמה</h3>
            <div className="stack-sm">
              {byLevel.map((b) => (
                <div key={b.l}>
                  <div className="row between small"><span>{LEVEL_LABEL[b.l]}</span><span className="num">{b.started}/{b.total}</span></div>
                  <Bar value={b.started / Math.max(1, b.total)} tone="accent" />
                </div>
              ))}
            </div>
            <div className="row mt-sm">
              {[1, 2, 3].map((l) => <Link key={l} className="btn btn-secondary btn-sm" to={`/vocab/session?mode=new&level=${l}`}>מילים חדשות – {LEVEL_LABEL[l]}</Link>)}
              <Link className="btn btn-ghost btn-sm" to="/vocab/session?mode=flash">כרטיסיות חופשיות</Link>
            </div>
          </div>
        </div>
      ) : <Browse words={content.vocab} cards={cards} onChange={reload} />}
    </div>
  );
}

function ActionCard({ icon, title, desc, to, cta, disabled }: { icon: string; title: string; desc: string; to: string; cta: string; disabled?: boolean }) {
  return (
    <div className="card stack-sm">
      <div className="task" style={{ border: 0, padding: 0, gridTemplateColumns: '44px 1fr', background: 'none' }}><div className="ico"><Icon name={icon} /></div><h3 style={{ margin: 0 }}>{title}</h3></div>
      <p className="muted small" style={{ flex: 1 }}>{desc}</p>
      {disabled ? <button className="btn btn-secondary" disabled>{cta}</button> : <Link className="btn btn-primary" to={to}>{cta}</Link>}
    </div>
  );
}

function Browse({ words, cards, onChange }: { words: VocabWord[]; cards: UserVocab[]; onChange: () => void }) {
  const { uid } = useAuth();
  const [q, setQ] = useState('');
  const [level, setLevel] = useState(0);
  const [status, setStatus] = useState('');
  const [topic, setTopic] = useState('');
  const [limit, setLimit] = useState(40);
  const [open, setOpen] = useState<string | null>(null);
  const map = useMemo(() => new Map(cards.map((c) => [c.word_id, c])), [cards]);
  const topics = useMemo(() => [...new Set(words.map((w) => w.topic))].sort(), [words]);
  const list = words.filter((w) => {
    if (level && w.level !== level) return false;
    if (topic && w.topic !== topic) return false;
    const c = map.get(w.id);
    if (status === 'new' && c) return false;
    if (status === 'mylist' && !c?.in_my_list) return false;
    if (status && status !== 'new' && status !== 'mylist' && c?.status !== status) return false;
    if (q) { const s = q.toLowerCase(); return w.word.toLowerCase().includes(s) || w.he.includes(q); }
    return true;
  });

  const setCard = async (w: VocabWord, patch: (c: UserVocab) => UserVocab) => {
    if (!uid) return;
    await saveUserVocab(uid, patch(map.get(w.id) ?? newCard(w.id)));
    onChange();
  };

  return (
    <div className="card">
      <div className="grid g4">
        <input className="input" placeholder="חיפוש באנגלית או בעברית" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש" />
        <select className="input" value={level} onChange={(e) => setLevel(Number(e.target.value))} aria-label="רמה"><option value={0}>כל הרמות</option>{[1, 2, 3].map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="סטטוס"><option value="">כל הסטטוסים</option><option value="new">טרם נלמדו</option><option value="learning">בלמידה</option><option value="difficult">קשות</option><option value="known">יודע/ת</option><option value="mylist">הרשימה שלי</option></select>
        <select className="input" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="נושא"><option value="">כל הנושאים</option>{topics.map((t) => <option key={t} value={t}>{TOPIC_HE[t] ?? t}</option>)}</select>
      </div>
      <p className="faint mt-sm">{list.length} מילים</p>
      <div className="list">
        {list.slice(0, limit).map((w) => {
          const c = map.get(w.id);
          return (
            <div key={w.id}>
              <div className="list-item">
                <button className="icon-btn" onClick={() => speak(w.word)} aria-label={`השמעת ${w.word}`}><Icon name="volume" /></button>
                <button style={{ flex: 1, background: 'none', border: 0, cursor: 'pointer', textAlign: 'start', padding: 0 }} onClick={() => setOpen(open === w.id ? null : w.id)} aria-expanded={open === w.id}>
                  <b className="en-inline">{w.word}</b> <span className="faint en-inline">{w.ipa}</span>
                  <div className="small muted">{w.he}</div>
                </button>
                {c ? <span className={`badge ${c.status === 'known' ? 'ok' : c.status === 'difficult' ? 'bad' : 'primary'}`}>{STATUS_LABEL[c.status]}</span> : <span className="badge">חדשה</span>}
              </div>
              {open === w.id && (
                <div style={{ padding: '4px 4px 16px' }} className="fade-in">
                  <WordDetails w={w} />
                  <div className="row mt-sm">
                    <span className="faint small">סימון:</span>
                    {(['known', 'learning', 'difficult'] as const).map((s) => (
                      <button key={s} className="chip" aria-pressed={c?.status === s} onClick={() => setCard(w, (x) => markStatus(x, s))}>{STATUS_LABEL[s]}</button>
                    ))}
                    <button className="chip" aria-pressed={!!c?.in_my_list} onClick={() => setCard(w, (x) => ({ ...x, in_my_list: !x.in_my_list }))}>{c?.in_my_list ? '✓ ברשימה שלי' : '+ לרשימה שלי'}</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {list.length > limit && <button className="btn btn-secondary btn-block mt" onClick={() => setLimit((l) => l + 40)}>הצגת עוד</button>}
      {!list.length && <Empty icon="search" title="לא נמצאו מילים" />}
    </div>
  );
}

export function WordDetails({ w }: { w: VocabWord }) {
  const loc = locateWord(w.example, w.word);
  return (
    <div className="stack-sm">
      <div className="row" style={{ gap: 8 }}><span className="badge">{POS_HE[w.pos] ?? w.pos}</span><span className="badge accent">{LEVEL_LABEL[w.level]}</span><span className="badge">{TOPIC_HE[w.topic] ?? w.topic}</span></div>
      <p className="en" style={{ margin: 0 }}>{loc ? <>{w.example.slice(0, loc.start)}<b style={{ color: 'var(--primary)' }}>{w.example.slice(loc.start, loc.end)}</b>{w.example.slice(loc.end)}</> : w.example}</p>
      <p className="muted small" style={{ margin: 0 }}>{w.example_he}</p>
      {w.synonyms.length > 0 && <div className="small"><span className="faint">מילים נרדפות: </span><span className="en-inline">{w.synonyms.join(', ')}</span></div>}
      {w.collocations.length > 0 && <div className="small"><span className="faint">צירופים נפוצים: </span><span className="en-inline">{w.collocations.join(' · ')}</span></div>}
    </div>
  );
}

// ───────────── Sessions ─────────────

type Step = { type: 'intro'; word: VocabWord } | { type: 'quiz'; ex: VocabExercise } | { type: 'flash'; word: VocabWord };

export function VocabSession() {
  const [sp] = useSearchParams();
  const mode = (sp.get('mode') ?? 'review') as 'review' | 'new' | 'list' | 'flash';
  const { uid, profile } = useAuth();
  const { content } = useContent();
  const nav = useNavigate();
  const { data: cards, error } = useAsync(getUserVocab, []);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [i, setI] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState({ correct: 0, total: 0, newWords: 0 });
  const cardMap = useRef(new Map<string, UserVocab>());
  const sessionId = useRef<string | null>(null);
  const shownAt = useRef(Date.now());
  const requeued = useRef(new Set<string>());

  useEffect(() => {
    if (!content || !cards || steps) return;
    cardMap.current = new Map(cards.map((c) => [c.word_id, c]));
    const activity = mode === 'new' ? 'vocab_new' : 'vocab_review';
    startSession(activity, 'learning', { mode }).then((id) => { sessionId.current = id; });
    let s: Step[] = [];
    if (mode === 'review') {
      const due = dueQueue(cards, new Date(), 30).map((c) => content.vocabById.get(c.word_id)).filter((w): w is VocabWord => !!w);
      s = due.map((w, k) => ({ type: 'quiz', ex: makeExercise(w, content.vocab, pickKind(k)) }));
    } else if (mode === 'list') {
      const words = shuffle(cards.filter((c) => c.in_my_list)).slice(0, 20).map((c) => content.vocabById.get(c.word_id)).filter((w): w is VocabWord => !!w);
      s = words.map((w, k) => ({ type: 'quiz', ex: makeExercise(w, content.vocab, pickKind(k)) }));
    } else if (mode === 'flash') {
      const lvl = Number(sp.get('level')) || 0;
      const pool = content.vocab.filter((v) => !lvl || v.level === lvl);
      s = shuffle(pool).slice(0, 20).map((w) => ({ type: 'flash', word: w }));
    } else {
      const lvl = Number(sp.get('level')) || Math.min(3, Math.max(1, (profile?.start_difficulty ?? 2) - 1)) ;
      // new words: not yet started, at the chosen level, more frequent words first
      let fresh = content.vocab.filter((v) => !cardMap.current.has(v.id) && v.level === lvl);
      if (fresh.length < 10) fresh = content.vocab.filter((v) => !cardMap.current.has(v.id));
      const words = shuffle(fresh).sort((a, b) => a.freq_band - b.freq_band).slice(0, 10);
      s = [...words.map((w) => ({ type: 'intro' as const, word: w })), ...shuffle(words).map((w, k) => ({ type: 'quiz' as const, ex: makeExercise(w, content.vocab, pickKind(k)) }))];
    }
    setSteps(s);
    shownAt.current = Date.now();
  }, [content, cards, steps, mode, sp, profile]);

  if (error) return <ErrorBox error={error} />;
  if (!content || !steps) return <Spinner />;
  if (!steps.length) {
    return <div className="narrow"><Empty icon="check" title={mode === 'review' ? 'אין מילים לחזרה כרגע' : 'אין מילים להצגה'} action={<Link className="btn btn-primary" to="/vocab">חזרה לאוצר מילים</Link>}>{mode === 'review' ? 'כל המילים שלמדתם מתוזמנות לחזרה בעתיד. אפשר ללמוד מילים חדשות.' : null}</Empty></div>;
  }

  const finish = async () => {
    await endSession(sessionId.current, stats.total, stats.correct);
    setI(steps.length);
  };

  if (i >= steps.length) {
    return (
      <div className="narrow">
        <div className="card center" style={{ minHeight: 'auto', padding: 40 }}>
          <div>
            <div className="empty"><div className="em-ico"><Icon name="check" /></div></div>
            <h1>{stats.total === 0 || stats.correct / stats.total >= 0.8 ? 'כל הכבוד!' : stats.correct / stats.total >= 0.5 ? 'סיימתם את הסבב' : 'סיימתם – המילים האלה יחזרו בקרוב'}</h1>
            {stats.total > 0 && <p className="muted">ענית נכון על {stats.correct} מתוך {stats.total} ({pct(stats.correct / stats.total)}){stats.newWords ? ` · ${stats.newWords} מילים חדשות נוספו לחזרה המרווחת` : ''}.</p>}
            <p className="faint">המילים תוזמנו לחזרה לפי הביצועים שלכם: מילים שטעיתם בהן יחזרו בקרוב, ומילים שידעתם – בעוד כמה ימים.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn btn-primary" onClick={() => nav('/')}>לדשבורד</button>
              <Link className="btn btn-secondary" to="/vocab">לאוצר מילים</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const step = steps[i];
  const next = () => { setSelected(null); setFlipped(false); shownAt.current = Date.now(); if (i + 1 >= steps.length) finish(); else setI(i + 1); };

  const grade = async (word: VocabWord, g: Grade, correct: boolean, exercise: string, sel: number | null) => {
    if (!uid) return;
    const prev = cardMap.current.get(word.id);
    const isNew = !prev;
    const card = prev ?? newCard(word.id);
    const daysSince = prev?.last_reviewed_at ? (Date.now() - new Date(prev.last_reviewed_at).getTime()) / 86400000 : 0;
    const updated = review(card, g);
    cardMap.current.set(word.id, updated);
    setStats((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1, newWords: s.newWords + (isNew ? 1 : 0) }));
    await Promise.all([
      saveUserVocab(uid, updated),
      recordAnswer(uid, {
        item_kind: 'vocab', word_id: word.id, qtype: 'vocab', exercise, selected: sel, is_correct: correct, response_ms: Date.now() - shownAt.current,
        mode: 'learning', activity: mode === 'new' ? 'vocab_new' : 'vocab_review', session_id: sessionId.current,
        meta: { interval_before: card.interval_days, days_since_last: Math.round(daysSince * 10) / 10 },
      }),
    ]).catch(() => {});
    // failed words come back once more at the end of this session
    if (!correct && !requeued.current.has(word.id) && content) {
      requeued.current.add(word.id);
      setSteps((s) => [...(s ?? []), { type: 'quiz', ex: makeExercise(word, content.vocab, 'en_he') }]);
    }
  };

  return (
    <div className="narrow">
      <div className="row between mb">
        <span className="badge primary">{mode === 'new' ? 'מילים חדשות' : mode === 'flash' ? 'כרטיסיות' : mode === 'list' ? 'הרשימה האישית' : 'חזרה יומית'}</span>
        <span className="faint num">{i + 1}/{steps.length}</span>
        <button className="btn btn-ghost btn-sm" onClick={finish}>סיום</button>
      </div>
      <Bar value={i / steps.length} tone="accent" />
      <div className="mt">
        {step.type === 'intro' && (
          <div className="card fade-in" key={step.word.id}>
            <span className="badge accent">מילה חדשה</span>
            <div className="row mt" style={{ gap: 12 }}>
              <h1 className="en" style={{ margin: 0, fontSize: '2.2rem' }}>{step.word.word}</h1>
              <button className="icon-btn" onClick={() => speak(step.word.word)} aria-label="השמעה"><Icon name="volume" /></button>
            </div>
            <p className="faint en">{step.word.ipa}</p>
            <h2>{step.word.he}</h2>
            <WordDetails w={step.word} />
            <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary btn-lg" autoFocus onClick={next}>הבנתי, הלאה<Icon name="arrow" size={18} /></button></div>
          </div>
        )}
        {step.type === 'flash' && (
          <>
            <div className={`flash${flipped ? ' flipped' : ''}`} onClick={() => setFlipped(!flipped)} role="button" tabIndex={0} aria-label="הפיכת כרטיס" onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setFlipped(!flipped); } }}>
              <div className="flash-inner">
                <div className="flash-face"><div className="word">{step.word.word}</div><div className="faint en">{step.word.ipa}</div><p className="faint mt">לחצו כדי להפוך</p></div>
                <div className="flash-face back"><h2>{step.word.he}</h2><p className="en small">{step.word.example}</p><p className="muted small">{step.word.example_he}</p></div>
              </div>
            </div>
            <div className="row mt" style={{ justifyContent: 'center' }}>
              <button className="icon-btn" onClick={() => speak(step.word.word)} aria-label="השמעה"><Icon name="volume" /></button>
              {flipped ? (
                <>
                  <button className="btn btn-danger" onClick={() => { grade(step.word, 1, false, 'flashcard', null); next(); }}>לא ידעתי</button>
                  <button className="btn btn-secondary" onClick={() => { grade(step.word, 3, true, 'flashcard', null); next(); }}>היה קשה</button>
                  <button className="btn btn-secondary" onClick={() => { grade(step.word, 4, true, 'flashcard', null); next(); }}>ידעתי</button>
                  <button className="btn btn-primary" onClick={() => { grade(step.word, 5, true, 'flashcard', null); next(); }}>קל</button>
                </>
              ) : <button className="btn btn-primary" onClick={() => setFlipped(true)}>הצגת התשובה</button>}
            </div>
          </>
        )}
        {step.type === 'quiz' && (
          <QuizStep key={`${i}-${step.ex.word.id}`} ex={step.ex} selected={selected} onAnswer={(sel) => {
            setSelected(sel);
            const ok = sel === step.ex.correct;
            grade(step.ex.word, gradeFromQuiz(ok, Date.now() - shownAt.current), ok, step.ex.kind, sel);
          }} onNext={next} />
        )}
      </div>
    </div>
  );
}

function QuizStep({ ex, selected, onAnswer, onNext }: { ex: VocabExercise; selected: number | null; onAnswer: (i: number) => void; onNext: () => void }) {
  const answered = selected !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = ['1', '2', '3', '4'].indexOf(e.key);
      if (!answered && k >= 0) onAnswer(k);
      else if (answered && e.key === 'Enter') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, onAnswer, onNext]);
  const loc = ex.kind === 'context' ? locateWord(ex.prompt, ex.word.word) : null;
  return (
    <div className="card fade-in">
      <div className="row between"><span className="badge">{EXERCISE_LABEL[ex.kind]}</span><button className="icon-btn" onClick={() => speak(ex.kind === 'he_en' ? '' : ex.word.word)} aria-label="השמעה" disabled={ex.kind === 'he_en' && !answered}><Icon name="volume" /></button></div>
      <p className="muted mt-sm">{ex.instruction}</p>
      {ex.promptLang === 'he' ? <h1 style={{ fontSize: '1.9rem' }}>{ex.prompt}</h1>
        : ex.kind === 'en_he' ? <h1 className="en" style={{ fontSize: '2.2rem' }}>{ex.prompt}</h1>
          : <p className="q-stem en">{loc ? <>{ex.prompt.slice(0, loc.start)}<b style={{ color: 'var(--primary)', textDecoration: 'underline' }}>{ex.prompt.slice(loc.start, loc.end)}</b>{ex.prompt.slice(loc.end)}</> : ex.prompt.split('___').map((part, k, arr) => <span key={k}>{part}{k < arr.length - 1 && <span className="blank">&nbsp;</span>}</span>)}</p>}
      <div className="options">
        {ex.options.map((o, k) => {
          const cls = answered ? (k === ex.correct ? 'option correct' : k === selected ? 'option wrong' : 'option') : 'option';
          return (
            <button key={k} className={cls} disabled={answered} onClick={() => onAnswer(k)} style={{ textAlign: ex.optionsLang === 'en' ? 'left' : 'right' }}>
              <span className="key">{k + 1}</span><span className={ex.optionsLang === 'en' ? 'en' : ''} style={{ flex: 1 }}>{o}</span>
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="explain">
          <h4 style={{ color: selected === ex.correct ? 'var(--ok)' : 'var(--bad)' }}>{selected === ex.correct ? '✓ נכון!' : '✗ לא נכון – המילה תחזור לחזרה בקרוב'}</h4>
          <p style={{ margin: 0 }}><b className="en-inline">{ex.word.word}</b> <span className="faint en-inline">{ex.word.ipa}</span> = {ex.word.he}</p>
          <div className="mt-sm"><WordDetails w={ex.word} /></div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary" autoFocus onClick={onNext}>הבא<Icon name="arrow" size={18} /></button></div>
        </div>
      )}
    </div>
  );
}
