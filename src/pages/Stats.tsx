import { useMemo, useState, type ReactNode } from 'react';
import { Bar as RBar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { getAnswers, getAttempts, getDailyProgress, getReadinessHistory } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { CATEGORY_LABEL, SKILL_CATEGORY, TYPE_LABEL } from '../lib/adaptive';
import { computeReadiness } from '../lib/readiness';
import { Disclaimer, Empty, ErrorBox, fmtDate, fmtMinutes, PageHead, pct, Spinner, Stat } from '../components/ui';
import type { AnswerRow } from '../lib/types';

type Period = 'day' | 'week' | 'month';
const SERIES: Record<string, string> = { sc: 'var(--series-1)', rs: 'var(--series-2)', rc: 'var(--series-3)' };

function bucketKey(day: string, p: Period): string {
  if (p === 'day') return day;
  if (p === 'month') return day.slice(0, 7);
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - d.getUTCDay()); // week starts Sunday
  return d.toISOString().slice(0, 10);
}
function buckets(p: Period): string[] {
  const n = p === 'day' ? 14 : p === 'week' ? 12 : 6;
  const out: string[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now);
    if (p === 'day') d.setDate(d.getDate() - i);
    else if (p === 'week') d.setDate(d.getDate() - i * 7);
    else d.setMonth(d.getMonth() - i, 15);
    out.push(bucketKey(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(d), p));
  }
  return [...new Set(out)];
}
const label = (k: string, p: Period) => (p === 'month' ? k.slice(5, 7) + '/' + k.slice(2, 4) : k.slice(8, 10) + '/' + k.slice(5, 7));
const localDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(iso));

function ChartCard({ title, sub, legend, table, children, empty }: { title: string; sub?: string; legend?: { name: string; color: string }[]; table: { head: string[]; rows: (string | number)[][] }; children: ReactNode; empty?: boolean }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className="card">
      <div className="card-head">
        <div><h3>{title}</h3>{sub && <span className="faint small">{sub}</span>}</div>
        <button className="btn btn-ghost btn-sm" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>{asTable ? 'תרשים' : 'טבלה'}</button>
      </div>
      {legend && legend.length > 1 && !asTable && <div className="legend mb">{legend.map((l) => <span key={l.name}><i style={{ background: l.color }} />{l.name}</span>)}</div>}
      {empty ? <Empty title="אין עדיין נתונים לתקופה הזו" /> : asTable ? (
        <div className="table-wrap"><table className="table"><thead><tr>{table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>)}</tbody></table></div>
      ) : <div className="chart-box">{children}</div>}
    </div>
  );
}

const axisProps = { stroke: 'var(--axis)', tick: { fill: 'var(--axis)', fontSize: 12 }, tickLine: false, axisLine: { stroke: 'var(--grid)' } };
const tip = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, direction: 'rtl' as const, textAlign: 'right' as const }, labelStyle: { color: 'var(--text-2)' }, itemStyle: { color: 'var(--text)' }, cursor: { stroke: 'var(--border-strong)', fill: 'var(--bg-2)' } };

