import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { loadSnapshot } from '../lib/snapshot';
import { useAsync } from '../lib/hooks';
import { ratingOf, ratingToScore, SKILL_LABEL, TYPE_LABEL } from '../lib/adaptive';
import { weeklyGoals } from '../lib/planner';
import { Bar, Disclaimer, Empty, ErrorBox, fmtDate, fmtMinutes, pct, Ring, Spinner, Stat } from '../components/ui';
import { Icon } from '../components/Icon';
import type { PlanTask } from '../lib/types';

export const TASK_ICON: Record<string, string> = { vocab_review: 'repeat', vocab_new: 'star', sc: 'pen', rs: 'repeat', rc: 'read', mistakes: 'alert', mock: 'timer' };

export function TaskRow({ t, progress }: { t: PlanTask; progress: number }) {
  const done = progress >= 1;
  return (
    <Link to={t.route} className={`task${done ? ' done' : ''}`} style={{ color: 'inherit', textDecoration: 'none' }}>
      <div className="ico"><Icon name={done ? 'check' : TASK_ICON[t.kind] ?? 'play'} /></div>
      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}><b>{t.title}</b><span className="faint small">{t.minutes} דק׳ · {t.target} {t.unit}</span></div>
        <div className="why">{t.reason}</div>
        <div style={{ marginTop: 6 }}><Bar value={progress} tone={done ? 'ok' : undefined} /></div>
      </div>
      <Icon name="arrow" size={18} />
    </Link>
  );
}

