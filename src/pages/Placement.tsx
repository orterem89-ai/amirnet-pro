import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { endSession, getRatings, recordAnswer, startSession, updateProfile } from '../lib/api';
import { makeExercise, type VocabExercise } from '../lib/vocabQuiz';
import { overallEstimate, ratingOf, ratingToDifficulty, ratingToScore, shuffle, SKILL_LABEL, strongestSkills, TYPE_LABEL, weakestSkills } from '../lib/adaptive';
import type { PlacementResult, Question } from '../lib/types';
import { QuestionCard } from '../components/QuestionCard';
import { Bar, Disclaimer, Ring, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';

type Stage = 'vocab' | 'sc' | 'rs' | 'rc';
const PLAN: { stage: Stage; n: number; min: number; max: number }[] = [
  { stage: 'vocab', n: 6, min: 1, max: 3 },
  { stage: 'sc', n: 6, min: 1, max: 4 },
  { stage: 'rs', n: 4, min: 1, max: 4 },
  { stage: 'rc', n: 4, min: 1, max: 4 },
];
const TOTAL = PLAN.reduce((s, p) => s + p.n, 0);

type Item = { kind: 'vocab'; ex: VocabExercise } | { kind: 'q'; q: Question };

export function Placement() {
  const { uid, setProfile, profile } = useAuth();
  const { content } = useContent();
  const nav = useNavigate();
  const [started, setStarted] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [inStage, setInStage] = useState(0);
  const [level, setLevel] = useState(2);
  const [item, setItem] = useState<Item | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [results, setResults] = useState<Record<string, { correct: number; total: number }>>({});
  const [finalLevels, setFinalLevels] = useState<Record<string, number>>({});
  const [done, setDone] = useState<PlacementResult | null>(null);
  const [saving, setSaving] = useState(false);
  const used = useRef(new Set<string>());
  const passageId = useRef<string | null>(null);
  const shownAt = useRef(Date.now());
  const sessionId = useRef<string | null>(null);
  const answered = PLAN.slice(0, stageIdx).reduce((s, p) => s + p.n, 0) + inStage;

  const nextItem = useMemo(() => (stage: Stage, lvl: number): Item | null => {
    if (!content) return null;
    if (stage === 'vocab') {
      const pool = content.vocab.filter((v) => v.level === lvl && !used.current.has(v.id));
      const w = shuffle(pool)[0];
      if (!w) return null;
      used.current.add(w.id);
      return { kind: 'vocab', ex: makeExercise(w, content.vocab, 'en_he') };
    }
    if (stage === 'rc') {
      if (!passageId.current) {
        const cands = content.passages.filter((p) => p.pool === 'practice');
        const best = [...cands].sort((a, b) => Math.abs(a.difficulty - lvl) - Math.abs(b.difficulty - lvl))[0];
        const near = shuffle(cands.filter((p) => p.difficulty === best?.difficulty));
        passageId.current = near[0]?.id ?? null;
      }
      const q = content.questions.find((x) => x.passage_id === passageId.current && !used.current.has(x.id));
      if (!q) return null;
      used.current.add(q.id);
      return { kind: 'q', q };
    }
    const pool = content.questions.filter((q) => q.type === stage && q.pool === 'practice' && !used.current.has(q.id));
    for (const d of [lvl, lvl + 1, lvl - 1, lvl + 2, lvl - 2]) {
      const c = shuffle(pool.filter((q) => q.difficulty === d))[0];
      if (c) { used.current.add(c.id); return { kind: 'q', q: c }; }
    }
    return null;
  }, [content]);

  if (!content) return <Spinner label="טוען את מבחן המיון…" />;

  const begin = async () => {
    sessionId.current = await startSession('placement', 'placement');
    setStarted(true);
    setItem(nextItem('vocab', 2));
    shownAt.current = Date.now();
  };

  const submit = async () => {
    if (!item || selected === null || !uid) return;
    const stage = PLAN[stageIdx];
    const correct = item.kind === 'vocab' ? selected === item.ex.correct : selected === item.q.correct;
    const ms = Date.now() - shownAt.current;
    const base = { mode: 'placement' as const, activity: 'placement' as const, is_correct: correct, response_ms: ms, selected, session_id: sessionId.current };
    if (item.kind === 'vocab') await recordAnswer(uid, { ...base, item_kind: 'vocab', word_id: item.ex.word.id, qtype: 'vocab', exercise: 'en_he' });
    else await recordAnswer(uid, { ...base, item_kind: 'question', question_id: item.q.id, qtype: item.q.type });

    const key = stage.stage;
    const r = { ...results, [key]: { correct: (results[key]?.correct ?? 0) + (correct ? 1 : 0), total: (results[key]?.total ?? 0) + 1 } };
    setResults(r);
    const lvl = Math.max(stage.min, Math.min(stage.max, level + (correct ? 1 : -1)));
    let nextStageIdx = stageIdx, nextIn = inStage + 1, nextLvl = lvl;
    let next: Item | null = null;
    if (nextIn < stage.n) next = nextItem(stage.stage, lvl);
    if (!next) {
      const fl = { ...finalLevels, [key]: lvl };
      setFinalLevels(fl);
      nextStageIdx = stageIdx + 1; nextIn = 0;
      if (nextStageIdx < PLAN.length) {
        const ns = PLAN[nextStageIdx].stage;
        nextLvl = ns === 'rc' ? Math.round(((fl.sc ?? 2) + (fl.rs ?? 2)) / 2) : 2;
        next = nextItem(ns, nextLvl);
      }
    }
    setSelected(null);
    if (!next) return finish(r);
    setStageIdx(nextStageIdx); setInStage(nextIn); setLevel(nextLvl); setItem(next);
    shownAt.current = Date.now();
  };

  const finish = async (r: Record<string, { correct: number; total: number }>) => {
    if (!uid) return;
    setSaving(true);
    const totalAnswered = Object.values(r).reduce((s, x) => s + x.total, 0);
    const totalCorrect = Object.values(r).reduce((s, x) => s + x.correct, 0);
    await endSession(sessionId.current, totalAnswered, totalCorrect);
    const ratings = await getRatings();
    const est = overallEstimate(ratings) ?? ratingToScore(1000);
    const avgRating = (ratingOf(ratings, 'sc') * 12 + ratingOf(ratings, 'rs') * 6 + ratingOf(ratings, 'rc') * 5) / 23;
    const typeAcc = Object.entries(r).map(([k, v]) => ({ k, acc: v.correct / v.total }));
    // a sub-skill counts as a strength only if it rose above the neutral starting rating, and never appears on both lists
    const strongSkills = strongestSkills(ratings.filter((r) => r.rating > 1000), 2);
    const strengths = [...typeAcc.filter((t) => t.acc >= 0.67).map((t) => TYPE_LABEL[t.k]), ...strongSkills.map((s) => SKILL_LABEL[s] ?? s)];
    const weakSkills = weakestSkills(ratings.filter((r) => r.rating < 1000), undefined, 2).filter((s) => !strongSkills.includes(s));
    const weaknesses = [...typeAcc.filter((t) => t.acc < 0.5).map((t) => TYPE_LABEL[t.k]), ...weakSkills.map((s) => SKILL_LABEL[s] ?? s)].filter((w) => !strengths.includes(w));
    const result: PlacementResult = {
      taken_at: new Date().toISOString(), estimate: est, byType: r,
      ratings: Object.fromEntries(['sc', 'rs', 'rc', 'vocab'].map((k) => [k, Math.round(ratingOf(ratings, k))])),
      recommendedDifficulty: ratingToDifficulty(avgRating),
      strengths: [...new Set(strengths)], weaknesses: [...new Set(weaknesses)],
    };
    const p = await updateProfile(uid, { placement_done: true, placement_result: result, level_estimate: est, start_difficulty: result.recommendedDifficulty });
    setProfile(p);
    setSaving(false);
    setDone(result);
  };

  if (saving) return <Spinner label="מנתח את התוצאות…" />;
  if (done) return <PlacementReport result={done} target={profile?.target_score ?? 134} minutes={profile?.daily_minutes ?? 45} examDate={profile?.exam_date ?? null} onContinue={() => nav('/')} />;

  if (!started) {
    return (
      <div className="narrow">
        <div className="card fade-in">
          <h1>מבחן מיון</h1>
          <p className="muted">{TOTAL} שאלות בארבעה חלקים: אוצר מילים, השלמת משפטים, ניסוח מחדש והבנת הנקרא. רמת הקושי משתנה לפי התשובות שלכם – אל תדאגו אם שאלות נעשות קשות, זה סימן טוב.</p>
          <div className="alert alert-info mb">במבחן המיון לא מוצגים פתרונות במהלך הדרך, כדי לא להשפיע על ההערכה. כל השאלות ייכנסו להיסטוריה ותוכלו לעבור עליהן אחר כך.</div>
          <Disclaimer />
          <button className="btn btn-primary btn-lg mt" onClick={begin}><Icon name="play" size={18} />בואו נתחיל</button>
        </div>
      </div>
    );
  }

  const stage = PLAN[stageIdx];
  const passage = item?.kind === 'q' && item.q.passage_id ? content.passageById.get(item.q.passage_id) : null;
  return (
    <div className={passage ? 'container' : 'narrow'}>
      <div className="row between mb">
        <div>
          <span className="badge primary">{stage.stage === 'vocab' ? 'אוצר מילים' : TYPE_LABEL[stage.stage]}</span>
          <span className="faint" style={{ marginInlineStart: 8 }}>שאלה {answered + 1} מתוך {TOTAL}</span>
        </div>
        <Link to="/" className="btn btn-ghost btn-sm">יציאה</Link>
      </div>
      <Bar value={answered / TOTAL} />
      <div className="mt">
        {!item ? <Spinner /> : passage ? (
          <div className="reading-layout">
            <div className="card passage-col"><h3 className="en">{passage.title}</h3><div className="passage en">{passage.body}</div></div>
            <div className="card"><QuestionCard q={(item as { q: Question }).q} mode="exam" selected={selected} onSelect={setSelected} revealed={false} showMeta={false} /></div>
          </div>
        ) : item.kind === 'vocab' ? (
          <div className="card">
            <p className="muted">{item.ex.instruction}</p>
            <p className="q-stem en" style={{ fontSize: '1.8rem', fontWeight: 800 }}>{item.ex.prompt}</p>
            <div className="options">
              {item.ex.options.map((o, i) => (
                <button key={i} className={`option${selected === i ? ' selected' : ''}`} style={{ textAlign: 'right' }} onClick={() => setSelected(i)}>
                  <span className="key">{i + 1}</span><span>{o}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="card"><QuestionCard q={item.q} mode="exam" selected={selected} onSelect={setSelected} revealed={false} showMeta={false} /></div>
        )}
      </div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-primary btn-lg" disabled={selected === null} onClick={submit}>{answered + 1 === TOTAL ? 'סיום' : 'הבא'}<Icon name="arrow" size={18} /></button>
      </div>
    </div>
  );
}

export function PlacementReport({ result, target, minutes, examDate, onContinue }: { result: PlacementResult; target: number; minutes: number; examDate: string | null; onContinue: () => void }) {
  const gap = target - result.estimate;
  const weeksLeft = examDate ? Math.max(0, Math.round((new Date(examDate).getTime() - Date.now()) / (7 * 86400000))) : null;
  const rec: string[] = [];
  if (gap > 30) rec.push('הפער ליעד משמעותי: מומלץ להגדיל את זמן הלימוד ל-60 דקות ביום ולהתמקד באוצר מילים אקדמי בשבועות הראשונים.');
  else if (gap > 10) rec.push('אתם בכיוון הנכון. 45–60 דקות ביום עם דגש על הנקודות החלשות יקרבו אתכם ליעד.');
  else rec.push('הרמה שלכם קרובה ליעד. התמקדו במבחני סימולציה ובשאלות ברמת קושי גבוהה כדי לייצב את הביצועים.');
  if ((result.byType.vocab?.correct ?? 0) / Math.max(1, result.byType.vocab?.total ?? 1) < 0.67) rec.push('אוצר המילים הוא המנוף הגדול ביותר שלכם: 20 דקות ביום של חזרה מרווחת ומילים חדשות.');
  if ((result.byType.rs?.correct ?? 0) / Math.max(1, result.byType.rs?.total ?? 1) < 0.5) rec.push('בניסוח מחדש: למדו לפרק משפט לחלקים ולהשוות כל חלק בנפרד – במיוחד שלילה וסיבה-תוצאה.');
  if ((result.byType.rc?.correct ?? 0) / Math.max(1, result.byType.rc?.total ?? 1) < 0.5) rec.push('בהבנת הנקרא: קראו קטע אחד ביום וחפשו את משפט ההוכחה לכל תשובה.');
  if (weeksLeft !== null) rec.push(`נותרו כ-${weeksLeft} שבועות עד המבחן. התוכנית היומית שלכם תתעדכן לפי הקצב וההתקדמות.`);
  return (
    <div className="narrow stack">
      <div className="hero">
        <span className="badge" style={{ background: 'rgba(255,255,255,.18)', color: '#fff' }}>תוצאות מבחן המיון</span>
        <div className="row mt" style={{ gap: 24 }}>
          <Ring value={(result.estimate - 50) / 100} label={<span className="num">{result.estimate}</span>} sub={<span style={{ color: 'rgba(255,255,255,.8)' }}>הערכה פנימית</span>} color="#fff" track="rgba(255,255,255,.2)" />
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2>רמת קושי מומלצת להתחלה: {['', 'בינוני', 'בינוני-מתקדם', 'מתקדם', 'מומחה'][result.recommendedDifficulty]}</h2>
            <p className="muted">יעד: {target} · {gap > 0 ? `פער משוער של כ-${gap} נקודות` : 'ההערכה כבר ביעד – נעבוד על יציבות'}</p>
          </div>
        </div>
      </div>
      <div className="card">
        <h3>ביצועים לפי חלק</h3>
        <div className="stack-sm">
          {Object.entries(result.byType).map(([k, v]) => (
            <div key={k}>
              <div className="row between small"><span>{k === 'vocab' ? 'אוצר מילים' : TYPE_LABEL[k]}</span><span className="num">{v.correct}/{v.total}</span></div>
              <Bar value={v.correct / v.total} tone={v.correct / v.total >= 0.67 ? 'ok' : v.correct / v.total >= 0.4 ? 'warn' : 'bad'} />
            </div>
          ))}
        </div>
      </div>
      <div className="grid g2">
        <div className="card"><h3>חוזקות</h3>{result.strengths.length ? <ul>{result.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="muted">נגלה עוד חוזקות ככל שתתרגלו.</p>}</div>
        <div className="card"><h3>נקודות לשיפור</h3>{result.weaknesses.length ? <ul>{result.weaknesses.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="muted">לא זוהו חולשות בולטות.</p>}</div>
      </div>
      <div className="card">
        <h3>המלצות ולוח זמנים</h3>
        <ul>{rec.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="muted">תוכנית יומית מוצעת ({minutes} דקות): חזרה על מילים · מילים חדשות · השלמת משפטים · ניסוח מחדש · הבנת הנקרא · חזרה על טעויות. התוכנית המלאה מחכה לכם בדשבורד.</p>
      </div>
      <Disclaimer>ההערכה מבוססת על {Object.values(result.byType).reduce((s, x) => s + x.total, 0)} שאלות בלבד ומשמשת לקביעת נקודת ההתחלה. היא אינה ציון אמירנט רשמי, ותתעדכן ככל שתתרגלו.</Disclaimer>
      <button className="btn btn-primary btn-lg" onClick={onContinue}>למעבר לדשבורד ולתוכנית האישית<Icon name="arrow" size={18} /></button>
    </div>
  );
}