export function Stats() {
  const { profile } = useAuth();
  const { content } = useContent();
  const [period, setPeriod] = useState<Period>('week');
  const since = new Date(Date.now() - 200 * 86400000).toISOString();
  const { data, error } = useAsync(async () => {
    const [answers, progress, attempts, readiness] = await Promise.all([getAnswers(since), getDailyProgress(since.slice(0, 10)), getAttempts(), getReadinessHistory()]);
    return { answers, progress, attempts, readiness };
  }, []);

  const derived = useMemo(() => {
    if (!data) return null;
    const keys = buckets(period);
    const qa = data.answers.filter((a) => a.item_kind === 'question');
    const va = data.answers.filter((a) => a.item_kind === 'vocab');
    const time = keys.map((k) => ({ k, label: label(k, period), minutes: Math.round(data.progress.filter((p) => bucketKey(p.day, period) === k).reduce((s, p) => s + p.study_seconds, 0) / 60), questions: data.progress.filter((p) => bucketKey(p.day, period) === k).reduce((s, p) => s + p.questions, 0) }));
    const acc = keys.map((k) => {
      const row: Record<string, number | string | null> = { k, label: label(k, period) };
      for (const t of ['sc', 'rs', 'rc']) {
        const xs = qa.filter((a) => a.qtype === t && bucketKey(localDay(a.created_at), period) === k);
        row[t] = xs.length >= 3 ? Math.round((xs.filter((a) => a.is_correct).length / xs.length) * 100) : null;
      }
      return row;
    });
    const longTerm = va.filter((a) => Number((a.meta as { interval_before?: number })?.interval_before ?? 0) >= 3);
    const retention = keys.map((k) => {
      const xs = longTerm.filter((a) => bucketKey(localDay(a.created_at), period) === k);
      return { k, label: label(k, period), retention: xs.length >= 3 ? Math.round((xs.filter((a) => a.is_correct).length / xs.length) * 100) : null, n: xs.length };
    });
    const rt = (t: string) => { const xs = qa.filter((a) => a.qtype === t && a.response_ms && a.mode !== 'exam'); return xs.length ? xs.reduce((s, a) => s + (a.response_ms ?? 0), 0) / xs.length / 1000 : null; };
    // improvement by category: first half vs second half of the student's answers
    const sorted = [...qa].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const half = Math.floor(sorted.length / 2);
    const catAcc = (xs: AnswerRow[], c: string) => { const ys = xs.filter((a) => (SKILL_CATEGORY[a.skill ?? ''] ?? 'grammar') === c); return ys.length >= 3 ? ys.filter((a) => a.is_correct).length / ys.length : null; };
    const improvement = Object.keys(CATEGORY_LABEL).map((c) => ({ c, before: catAcc(sorted.slice(0, half), c), after: catAcc(sorted.slice(half), c) }));
    const completed = data.attempts.filter((a) => a.status === 'completed').reverse();
    const mocks = completed.map((a, i) => ({ i: i + 1, label: fmtDate(a.finished_at!), est: a.est_score, acc: Math.round(((a.correct ?? 0) / Math.max(1, a.total ?? 1)) * 100), title: content?.exams.find((e) => e.id === a.exam_id)?.title ?? a.exam_id }));
    return { time, acc, retention, rt, improvement, mocks, longTerm, qa, va, completed };
  }, [data, period, content]);

  if (error) return <ErrorBox error={error} />;
  if (!data || !derived || !content || !profile) return <Spinner />;
  const { time, acc, retention, rt, improvement, mocks, longTerm, qa, va, completed } = derived;
  const readiness = computeReadiness({ target: profile.target_score, attempts: [...completed].reverse(), fullExamIds: new Set(content.exams.filter((e) => e.kind === 'full').map((e) => e.id)), answers: qa.filter((a) => a.created_at >= new Date(Date.now() - 30 * 86400000).toISOString()) });
  const totalSec = data.progress.reduce((s, p) => s + p.study_seconds, 0);
  const ltRet = longTerm.length ? longTerm.filter((a) => a.is_correct).length / longTerm.length : null;

  return (
    <div className="container stack">
      <PageHead title="סטטיסטיקה והתקדמות" sub="כל הנתונים מחושבים מהפעילות השמורה שלכם."
        actions={<div className="seg" role="group" aria-label="תקופה"><button aria-pressed={period === 'day'} onClick={() => setPeriod('day')}>יומי</button><button aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>שבועי</button><button aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>חודשי</button></div>} />
      <div className="grid g4">
        <Stat label="זמן לימוד כולל" value={fmtMinutes(totalSec)} icon="timer" />
        <Stat label="שאלות שנענו" value={qa.length} sub={`דיוק ${pct(qa.length ? qa.filter((a) => a.is_correct).length / qa.length : null)}`} icon="pen" />
        <Stat label="שימור לטווח ארוך" value={pct(ltRet)} sub={`חזרות על מילים אחרי 3+ ימים (${longTerm.length})`} icon="cards" />
        <Stat label="מבחני סימולציה" value={completed.length} icon="timer" />
      </div>
      <div className="grid g3">
        {(['sc', 'rs', 'rc'] as const).map((t) => <Stat key={t} label={`זמן תגובה ממוצע · ${TYPE_LABEL[t]}`} value={rt(t) ? `${rt(t)!.toFixed(1)}s` : '—'} sub="במצב למידה" />)}
      </div>

      <div className="grid g2">
        <ChartCard title="זמן לימוד" sub="דקות" table={{ head: ['תקופה', 'דקות', 'שאלות'], rows: time.map((r) => [r.label, r.minutes, r.questions]) }} empty={time.every((r) => !r.minutes && !r.questions)}>
          <ResponsiveContainer><BarChart data={time} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey="label" {...axisProps} /><YAxis {...axisProps} allowDecimals={false} />
            <Tooltip {...tip} formatter={(v) => [`${v} דק׳`, 'זמן']} />
            <RBar dataKey="minutes" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="דיוק לפי סוג שאלה" sub="% תשובות נכונות (מינימום 3 תשובות לנקודה)" legend={['sc', 'rs', 'rc'].map((t) => ({ name: TYPE_LABEL[t], color: SERIES[t] }))}
          table={{ head: ['תקופה', TYPE_LABEL.sc, TYPE_LABEL.rs, TYPE_LABEL.rc], rows: acc.map((r) => [String(r.label), ...['sc', 'rs', 'rc'].map((t) => (r[t] === null ? '—' : `${r[t]}%`))]) }}
          empty={acc.every((r) => r.sc === null && r.rs === null && r.rc === null)}>
          <ResponsiveContainer><LineChart data={acc} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey="label" {...axisProps} /><YAxis {...axisProps} domain={[0, 100]} unit="%" />
            <Tooltip {...tip} formatter={(v, n) => [`${v}%`, TYPE_LABEL[String(n)]]} />
            {['sc', 'rs', 'rc'].map((t) => <Line key={t} type="monotone" dataKey={t} stroke={SERIES[t]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: 'var(--surface)' }} connectNulls />)}
          </LineChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="מבחני סימולציה" sub={`הערכה פנימית לאורך זמן · יעד ${profile.target_score}`} table={{ head: ['מבחן', 'תאריך', 'דיוק', 'הערכה'], rows: mocks.map((m) => [m.title, m.label, `${m.acc}%`, m.est ?? '—']) }} empty={!mocks.length}>
          <ResponsiveContainer><LineChart data={mocks} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey="i" {...axisProps} /><YAxis {...axisProps} domain={[50, 150]} />
            <ReferenceLine y={profile.target_score} stroke="var(--text-3)" strokeDasharray="4 4" label={{ value: `יעד ${profile.target_score}`, fill: 'var(--text-3)', fontSize: 12, position: 'insideTopLeft' }} />
            <Tooltip {...tip} labelFormatter={(i) => mocks[Number(i) - 1]?.title ?? ''} formatter={(v) => [v, 'הערכה פנימית']} />
            <Line type="monotone" dataKey="est" stroke="var(--primary)" strokeWidth={2} dot={{ r: 5, strokeWidth: 2, fill: 'var(--surface)' }} />
          </LineChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="שימור אוצר מילים לטווח ארוך" sub="% נכונות בחזרות שנעשו 3 ימים ומעלה אחרי החזרה הקודמת" table={{ head: ['תקופה', 'שימור', 'חזרות'], rows: retention.map((r) => [r.label, r.retention === null ? '—' : `${r.retention}%`, r.n]) }} empty={retention.every((r) => r.retention === null)}>
          <ResponsiveContainer><LineChart data={retention} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey="label" {...axisProps} /><YAxis {...axisProps} domain={[0, 100]} unit="%" />
            <Tooltip {...tip} formatter={(v) => [`${v}%`, 'שימור']} />
            <Line type="monotone" dataKey="retention" stroke="var(--series-3)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: 'var(--surface)' }} connectNulls />
          </LineChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="מוכנות לאורך זמן" sub="נשמר אחרי כל מבחן סימולציה" table={{ head: ['תאריך', 'מוכנות', 'הערכה'], rows: data.readiness.map((r) => [r.day, `${r.readiness}%`, r.est_score ?? '—']) }} empty={!data.readiness.length}>
          <ResponsiveContainer><LineChart data={data.readiness} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey="day" {...axisProps} tickFormatter={(d) => String(d).slice(5).split('-').reverse().join('/')} /><YAxis {...axisProps} domain={[0, 100]} unit="%" />
            <Tooltip {...tip} formatter={(v) => [`${v}%`, 'מוכנות']} />
            <Line type="monotone" dataKey="readiness" stroke="var(--primary)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: 'var(--surface)' }} />
          </LineChart></ResponsiveContainer>
        </ChartCard>
        <div className="card">
          <h3>שיפור לפי תחום</h3>
          <p className="faint small">השוואה בין המחצית הראשונה לשנייה של התשובות שלכם (200 יום אחרונים).</p>
          <table className="table"><thead><tr><th>תחום</th><th>קודם</th><th>עכשיו</th><th>שינוי</th></tr></thead><tbody>
            {improvement.map((r) => <tr key={r.c}><td>{CATEGORY_LABEL[r.c as keyof typeof CATEGORY_LABEL]}</td><td className="num">{pct(r.before)}</td><td className="num">{pct(r.after)}</td><td className="num">{r.before !== null && r.after !== null ? `${r.after >= r.before ? '▲' : '▼'} ${Math.abs(Math.round((r.after - r.before) * 100))}` : '—'}</td></tr>)}
          </tbody></table>
          <p className="faint small mt-sm">חזרות על מילים: {va.length} · מילים שונות: {new Set(va.map((a) => a.word_id)).size}</p>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h3>קריטריוני מוכנות</h3><span className={`badge ${readiness.ready ? 'ok' : 'warn'}`}>{readiness.percent}%</span></div>
        <p className="muted small">{readiness.message}</p>
        <table className="table"><tbody>{readiness.criteria.map((c) => <tr key={c.key}><td>{c.met ? '✓' : '○'} {c.label}</td><td className="num">{c.value}</td></tr>)}</tbody></table>
        <Disclaimer>"מוכנות" אינה נקבעת לפי מבחן בודד: היא דורשת לפחות 3 מבחנים מלאים, עקביות בכל סוגי השאלות, דיוק בשאלות שלא נראו קודם ובתנאי זמן, ומגמת שיפור. מדובר בהערכה פנימית בלבד.</Disclaimer>
      </div>
    </div>
  );
}
