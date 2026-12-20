import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { updateProfile } from '../lib/api';
import { Icon } from '../components/Icon';

const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export function StudyPrefsForm({ submitLabel, onDone }: { submitLabel: string; onDone: () => void }) {
  const { uid, profile, setProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [target, setTarget] = useState(profile?.target_score ?? 134);
  const [minutes, setMinutes] = useState(profile?.daily_minutes ?? 45);
  const [examDate, setExamDate] = useState(profile?.exam_date ?? '');
  const [days, setDays] = useState<number[]>(profile?.study_days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [reminder, setReminder] = useState(profile?.reminder_time?.slice(0, 5) ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    if (target < 50 || target > 150) return setErr('ציון היעד חייב להיות בין 50 ל-150.');
    if (!days.length) return setErr('בחרו לפחות יום לימוד אחד.');
    setBusy(true); setErr(null);
    try {
      const p = await updateProfile(uid, { display_name: name.trim() || null, target_score: target, daily_minutes: minutes, exam_date: examDate || null, study_days: days, reminder_time: reminder || null });
      setProfile(p);
      onDone();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="field"><label htmlFor="nm">איך לקרוא לכם?</label><input id="nm" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field">
        <label htmlFor="tg">ציון יעד באמירנט</label>
        <div className="chips" role="group" aria-label="ציון יעד">
          {[100, 120, 134, 140].map((t) => <button type="button" key={t} className="chip" aria-pressed={target === t} onClick={() => setTarget(t)}>{t}{t === 134 ? ' (פטור)' : ''}</button>)}
          <input id="tg" className="input num" style={{ width: 100 }} type="number" min={50} max={150} value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="ציון יעד מותאם" />
        </div>
        <span className="hint">134 ומעלה מקנה פטור מלימודי אנגלית ברוב המוסדות (בדקו את דרישות המוסד שלכם).</span>
      </div>
      <div className="field">
        <label>זמן לימוד יומי</label>
        <div className="chips" role="group" aria-label="דקות ביום">
          {[20, 30, 45, 60, 90].map((m) => <button type="button" key={m} className="chip" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} דק׳</button>)}
        </div>
      </div>
      <div className="field">
        <label>ימי לימוד</label>
        <div className="chips" role="group" aria-label="ימי לימוד">
          {DAYS.map((d, i) => <button type="button" key={i} className="chip" aria-pressed={days.includes(i)} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i].sort()))}>{d}</button>)}
        </div>
      </div>
      <div className="grid g2">
        <div className="field"><label htmlFor="ed">תאריך המבחן (אם נקבע)</label><input id="ed" className="input" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} /></div>
        <div className="field"><label htmlFor="rt">שעת תזכורת יומית</label><input id="rt" className="input" type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} /></div>
      </div>
      {err && <div className="alert alert-bad mb" role="alert">{err}</div>}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'שומר…' : submitLabel}</button>
    </form>
  );
}

export function Onboarding() {
  const nav = useNavigate();
  const { uid, profile, setProfile } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  return (
    <div className="narrow" style={{ padding: '32px 16px' }}>
      {step === 1 ? (
        <div className="card fade-in">
          <span className="badge primary">שלב 1 מתוך 2</span>
          <h1 className="mt-sm">בואו נכיר</h1>
          <p className="muted">ההעדפות שלכם קובעות את תוכנית הלימוד היומית. אפשר לשנות הכול בכל עת בפרופיל.</p>
          <StudyPrefsForm submitLabel="המשך" onDone={() => setStep(2)} />
        </div>
      ) : (
        <div className="card fade-in">
          <span className="badge primary">שלב 2 מתוך 2</span>
          <h1 className="mt-sm">מבחן מיון קצר</h1>
          <p className="muted">כ-20 שאלות (כ-15 דקות) באוצר מילים, השלמת משפטים, ניסוח מחדש והבנת הנקרא. המבחן מתאים את רמת הקושי לתשובות שלכם.</p>
          <ul className="stack-sm" style={{ paddingInlineStart: 18 }}>
            <li>נקבל הערכה של רמתכם הנוכחית, חוזקות וחולשות.</li>
            <li>על בסיס זה נבנה תוכנית לימוד יומית ורמת קושי התחלתית.</li>
            <li>ההערכה היא פנימית ללמידה בלבד – <b>לא ציון אמירנט רשמי</b>.</li>
          </ul>
          <div className="row mt">
            <button className="btn btn-primary btn-lg" onClick={() => nav('/placement')}><Icon name="play" size={18} />התחלת מבחן המיון</button>
            <button className="btn btn-ghost" onClick={async () => {
              if (!uid) return;
              const p = await updateProfile(uid, { plan_prefs: { ...(profile?.plan_prefs ?? {}), skipped_placement: 1 } });
              setProfile(p); nav('/');
            }}>דילוג – אעשה אותו מאוחר יותר</button>
          </div>
        </div>
      )}
    </div>
  );
}