export function Dashboard() {
  const { profile } = useAuth();
  const { content, error: cErr, reload: cReload } = useContent();
  const { data: s, error, reload } = useAsync(async () => (profile && content ? loadSnapshot(profile, content) : null), [profile, content]);
  if (profile && !profile.placement_done && !profile.plan_prefs?.skipped_placement) return <Navigate to="/onboarding" replace />;
  if (cErr) return <ErrorBox error={cErr} onRetry={cReload} />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!s || !profile || !content) return <Spinner label="מכין את התוכנית שלכם…" />;

  const total = s.plan.tasks.reduce((a, t) => a + t.minutes, 0);
  const doneMin = s.plan.tasks.reduce((a, t) => a + t.minutes * (s.planProgress[t.id] ?? 0), 0);
  const dayPct = total ? doneMin / total : 0;
  const nextTask = s.plan.tasks.find((t) => (s.planProgress[t.id] ?? 0) < 1);
  const continueTo = !profile.placement_done ? '/placement' : nextTask?.route ?? '/practice/sc';
  const continueLabel = !profile.placement_done ? 'מבחן מיון' : nextTask?.title ?? 'תרגול נוסף';

  const weekStart = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const week = s.progress.filter((p) => p.day >= weekStart);
  const goals = weeklyGoals(profile.daily_minutes, profile.study_days);
  const weekMin = week.reduce((a, p) => a + p.study_seconds, 0) / 60;
  const weekQ = week.reduce((a, p) => a + p.questions, 0);
  const weekNew = week.reduce((a, p) => a + p.new_words, 0);
  const totalSec = s.progress.reduce((a, p) => a + p.study_seconds, 0);
  const known = s.cards.filter((c) => c.status === 'known' || c.interval_days >= 7).length;
  const recentMocks = s.attempts.filter((a) => a.status === 'completed').slice(0, 3);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const accByType = (t: string) => {
    const xs = s.recent.filter((a) => a.qtype === t);
    return xs.length ? xs.filter((a) => a.is_correct).length / xs.length : null;
  };
  const vocabAcc = (() => { const t = s.cards.reduce((a, c) => a + c.correct_count + c.wrong_count, 0); return t ? s.cards.reduce((a, c) => a + c.correct_count, 0) / t : null; })();

  return (
    <div className="container stack">
      <section className="hero fade-in">
        <div className="row between" style={{ alignItems: 'flex-start', gap: 24, position: 'relative', zIndex: 1 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <p className="muted" style={{ margin: 0 }}>{hello}, {profile.display_name ?? ''} 👋</p>
            <h1 style={{ color: '#fff', marginTop: 4 }}>{dayPct >= 1 ? 'השלמתם את התוכנית להיום!' : nextTask ? `הצעד הבא: ${nextTask.title}` : 'מוכנים ללמוד?'}</h1>
            <p className="muted" style={{ maxWidth: 560 }}>{s.plan.focus.message}</p>
            <div className="row mt">
              <Link to={continueTo} className="btn btn-white btn-lg"><Icon name="play" size={18} />המשך ללמוד – {continueLabel}</Link>
              {s.streak > 0 && <span className="badge" style={{ background: 'rgba(255,255,255,.18)', color: '#fff', padding: '6px 12px' }}><Icon name="fire" size={16} /> {s.streak === 1 ? 'יום ראשון ברצף' : `רצף של ${s.streak} ימים`}</span>}
            </div>
          </div>
          <div className="row" style={{ gap: 20 }}>
            <Ring value={dayPct} label={<span className="num">{Math.round(dayPct * 100)}%</span>} sub={<span style={{ color: 'rgba(255,255,255,.85)' }}>מהיום</span>} color="#fff" track="rgba(255,255,255,.22)" />
          </div>
        </div>
      </section>

      {!profile.placement_done && (
        <div className="alert alert-info row between"><span>עוד לא עשיתם מבחן מיון. 15 דקות שיתאימו את התוכנית בדיוק לרמה שלכם.</span><Link to="/placement" className="btn btn-primary btn-sm">למבחן המיון</Link></div>
      )}

      <div className="grid g4">
        <Stat icon="target" label="רמה משוערת" value={s.estimate ?? '—'} sub={`יעד: ${profile.target_score} · הערכה פנימית`} />
        <Stat icon="shield" label="מוכנות למבחן" value={`${s.readiness.percent}%`} sub={s.readiness.ready ? 'כל הקריטריונים מתקיימים' : 'לפי 6 קריטריונים'} />
        <Stat icon="cards" label="מילים שנלמדו" value={s.cards.length} sub={`${known} מבוססות · ${s.dueWords} לחזרה היום`} />
        <Stat icon="timer" label="זמן לימוד כולל" value={fmtMinutes(totalSec)} sub={s.streak === 1 ? 'יום אחד ברצף' : `${s.streak} ימי רצף`} />
      </div>

      <div className="grid g2 g-main">
        <div className="card">
          <div className="card-head"><h2>התוכנית להיום</h2><Link to="/plan" className="small">לתוכנית המלאה</Link></div>
          {s.plan.tasks.length ? s.plan.tasks.map((t) => <TaskRow key={t.id} t={t} progress={s.planProgress[t.id] ?? 0} />) : <Empty title="אין משימות להיום" />}
        </div>
        <div className="stack">
          <div className="card">
            <div className="card-head"><h3>השבוע</h3><span className="faint small">7 ימים אחרונים</span></div>
            <div className="stack-sm">
              <div><div className="row between small"><span>דקות לימוד</span><span className="num">{Math.round(weekMin)}/{goals.minutes}</span></div><Bar value={weekMin / goals.minutes} /></div>
              <div><div className="row between small"><span>שאלות</span><span className="num">{weekQ}/{goals.questions}</span></div><Bar value={weekQ / goals.questions} tone="accent" /></div>
              <div><div className="row between small"><span>מילים חדשות</span><span className="num">{weekNew}/{goals.newWords}</span></div><Bar value={weekNew / goals.newWords} tone="ok" /></div>
            </div>
          </div>
          <div className="card">
            <h3>דיוק לפי תחום (30 יום)</h3>
            <div className="stack-sm">
              {(['sc', 'rs', 'rc'] as const).map((t) => (
                <div key={t}><div className="row between small"><span>{TYPE_LABEL[t]}</span><span className="num">{pct(accByType(t))} · הערכה {ratingToScore(ratingOf(s.ratings, t))}</span></div><Bar value={accByType(t) ?? 0} tone={(accByType(t) ?? 0) >= 0.75 ? 'ok' : 'warn'} /></div>
              ))}
              <div><div className="row between small"><span>אוצר מילים</span><span className="num">{pct(vocabAcc)}</span></div><Bar value={vocabAcc ?? 0} tone="accent" /></div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid g3">
        <div className="card">
          <h3>נקודות לשיפור</h3>
          {s.weak.length ? (
            <div className="stack-sm">
              {s.weak.map((w) => {
                const t = s.ratings.find((r) => r.skill.endsWith(':' + w))?.skill.split(':')[0] ?? 'sc';
                return <Link key={w} className="row between list-item" to={t === 'rc' ? '/reading' : `/practice/${t}?skill=${w}&autostart=1`} style={{ color: 'inherit' }}><span>{SKILL_LABEL[w] ?? w}</span><span className="badge primary">תרגול ממוקד</span></Link>;
              })}
            </div>
          ) : <p className="muted small">אחרי כמה עשרות שאלות נזהה את נקודות החולשה שלכם ונתרגל אותן בכוונה.</p>}
          {s.openMistakes > 0 && <Link className="btn btn-secondary btn-sm mt-sm" to="/mistakes">{s.openMistakes} טעויות פתוחות</Link>}
        </div>
        <div className="card">
          <h3>מבחנים אחרונים</h3>
          {recentMocks.length ? recentMocks.map((a) => (
            <Link key={a.id} to={`/exams/result/${a.id}`} className="list-item row between" style={{ color: 'inherit' }}>
              <span className="small">{content.exams.find((e) => e.id === a.exam_id)?.title}<div className="faint">{fmtDate(a.finished_at!)}</div></span>
              <span className="num"><b>{a.correct}/{a.total}</b> · {a.est_score}</span>
            </Link>
          )) : <><p className="muted small">עוד לא עשיתם מבחן סימולציה.</p><Link to="/exams" className="btn btn-secondary btn-sm">למבחנים</Link></>}
        </div>
        <div className="card">
          <h3>מוכנות</h3>
          <div className="stack-sm">
            {s.readiness.criteria.map((c) => (
              <div key={c.key} className="row small" style={{ gap: 8, flexWrap: 'nowrap' }}>
                <span className={`badge ${c.met ? 'ok' : ''}`} style={{ minWidth: 24, justifyContent: 'center' }}>{c.met ? '✓' : '·'}</span>
                <span style={{ flex: 1 }}>{c.label}</span><span className="num faint">{c.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Disclaimer />
    </div>
  );
}
