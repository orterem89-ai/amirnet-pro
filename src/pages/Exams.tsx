import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { createAttempt, getAnswers, getAttempt, getAttempts, recordAnswer, saveReadiness, todayLocal, updateAttempt } from '../lib/api';
import { computeReadiness, scoreExam } from '../lib/readiness';
import { SKILL_LABEL, TYPE_LABEL } from '../lib/adaptive';
import type { ExamAttempt, MockExam } from '../lib/types';
import { QuestionCard, Explanation, Stem } from '../components/QuestionCard';
import { Bar, Disclaimer, Empty, ErrorBox, fmtClock, fmtDate, fmtMinutes, PageHead, pct, Ring, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { useAsync, useTick } from '../lib/hooks';

export function ExamList() {
  const { content } = useContent();
  const nav = useNavigate();
  const { data: attempts, error, loading } = useAsync(getAttempts, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!content || loading || !attempts) return <Spinner />;
  const inProgress = attempts.find((a) => a.status === 'in_progress');
  const start = async (exam: MockExam) => {
    setBusy(exam.id); setErr(null);
    try { const a = await createAttempt(exam.id); nav(`/exams/run/${a.id}`); } catch (e) { setErr((e as Error).message); setBusy(null); }
  };
  const row = (exam: MockExam) => {
    const done = attempts.filter((a) => a.exam_id === exam.id && a.status === 'completed');
    const best = done.reduce<ExamAttempt | null>((b, a) => (!b || (a.est_score ?? 0) > (b.est_score ?? 0) ? a : b), null);
    const qn = exam.sections.reduce((s, x) => s + x.question_ids.length, 0);
    const mins = exam.sections.reduce((s, x) => s + x.minutes, 0);
    return (
      <div className="card stack-sm" key={exam.id}>
        <div className="row between"><h3 style={{ margin: 0 }}>{exam.title}</h3>{done.length ? <span className="badge ok">הושלם {done.length}×</span> : <span className="badge primary">חדש</span>}</div>
        <span className="faint">{exam.sections.length} פרקים · {qn} שאלות · {mins} דקות</span>
        {best && <span className="small">תוצאה: <b className="num">{best.correct}/{best.total}</b> · הערכה פנימית <b className="num">{best.est_score}</b></span>}
        <div className="row">
          <button className="btn btn-primary" disabled={!!busy || !!inProgress} onClick={() => start(exam)}>{busy === exam.id ? 'פותח…' : done.length ? 'לנסות שוב' : 'התחלת מבחן'}</button>
          {best && <Link className="btn btn-ghost" to={`/exams/result/${best.id}`}>לתוצאות</Link>}
        </div>
      </div>
    );
  };
  const full = content.exams.filter((e) => e.kind === 'full');
  const short = content.exams.filter((e) => e.kind === 'short');
  return (
    <div className="container">
      <PageHead title="מבחני סימולציה" sub="מבחנים בתנאי אמת, על שאלות שלא מופיעות בתרגול הרגיל – כדי למדוד ידע אמיתי ולא זיכרון של תשובות." />
      {inProgress && <div className="alert alert-warn mb row between"><span>יש לכם מבחן שלא הסתיים.</span><Link className="btn btn-sm btn-primary" to={`/exams/run/${inProgress.id}`}>להמשך המבחן</Link></div>}
      {err && <ErrorBox error={err} />}
      <div className="card mb">
        <h3>איך בנויים המבחנים</h3>
        <ul className="small" style={{ margin: 0 }}>
          <li><b>לפי ההנחיות הרשמיות של מאל"ו:</b> לכל פרק זמן נפרד (השלמת משפטים – 4 שאלות ב-4 דקות; ניסוח מחדש – 3 שאלות ב-6 דקות; הבנת הנקרא – 5 שאלות ב-15 דקות). בתוך פרק אפשר לעבור בין שאלות ולשנות תשובות; אחרי שזמן הפרק נגמר עוברים אוטומטית לפרק הבא ואי אפשר לחזור. זמן שנחסך לא עובר לפרק הבא. תשובה ריקה נחשבת שגויה – כדאי לנחש.</li>
          <li><b>הערכה/קירוב שלנו:</b> סדר הפרקים ועליית הקושי בתוך המבחן. המבחן האמיתי מותאם (אדפטיבי) בין פרקים, וכולל גם פרקים ניסיוניים שאינם מופיעים כאן.</li>
          <li>כל השאלות מקוריות ונכתבו לתרגול – אינן שאלות רשמיות של מאל"ו. <Link to="/exam-info">עוד על המבחן</Link></li>
        </ul>
      </div>
      <h2>מבחנים מלאים</h2>
      <div className="grid g3 mb">{full.map(row)}</div>
      {!full.length && <Empty title="אין עדיין מבחנים מלאים" />}
      <h2>מבחנים קצרים</h2>
      <div className="grid g3">{short.map(row)}</div>
    </div>
  );
}

export function ExamRun() {
  const { attemptId } = useParams();
  const { uid, profile } = useAuth();
  const { content } = useContent();
  const nav = useNavigate();
  const [att, setAtt] = useState<ExamAttempt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qIdx, setQIdx] = useState(0);
  const [started, setStarted] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const finishing = useRef(false);
  const advancing = useRef(false);
  const saveTimer = useRef<number | null>(null);
  useTick(500);

  useEffect(() => {
    if (!attemptId) return;
    getAttempt(attemptId).then((a) => {
      if (!a) return setError('המבחן לא נמצא');
      if (a.status === 'completed') return nav(`/exams/result/${a.id}`, { replace: true });
      setAtt(a);
      // resuming an exam that was already running: don't show the intro again
      if (Object.keys(a.answers).length || a.current_section > 0 || Date.now() - new Date(a.started_at).getTime() > 60000) setStarted(true);
    }).catch((e) => setError(e.message));
  }, [attemptId, nav]);

  const exam = att && content ? content.exams.find((e) => e.id === att.exam_id) : undefined;

  const finish = useCallback(async (a: ExamAttempt, sectionSeconds: number[]) => {
    if (finishing.current || !exam || !content || !uid) return;
    finishing.current = true;
    const { correct, total, results, est } = scoreExam(exam, content.questionById, a.answers);
    const now = new Date();
    for (const sec of exam.sections) for (const id of sec.question_ids) {
      const q = content.questionById.get(id);
      if (!q) continue;
      const sel = a.answers[id];
      await recordAnswer(uid, { item_kind: 'question', question_id: id, qtype: q.type, selected: sel ?? null, is_correct: sel === q.correct, mode: 'exam', activity: 'exam', exam_attempt_id: a.id, response_ms: null });
    }
    await updateAttempt(a.id, {
      status: 'completed', finished_at: now.toISOString(), results, correct, total, est_score: est, section_seconds: sectionSeconds,
      duration_sec: Math.round(sectionSeconds.reduce((s, x) => s + x, 0)), answers: a.answers,
    });
    // readiness snapshot for the history chart
    try {
      const [attempts, answers] = await Promise.all([getAttempts(), getAnswers(new Date(Date.now() - 30 * 86400000).toISOString(), 'question')]);
      const r = computeReadiness({ target: profile?.target_score ?? 134, attempts, fullExamIds: new Set(content.exams.filter((e) => e.kind === 'full').map((e) => e.id)), answers });
      await saveReadiness(todayLocal(), r.percent, r.estScore, { criteria: r.criteria.map((c) => ({ k: c.key, met: c.met })) });
    } catch { /* snapshot is best effort */ }
    nav(`/exams/result/${a.id}`, { replace: true });
  }, [exam, content, uid, nav, profile?.target_score]);

  // timer: when a section's time is up → next section automatically (no going back)
  const section = exam?.sections[att?.current_section ?? 0];
  const elapsed = att ? (Date.now() - new Date(att.section_started_at).getTime()) / 1000 : 0;
  const remaining = section ? section.minutes * 60 - elapsed : 0;

  const goNextSection = useCallback(async (timeUp: boolean) => {
    if (!att || !exam || advancing.current) return;
    advancing.current = true;
    const used = Math.min(section!.minutes * 60, (Date.now() - new Date(att.section_started_at).getTime()) / 1000);
    const secs = [...(att.section_seconds ?? [])];
    secs[att.current_section] = Math.round(used);
    if (att.current_section + 1 >= exam.sections.length) { await finish(att, secs); advancing.current = false; return; }
    // a section whose time ran out while the student was away ends at its deadline, not "now"
    const nextStart = timeUp ? new Date(new Date(att.section_started_at).getTime() + section!.minutes * 60000) : new Date();
    const patch = { current_section: att.current_section + 1, section_started_at: nextStart.toISOString(), section_seconds: secs, answers: att.answers };
    await updateAttempt(att.id, patch);
    setAtt({ ...att, ...patch });
    setQIdx(0); setConfirmEnd(false);
    advancing.current = false;
  }, [att, exam, section, finish]);

  useEffect(() => {
    if (started && att && section && remaining <= 0 && !finishing.current) goNextSection(true);
  });

  const setAnswer = (qid: string, i: number) => {
    if (!att) return;
    const next = { ...att, answers: { ...att.answers, [qid]: i } };
    setAtt(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => updateAttempt(att.id, { answers: next.answers }).catch(() => {}), 400);
  };
  const toggleFlag = (qid: string) => {
    if (!att) return;
    const flagged = att.flagged.includes(qid) ? att.flagged.filter((x) => x !== qid) : [...att.flagged, qid];
    setAtt({ ...att, flagged });
    updateAttempt(att.id, { flagged }).catch(() => {});
  };

  if (error) return <ErrorBox error={error} />;
  if (!att || !content) return <Spinner />;
  if (!exam || !section) return <Empty title="המבחן אינו זמין" />;

  if (!started) {
    const qn = exam.sections.reduce((s, x) => s + x.question_ids.length, 0);
    return (
      <div className="narrow">
        <div className="card stack">
          <h1>{exam.title}</h1>
          <p className="muted">{exam.sections.length} פרקים · {qn} שאלות · {exam.sections.reduce((s, x) => s + x.minutes, 0)} דקות</p>
          <ol className="small">{exam.sections.map((s, i) => <li key={i}>{s.title} – {s.question_ids.length} שאלות, {s.minutes} דקות</li>)}</ol>
          <div className="alert alert-info small">
            <b>כללי המבחן:</b> לכל פרק טיימר משלו. בתוך הפרק אפשר לעבור בין שאלות, לסמן שאלות לחזרה ולשנות תשובות. בסיום הזמן עוברים אוטומטית לפרק הבא – ואי אפשר לחזור. אין רמזים ואין משוב עד הסוף. שאלה ללא תשובה נחשבת שגויה, לכן כדאי לנחש.
          </div>
          <p className="faint small">רענון הדף או סגירתו לא יעצרו את הטיימר – אפשר לחזור ולהמשיך מאותה נקודה.</p>
          <button className="btn btn-primary btn-lg" onClick={async () => {
            const now = new Date().toISOString();
            await updateAttempt(att.id, { started_at: now, section_started_at: now });
            setAtt({ ...att, started_at: now, section_started_at: now });
            setStarted(true);
          }}><Icon name="play" size={18} />התחלת המבחן</button>
        </div>
      </div>
    );
  }

  const qs = section.question_ids.map((id) => content.questionById.get(id)).filter((q): q is NonNullable<typeof q> => !!q);
  const q = qs[Math.min(qIdx, qs.length - 1)];
  const passage = section.passage_id ? content.passageById.get(section.passage_id) : null;
  const unanswered = qs.filter((x) => att.answers[x.id] === undefined).length;
  const card = (
    <div className="card">
      <QuestionCard q={q} mode="exam" number={`${qIdx + 1}/${qs.length}`} selected={att.answers[q.id] ?? null} revealed={false} onSelect={(i) => setAnswer(q.id, i)} />
      <div className="row mt between">
        <button className="btn btn-ghost" disabled={qIdx === 0} onClick={() => setQIdx(qIdx - 1)}><Icon name="arrowNext" size={18} />הקודמת</button>
        <button className={`btn btn-sm ${att.flagged.includes(q.id) ? 'btn-secondary' : 'btn-ghost'}`} onClick={() => toggleFlag(q.id)} aria-pressed={att.flagged.includes(q.id)}><Icon name="flag" size={16} />{att.flagged.includes(q.id) ? 'מסומנת' : 'סימון לחזרה'}</button>
        {qIdx < qs.length - 1 ? <button className="btn btn-primary" onClick={() => setQIdx(qIdx + 1)}>הבאה<Icon name="arrow" size={18} /></button>
          : <button className="btn btn-primary" onClick={() => setConfirmEnd(true)}>סיום הפרק</button>}
      </div>
      {confirmEnd && (
        <div className="alert alert-warn mt" role="alertdialog" aria-label="אישור סיום פרק">
          <p style={{ margin: '0 0 8px' }}>{unanswered ? `נותרו ${unanswered} שאלות ללא תשובה (ייחשבו שגויות). ` : ''}אחרי סיום הפרק לא ניתן לחזור אליו. {att.current_section + 1 === exam.sections.length ? 'זה הפרק האחרון – המבחן יוגש.' : ''}</p>
          <div className="row"><button className="btn btn-primary btn-sm" onClick={() => goNextSection(false)}>כן, לסיים</button><button className="btn btn-ghost btn-sm" onClick={() => setConfirmEnd(false)}>ביטול</button></div>
        </div>
      )}
    </div>
  );

  return (
    <div className={passage ? 'container' : 'narrow'}>
      <div className="exam-bar">
        <div><span className="badge primary">פרק {att.current_section + 1}/{exam.sections.length}</span> <span className="small">{section.title}</span></div>
        <span className={`timer${remaining < 30 ? ' low' : ''}`} role="timer" aria-label="זמן שנותר בפרק">{fmtClock(remaining)}</span>
        <div className="qnav" aria-label="ניווט בין שאלות בפרק">
          {qs.map((x, k) => <button key={x.id} className={`${att.answers[x.id] !== undefined ? 'answered' : ''} ${k === qIdx ? 'current' : ''} ${att.flagged.includes(x.id) ? 'flagged' : ''}`} onClick={() => setQIdx(k)} aria-label={`שאלה ${k + 1}`}>{k + 1}</button>)}
        </div>
      </div>
      {passage ? (
        <div className="reading-layout">
          <div className="card passage-col"><h3 className="en">{passage.title}</h3><div className="passage en">{passage.body}</div></div>
          {card}
        </div>
      ) : card}
    </div>
  );
}

