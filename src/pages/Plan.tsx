import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { useContent } from '../lib/content';
import { loadSnapshot } from '../lib/snapshot';
import { useAsync } from '../lib/hooks';
import { updateProfile } from '../lib/api';
import { appUrl } from '../lib/supabase';
import { DEFAULT_SPLIT, weeklyGoals } from '../lib/planner';
import { Bar, ErrorBox, fmtMinutes, PageHead, pct, Spinner } from '../components/ui';
import { TaskRow } from './Dashboard';
import { Icon } from '../components/Icon';
import { TYPE_LABEL } from '../lib/adaptive';

const LABELS: Record<string, string> = { vocab_review: 'חזרה על מילים', vocab_new: 'מילים חדשות', sc: 'השלמת משפטים', rs: 'ניסוח מחדש', rc: 'הבנת הנקרא', mistakes: 'חזרה על טעויות' };
const DAY_NAMES = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

/** Daily reminder as a calendar event — works on iPhone/Android/desktop without a push server. */
function downloadReminder(time: string, minutes: number, days: number[]) {
  const [h, m] = time.split(':');
  const start = new Date();
  start.setHours(Number(h), Number(m), 0, 0);
  if (start < new Date()) start.setDate(start.getDate() + 1);
  const fmt = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const end = new Date(start.getTime() + minutes * 60000);
  const byday = days.map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AMIRNET PRO//HE', 'BEGIN:VEVENT', `UID:amirnet-pro-daily-${Date.now()}@amirnet.pro`,
    `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, `RRULE:FREQ=WEEKLY;BYDAY=${byday}`,
    'SUMMARY:AMIRNET PRO – זמן ללמוד אנגלית', `DESCRIPTION:התוכנית היומית שלך מחכה: ${appUrl()}`, `URL:${appUrl()}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:זמן ללמוד', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'amirnet-pro-reminder.ics';
  a.click();
}

