import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { applyTheme, useAuth } from '../lib/auth';
import { updateProfile } from '../lib/api';
import { supabase } from '../lib/supabase';
import { heError } from './Auth';
import { StudyPrefsForm } from './Onboarding';
import { PageHead, fmtDate } from '../components/ui';
import { Icon } from '../components/Icon';
import { PlacementReport } from './Placement';

export function ProfilePage() {
  const { session, profile, uid, setProfile, signOut } = useAuth();
  const nav = useNavigate();
  const [saved, setSaved] = useState(false);
  const [pw, setPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPlacement, setShowPlacement] = useState(false);
  if (!profile) return null;
  const setTheme = async (theme: 'system' | 'light' | 'dark') => {
    applyTheme(theme);
    if (uid) setProfile(await updateProfile(uid, { theme }));
  };
  return (
    <div className="narrow stack">
      <PageHead title="פרופיל והגדרות" sub={session?.user.email} />
      <div className="card">
        <h3>העדפות לימוד</h3>
        {saved && <div className="alert alert-ok mb" role="status">נשמר. התוכנית תתעדכן בהתאם.</div>}
        <StudyPrefsForm submitLabel="שמירה" onDone={() => { setSaved(true); setTimeout(() => setSaved(false), 2500); }} />
      </div>
      <div className="card">
        <h3>תצוגה</h3>
        <div className="seg" role="group" aria-label="ערכת צבעים">
          <button aria-pressed={profile.theme === 'light'} onClick={() => setTheme('light')}><Icon name="sun" size={16} /> בהיר</button>
          <button aria-pressed={profile.theme === 'dark'} onClick={() => setTheme('dark')}><Icon name="moon" size={16} /> כהה</button>
          <button aria-pressed={profile.theme === 'system'} onClick={() => setTheme('system')}>לפי המכשיר</button>
        </div>
      </div>
      <div className="card">
        <h3>מבחן מיון</h3>
        {profile.placement_result ? (
          <>
            <p className="muted small">בוצע ב-{fmtDate(profile.placement_result.taken_at)} · הערכה פנימית {profile.placement_result.estimate}</p>
            <div className="row"><button className="btn btn-secondary btn-sm" onClick={() => setShowPlacement(!showPlacement)}>{showPlacement ? 'הסתרה' : 'הצגת הדוח'}</button><Link className="btn btn-ghost btn-sm" to="/placement">ביצוע מחדש</Link></div>
            {showPlacement && <div className="mt"><PlacementReport result={profile.placement_result} target={profile.target_score} minutes={profile.daily_minutes} examDate={profile.exam_date} onContinue={() => nav('/')} /></div>}
          </>
        ) : <Link className="btn btn-primary" to="/placement">ביצוע מבחן מיון</Link>}
      </div>
      <div className="card">
        <h3>שינוי סיסמה</h3>
        <form className="row" onSubmit={async (e) => {
          e.preventDefault();
          if (pw.length < 8) return setPwMsg({ ok: false, text: 'לפחות 8 תווים.' });
          const { error } = await supabase.auth.updateUser({ password: pw });
          setPwMsg(error ? { ok: false, text: heError(error.message) } : { ok: true, text: 'הסיסמה עודכנה.' });
          if (!error) setPw('');
        }}>
          <input className="input" type="password" autoComplete="new-password" placeholder="סיסמה חדשה" value={pw} onChange={(e) => setPw(e.target.value)} style={{ flex: 1, minWidth: 200 }} aria-label="סיסמה חדשה" />
          <button className="btn btn-secondary">עדכון</button>
        </form>
        {pwMsg && <div className={`alert mt-sm ${pwMsg.ok ? 'alert-ok' : 'alert-bad'}`}>{pwMsg.text}</div>}
      </div>
      <div className="card">
        <h3>פרטיות</h3>
        <p className="small muted">כל נתוני הלמידה שלכם נשמרים בשרת בחשבון שלכם בלבד, ומוגנים במדיניות גישה ברמת השורה (Row Level Security) – אף משתמש אחר לא יכול לראות אותם. ההתקדמות מסונכרנת בין כל המכשירים שבהם תתחברו.</p>
        <button className="btn btn-danger" onClick={async () => { await signOut(); nav('/login'); }}><Icon name="logout" size={18} />התנתקות</button>
      </div>
    </div>
  );
}

export function More() {
  const items = [
    { to: '/plan', icon: 'calendar', t: 'תוכנית לימוד' }, { to: '/practice/sc', icon: 'pen', t: 'השלמת משפטים' }, { to: '/practice/rs', icon: 'repeat', t: 'ניסוח מחדש' },
    { to: '/reading', icon: 'read', t: 'הבנת הנקרא' }, { to: '/mistakes', icon: 'alert', t: 'הטעויות שלי' }, { to: '/stats', icon: 'chart', t: 'סטטיסטיקה' },
    { to: '/exam-info', icon: 'info', t: 'על מבחן אמירנט' }, { to: '/profile', icon: 'user', t: 'פרופיל והגדרות' },
  ];
  return (
    <div className="narrow">
      <PageHead title="עוד" />
      <div className="card list">
        {items.map((i) => <Link key={i.to} to={i.to} className="list-item" style={{ color: 'inherit' }}><Icon name={i.icon} size={22} /><span style={{ flex: 1 }}>{i.t}</span><Icon name="arrow" size={18} /></Link>)}
      </div>
    </div>
  );
}