export function ExamResult() {
  const { attemptId } = useParams();
  const { content } = useContent();
  const { profile } = useAuth();
  const { data, error } = useAsync(async () => {
    const [att, attempts, answers] = await Promise.all([getAttempt(attemptId!), getAttempts(), getAnswers(new Date(Date.now() - 30 * 86400000).toISOString(), 'question')]);
    return { att, attempts, answers };
  }, [attemptId]);
  const [open, setOpen] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!content || !data) return <Spinner />;
  const { att, attempts, answers } = data;
  if (!att || att.status !== 'completed' || !att.results) return <Empty title="התוצאות אינן זמינות" />;
  const exam = content.exams.find((e) => e.id === att.exam_id)!;
  const r = att.results;
  const target = profile?.target_score ?? 134;
  const readiness = computeReadiness({ target, attempts, fullExamIds: new Set(content.exams.filter((e) => e.kind === 'full').map((e) => e.id)), answers });
  const acc = (att.correct ?? 0) / Math.max(1, att.total ?? 1);
  return (
    <div className="container stack">
      <div className="hero">
        <span className="badge" style={{ background: 'rgba(255,255,255,.18)', color: '#fff' }}>{exam.title} · {fmtDate(att.finished_at!)}</span>
        <div className="row mt" style={{ gap: 28 }}>
          <Ring value={acc} label={<span className="num">{att.correct}/{att.total}</span>} sub={<span style={{ color: 'rgba(255,255,255,.85)' }}>{pct(acc)} דיוק</span>} color="#fff" track="rgba(255,255,255,.2)" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="faint">הערכה פנימית (משוקללת לפי קושי)</div>
            <div style={{ fontSize: '2.6rem', fontWeight: 850 }} className="num">{att.est_score}</div>
            <div className="muted small">זמן: {fmtMinutes(att.duration_sec ?? 0)} · {r.unanswered ? `${r.unanswered} ללא תשובה` : 'ענית על כל השאלות'}</div>
          </div>
        </div>
      </div>
      <Disclaimer>ההערכה היא קירוב פנימי: 50 + 100 × אחוז הדיוק המשוקלל לפי רמת הקושי של השאלות. זו אינה נוסחת הציינון של מאל"ו (שאינה מפורסמת) ואינה ציון אמירנט רשמי. מבחן בודד אינו מעיד על מוכנות.</Disclaimer>
      <div className="grid g2">
        <div className="card">
          <h3>ביצועים לפי סוג שאלה</h3>
          <div className="stack-sm">
            {Object.entries(r.byType).map(([k, v]) => (
              <div key={k}><div className="row between small"><span>{TYPE_LABEL[k]}</span><span className="num">{v.correct}/{v.total} · {pct(v.correct / v.total)}</span></div><Bar value={v.correct / v.total} tone={v.correct / v.total >= 0.75 ? 'ok' : v.correct / v.total >= 0.5 ? 'warn' : 'bad'} /></div>
            ))}
          </div>
          <h3 className="mt">לפי רמת קושי</h3>
          <div className="stack-sm">
            {Object.entries(r.byDifficulty).sort().map(([k, v]) => (
              <div key={k}><div className="row between small"><span>{['', 'בינוני', 'בינוני-מתקדם', 'מתקדם', 'מומחה'][Number(k)]}</span><span className="num">{v.correct}/{v.total}</span></div><Bar value={v.correct / v.total} tone="accent" /></div>
            ))}
          </div>
          {att.section_seconds?.length > 0 && (
            <>
              <h3 className="mt">זמן לפי פרק</h3>
              <table className="table"><tbody>{exam.sections.map((s, i) => <tr key={i}><td>{i + 1}. {s.title}</td><td className="num">{fmtClock(att.section_seconds[i] ?? 0)} / {s.minutes}:00</td></tr>)}</tbody></table>
            </>
          )}
        </div>
        <div className="stack">
          <div className="card">
            <h3>חוזקות</h3>
            {r.strongest.length ? <ul>{r.strongest.map((s) => <li key={s}>{TYPE_LABEL[s.split(':')[0]]} – {SKILL_LABEL[s.split(':')[1]]}</li>)}</ul> : <p className="muted small">עדיין אין מיומנות עם 75% ומעלה במבחן הזה.</p>}
            <h3>חולשות</h3>
            {r.weakest.length ? <ul>{r.weakest.map((s) => <li key={s}>{TYPE_LABEL[s.split(':')[0]]} – {SKILL_LABEL[s.split(':')[1]]}</li>)}</ul> : <p className="muted small">לא זוהו חולשות במבחן הזה.</p>}
          </div>
          <div className="card">
            <h3>מה עכשיו?</h3>
            <ul>{r.recommendations.map((x) => <li key={x}>{x}</li>)}</ul>
            <div className="row"><Link className="btn btn-primary btn-sm" to="/mistakes">חזרה על הטעויות</Link><Link className="btn btn-secondary btn-sm" to="/plan">לתוכנית היומית</Link></div>
          </div>
          <div className="card">
            <div className="row between"><h3 style={{ margin: 0 }}>מוכנות למבחן</h3><span className={`badge ${readiness.ready ? 'ok' : 'warn'}`}>{readiness.percent}%</span></div>
            <p className="small muted mt-sm">{readiness.message}</p>
            <Link to="/stats" className="small">פירוט הקריטריונים</Link>
          </div>
        </div>
      </div>
      <div className="card">
        <h3>סקירת כל השאלות</h3>
        {exam.sections.map((s, si) => (
          <div key={si} className="mt-sm">
            <div className="faint">{si + 1}. {s.title}</div>
            <div className="list">
              {s.question_ids.map((id) => {
                const q = content.questionById.get(id);
                if (!q) return null;
                const sel = att.answers[id];
                const ok = sel === q.correct;
                return (
                  <div key={id}>
                    <button className="list-item" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'start' }} onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
                      <span className={`badge ${ok ? 'ok' : 'bad'}`}>{ok ? '✓' : sel === undefined ? '—' : '✗'}</span>
                      <span className="en small" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.stem}</span>
                    </button>
                    {open === id && <div style={{ padding: '0 4px 12px' }}><Stem q={q} /><Explanation q={q} selected={sel ?? null} /></div>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