export function Plan() {
  const { profile, uid, setProfile } = useAuth();
  const { content } = useContent();
  const [regen, setRegen] = useState(0);
  const { data: s, error, reload } = useAsync(async () => (profile && content ? loadSnapshot(profile, content, { regenerate: regen > 0 }) : null), [profile, content, regen]);
  const [editing, setEditing] = useState(false);
  const [split, setSplit] = useState<Record<string, number>>({});
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!s || !profile) return <Spinner />;

  const goals = weeklyGoals(profile.daily_minutes, profile.study_days);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(d);
    return { key, dow: d.getDay(), p: s.progress.find((x) => x.day === key) };
  });
  const weekMin = days.reduce((a, d) => a + (d.p?.study_seconds ?? 0), 0) / 60;
  const weekQ = days.reduce((a, d) => a + (d.p?.questions ?? 0), 0);
  const weekC = days.reduce((a, d) => a + (d.p?.correct ?? 0), 0);
  const prevStart = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10), prevEnd = days[0].key;
  const prev = s.progress.filter((p) => p.day >= prevStart && p.day < prevEnd);
  const prevAcc = prev.reduce((a, p) => a + p.questions, 0) ? prev.reduce((a, p) => a + p.correct, 0) / prev.reduce((a, p) => a + p.questions, 0) : null;
  const weekAcc = weekQ ? weekC / weekQ : null;
  const activeDays = days.filter((d) => (d.p?.questions ?? 0) + (d.p?.words_reviewed ?? 0) > 0).length;

  const current = { ...DEFAULT_SPLIT, ...Object.fromEntries(Object.entries(profile.plan_prefs ?? {}).filter(([k]) => k in DEFAULT_SPLIT)) };
  const editSplit = { ...current, ...split };
  const saveSplit = async () => {
    if (!uid) return;
    const p = await updateProfile(uid, { plan_prefs: { ...profile.plan_prefs, ...editSplit } });
    setProfile(p); setEditing(false); setSplit({}); setRegen((x) => x + 1);
  };

  return (
    <div className="container stack">
      <PageHead title="תוכנית הלימוד שלי" sub={`${profile.daily_minutes} דקות ביום · יעד ${profile.target_score}${profile.exam_date ? ` · מבחן ב-${new Date(profile.exam_date).toLocaleDateString('he-IL')}` : ''}`}
        actions={<button className="btn btn-secondary btn-sm" onClick={() => setRegen((x) => x + 1)}><Icon name="repeat" size={16} />עדכון התוכנית לפי הנתונים האחרונים</button>} />
      <div className="grid g2 g-main">
        <div className="card">
          <div className="card-head"><h2>היום</h2><span className="faint small">{s.plan.tasks.reduce((a, t) => a + t.minutes, 0)} דקות</span></div>
          <p className="muted small">{s.plan.focus.message}</p>
          {s.plan.tasks.map((t) => <TaskRow key={t.id} t={t} progress={s.planProgress[t.id] ?? 0} />)}
          <p className="faint small mt-sm">ההתקדמות מחושבת אוטומטית מהפעילות השמורה שלכם. התוכנית מתעדכנת כל יום לפי החולשות, המילים שמחכות לחזרה והטעויות הפתוחות.</p>
        </div>
        <div className="stack">
          <div className="card">
            <h3>יעדים שבועיים</h3>
            <div className="stack-sm">
              <div><div className="row between small"><span>ימי לימוד</span><span className="num">{activeDays}/{goals.days}</span></div><Bar value={activeDays / goals.days} /></div>
              <div><div className="row between small"><span>דקות</span><span className="num">{Math.round(weekMin)}/{goals.minutes}</span></div><Bar value={weekMin / goals.minutes} tone="accent" /></div>
              <div><div className="row between small"><span>שאלות</span><span className="num">{weekQ}/{goals.questions}</span></div><Bar value={weekQ / goals.questions} tone="ok" /></div>
              <div><div className="row between small"><span>מבחן סימולציה</span><span className="num">{s.attempts.filter((a) => a.status === 'completed' && a.finished_at! >= days[0].key).length}/1</span></div></div>
            </div>
            <div className="row mt-sm" style={{ gap: 6, justifyContent: 'space-between' }}>
              {days.map((d) => {
                const on = (d.p?.questions ?? 0) + (d.p?.words_reviewed ?? 0) > 0;
                return <div key={d.key} style={{ textAlign: 'center', flex: 1 }}><div style={{ height: 34, borderRadius: 10, background: on ? 'var(--primary)' : 'var(--bg-2)', display: 'grid', placeItems: 'center', color: on ? 'var(--on-primary)' : 'var(--text-3)' }}>{on ? '✓' : ''}</div><span className="faint" style={{ fontSize: '.72rem' }}>{DAY_NAMES[d.dow]}</span></div>;
              })}
            </div>
          </div>
          <div className="card">
            <h3>דוח שבועי</h3>
            <ul className="small" style={{ margin: 0 }}>
              <li>{activeDays} ימי לימוד, {fmtMinutes(weekMin * 60)} בסך הכול.</li>
              <li>{weekQ} שאלות, דיוק {pct(weekAcc)}{prevAcc !== null && weekAcc !== null ? ` (${weekAcc >= prevAcc ? 'עלייה' : 'ירידה'} לעומת ${pct(prevAcc)} בשבוע הקודם)` : ''}.</li>
              <li>{days.reduce((a, d) => a + (d.p?.new_words ?? 0), 0)} מילים חדשות, {days.reduce((a, d) => a + (d.p?.words_reviewed ?? 0), 0)} חזרות על מילים.</li>
              {s.weak.length > 0 && <li>{s.plan.focus.message}</li>}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="card-head"><h3>חלוקת הזמן</h3>{!editing && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>התאמה אישית</button>}</div>
          <p className="faint small">משקל יחסי לכל פעילות. המערכת עדיין מוסיפה זמן לתחומים החלשים ומדלגת על חזרות כשאין מה לחזור.</p>
          <div className="stack-sm">
            {Object.keys(DEFAULT_SPLIT).map((k) => (
              <div key={k} className="row" style={{ flexWrap: 'nowrap' }}>
                <label htmlFor={`sp-${k}`} style={{ width: 130 }} className="small">{LABELS[k]}</label>
                <input id={`sp-${k}`} type="range" min={0} max={30} step={1} disabled={!editing} value={editSplit[k]} onChange={(e) => setSplit((x) => ({ ...x, [k]: Number(e.target.value) }))} style={{ flex: 1 }} />
                <span className="num small" style={{ width: 28 }}>{editSplit[k]}</span>
              </div>
            ))}
          </div>
          {editing && <div className="row mt-sm"><button className="btn btn-primary btn-sm" onClick={saveSplit}>שמירה ועדכון התוכנית</button><button className="btn btn-ghost btn-sm" onClick={() => { setEditing(false); setSplit({}); }}>ביטול</button><button className="btn btn-ghost btn-sm" onClick={() => setSplit({ ...DEFAULT_SPLIT })}>ברירת מחדל</button></div>}
        </div>
        <div className="card">
          <h3>תזכורת יומית</h3>
          {profile.reminder_time ? (
            <>
              <p className="small muted">הוסיפו ליומן אירוע חוזר בשעה <b className="num">{profile.reminder_time.slice(0, 5)}</b> בימי הלימוד שלכם. היומן בטלפון ישלח התראה – בלי הרשאות נוספות ובלי שרת התראות.</p>
              <button className="btn btn-secondary" onClick={() => downloadReminder(profile.reminder_time!.slice(0, 5), profile.daily_minutes, profile.study_days)}><Icon name="download" size={18} />הוספה ליומן (‎.ics)</button>
            </>
          ) : <p className="small muted">הגדירו שעת תזכורת בעמוד הפרופיל.</p>}
          <p className="faint small mt-sm">התראות Push מהאפליקציה עצמה דורשות שירות שליחה בצד השרת (למשל Web Push עם Edge Function מתוזמנת) – לא הופעל בגרסה זו.</p>
          <h3 className="mt">דיוק לפי סוג (30 יום)</h3>
          {(['sc', 'rs', 'rc'] as const).map((t) => {
            const xs = s.recent.filter((a) => a.qtype === t);
            const acc = xs.length ? xs.filter((a) => a.is_correct).length / xs.length : null;
            return <div key={t} className="row between small"><span>{TYPE_LABEL[t]}</span><span className="num">{pct(acc)} ({xs.length})</span></div>;
          })}
        </div>
      </div>
    </div>
  );
}