export function ExamInfo() {
  return (
    <div className="narrow stack">
      <PageHead title="על מבחן אמירנט" sub="מה ידוע רשמית, ומה הוא הערכה או תוכן מקורי של AMIRNET PRO." />
      <div className="card">
        <div className="row"><span className="badge ok">מידע רשמי</span><span className="faint small">מאתר המרכז הארצי לבחינות ולהערכה (מאל"ו), נבדק בדצמבר 2026</span></div>
        <ul className="mt-sm">
          <li>המבחן ממוחשב ובודק אנגלית בהבנת הנקרא ובאוצר מילים, בשלושה סוגי שאלות: השלמת משפטים (Sentence Completion), ניסוח מחדש (Restatements) והבנת הנקרא (Reading Comprehension).</li>
          <li>במבחן 7 או 8 פרקים. במבחן בן 8 פרקים, שני הפרקים האחרונים ניסיוניים; במבחן בן 7 פרקים הפרק האחרון הוא משימת כתיבה ניסיונית (12 דקות). תשובה שגויה בפרק ניסיוני לא מורידה את הציון.</li>
          <li>זמני פרקים לדוגמה בהנחיות: השלמת משפטים – 4 שאלות ב-4 דקות; ניסוח מחדש – 3 שאלות ב-6 דקות; הבנת הנקרא – 5 שאלות ב-15 דקות. משך המבחן כ-50 דקות.</li>
          <li>לכל פרק זמן נפרד. בתוך פרק אפשר לעבור בין שאלות ולשנות תשובות. כשזמן הפרק נגמר עוברים אוטומטית לפרק הבא ולא ניתן לחזור. זמן שנחסך לא עובר לפרק הבא.</li>
          <li>תשובה חסרה נחשבת שגויה; ההנחיה הרשמית היא לנחש כשלא יודעים.</li>
          <li>הציון מדווח בסולם 50–150, ושקול לציון בתחום האנגלית בפסיכומטרי ולמבחני אמי"ר/אמיר"ם. מאחר שנבחנים שונים מקבלים פרקים שונים, הדבר מובא בחשבון בחישוב הציון.</li>
          <li>יש להמתין לפחות 35 יום בין מבחני אמירנט. מאל"ו הודיע על שינויים הדרגתיים החל מ-2027 (הוספת הבנת הנשמע וכתיבה, ובהמשך דיבור).</li>
        </ul>
        <p className="faint small">מקורות: <a href="https://www.nite.org.il/other-tests/amirnet/tips/?lang=en" target="_blank" rel="noreferrer">הנחיות לנבחנים</a> · <a href="https://www.nite.org.il/other-tests/amirnet/faq/?lang=en" target="_blank" rel="noreferrer">שאלות נפוצות</a> · <a href="https://www.nite.org.il/other-tests/amirnet/scores/significance/?lang=en" target="_blank" rel="noreferrer">משמעות הציונים</a>. ההנחיות עשויות להשתנות – בדקו את האתר הרשמי לפני המבחן.</p>
      </div>
      <div className="card">
        <div className="row"><span className="badge warn">לא מפורסם רשמית / משתנה בין מוסדות</span></div>
        <ul className="mt-sm">
          <li><b>נוסחת הציינון</b> אינה מפורסמת. כל "ציון משוער" באפליקציה הוא הערכה פנימית בלבד.</li>
          <li><b>ספי רמות:</b> כל מוסד קובע לעצמו. ברוב האוניברסיטאות 134 ומעלה = פטור, 120–133 = מתקדמים ב׳, 100–119 = מתקדמים א׳, 85–99 = בסיסי (שמות הרמות משתנים). בדקו את דרישות המוסד שלכם.</li>
          <li><b>סדר הפרקים</b> ואופן ההתאמה (אדפטיביות) בין פרקים אינם מפורסמים במלואם.</li>
        </ul>
      </div>
      <div className="card">
        <div className="row"><span className="badge primary">AMIRNET PRO</span></div>
        <ul className="mt-sm">
          <li>כל השאלות, הקטעים והמילים באפליקציה הם <b>תוכן מקורי לתרגול</b> – הם אינם שאלות רשמיות של מאל"ו ואינם מועתקים ממבחנים.</li>
          <li>מבחני הסימולציה בנויים לפי זמני הפרקים הרשמיים (3 פרקי השלמת משפטים, 2 ניסוח מחדש, 1 הבנת הנקרא = 23 שאלות, 39 דקות), בלי פרקים ניסיוניים.</li>
          <li>"הערכה פנימית" = 50 + 100 × אחוז דיוק משוקלל לפי רמת קושי (קושי 1–4 במשקלים 1/1.3/1.6/2). זה כלי מעקב להתקדמות – לא ניבוי רשמי.</li>
          <li>AMIRNET PRO אינו קשור למאל"ו ואינו מורשה על ידו.</li>
        </ul>
      </div>
    </div>
  );
}
