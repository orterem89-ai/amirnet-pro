import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, googleEnabled, configured } from '../lib/supabase';
import { Icon } from '../components/Icon';
import { Brand } from '../components/Layout';

const HE_ERRORS: [RegExp, string][] = [
  [/Invalid login credentials/i, 'האימייל או הסיסמה שגויים.'],
  [/User already registered|already been registered/i, 'כבר קיים חשבון עם האימייל הזה. נסו להתחבר.'],
  [/Password should be at least|at least 8/i, 'הסיסמה חייבת להכיל לפחות 8 תווים.'],
  [/Email not confirmed/i, 'יש לאשר את כתובת האימייל דרך הקישור שנשלח אליכם.'],
  [/rate limit|too many/i, 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.'],
  [/Unable to validate email|invalid format|email address .* is invalid/i, 'כתובת האימייל אינה תקינה.'],
  [/Failed to fetch|NetworkError/i, 'אין חיבור לשרת. בדקו את החיבור לאינטרנט.'],
  [/should be different/i, 'הסיסמה החדשה חייבת להיות שונה מהקודמת.'],
  [/weak|pwned/i, 'הסיסמה חלשה מדי. בחרו סיסמה ארוכה ומגוונת יותר.'],
];
export const heError = (m: string) => HE_ERRORS.find(([r]) => r.test(m))?.[1] ?? m;
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-wrap">
      <section className="auth-side">
        <div style={{ color: '#fff' }}><Brand /></div>
        <div>
          <h1>הדרך שלכם לפטור באנגלית.</h1>
          <p className="muted" style={{ fontSize: '1.1rem' }}>מורה פרטי חכם להכנה למבחן אמירנט: תוכנית יומית אישית, אוצר מילים עם חזרה מרווחת, ותרגול שמתאים את עצמו אליכם.</p>
          <ul>
            {['מבחן מיון ראשוני ותוכנית לימוד מותאמת', 'אלפי מילים אקדמיות עם תרגום, הגייה ודוגמאות', 'השלמת משפטים, ניסוח מחדש והבנת הנקרא עם הסברים בעברית', 'מבחני סימולציה מתוזמנים וניתוח מוכנות אמיתי'].map((t) => (
              <li key={t}><Icon name="check" size={20} />{t}</li>
            ))}
          </ul>
        </div>
        <p className="faint">AMIRNET PRO אינו קשור למרכז הארצי לבחינות ולהערכה (מאל"ו). כל השאלות מקוריות ונכתבו לצורכי תרגול.</p>
      </section>
      <main className="auth-main">
        <div className="auth-card fade-in">
          {!configured && <div className="alert alert-warn mb">השרת לא הוגדר. יש להגדיר VITE_SUPABASE_URL ו-VITE_SUPABASE_ANON_KEY (ראו README).</div>}
          {children}
        </div>
      </main>
    </div>
  );
}

function GoogleButton() {
  if (!googleEnabled) return null;
  return (
    <>
      <button type="button" className="btn btn-secondary btn-block" onClick={() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        המשך עם Google
      </button>
      <div className="row" style={{ margin: '16px 0', color: 'var(--text-3)' }}><hr className="divider" style={{ flex: 1, margin: 0 }} />או<hr className="divider" style={{ flex: 1, margin: 0 }} /></div>
    </>
  );
}

export function Login() {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return setErr('כתובת האימייל אינה תקינה.');
    if (!password) return setErr('נא להזין סיסמה.');
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) return setErr(heError(error.message));
    nav('/');
  };
  return (
    <Shell>
      <h1>התחברות</h1>
      <p className="muted">ברוכים השבים! ממשיכים בדיוק מאיפה שעצרתם.</p>
      <GoogleButton />
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="email">אימייל</label><input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="field"><label htmlFor="password">סיסמה</label><input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        {err && <div className="alert alert-bad mb" role="alert">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'מתחבר…' : 'התחברות'}</button>
      </form>
      <div className="row between mt">
        <Link to="/forgot">שכחתי סיסמה</Link>
        <Link to="/register">אין לכם חשבון? הרשמה</Link>
      </div>
    </Shell>
  );
}

export function Register() {
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (!name.trim()) v.name = 'נא להזין שם.';
    if (!emailOk(email)) v.email = 'כתובת האימייל אינה תקינה.';
    if (password.length < 8) v.password = 'לפחות 8 תווים.';
    else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) v.password = 'הסיסמה צריכה לכלול אותיות וספרות.';
    if (password2 !== password) v.password2 = 'הסיסמאות אינן תואמות.';
    setErrs(v);
    if (Object.keys(v).length) return;
    setBusy(true); setErr(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password, options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) return setErr(heError(error.message));
    if (!data.session) { setInfo('נשלח אליכם אימייל לאישור החשבון. לחצו על הקישור ואז התחברו.'); return; }
    nav('/onboarding');
  };
  return (
    <Shell>
      <h1>יצירת חשבון</h1>
      <p className="muted">כמה שניות, ואתם מתחילים להתכונן.</p>
      <GoogleButton />
      {info ? <div className="alert alert-ok" role="status">{info}</div> : (
        <form onSubmit={submit} noValidate>
          <div className="field"><label htmlFor="name">שם</label><input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errs.name} />{errs.name && <span className="field-error">{errs.name}</span>}</div>
          <div className="field"><label htmlFor="email">אימייל</label><input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errs.email} />{errs.email && <span className="field-error">{errs.email}</span>}</div>
          <div className="field"><label htmlFor="password">סיסמה</label><input id="password" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errs.password} /><span className="hint">לפחות 8 תווים, עם אותיות וספרות.</span>{errs.password && <span className="field-error">{errs.password}</span>}</div>
          <div className="field"><label htmlFor="password2">אימות סיסמה</label><input id="password2" className="input" type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} aria-invalid={!!errs.password2} />{errs.password2 && <span className="field-error">{errs.password2}</span>}</div>
          {err && <div className="alert alert-bad mb" role="alert">{err}</div>}
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'יוצר חשבון…' : 'הרשמה'}</button>
        </form>
      )}
      <p className="mt">כבר יש לכם חשבון? <Link to="/login">התחברות</Link></p>
    </Shell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return setErr('כתובת האימייל אינה תקינה.');
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) return setErr(heError(error.message));
    setSent(true);
  };
  return (
    <Shell>
      <h1>איפוס סיסמה</h1>
      {sent ? (
        <div className="alert alert-ok" role="status">אם קיים חשבון עם הכתובת הזו, נשלח אליו קישור לאיפוס הסיסמה. בדקו את תיבת הדואר (וגם את תיקיית הספאם).</div>
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="muted">הזינו את האימייל שלכם ונשלח קישור לבחירת סיסמה חדשה.</p>
          <div className="field"><label htmlFor="email">אימייל</label><input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          {err && <div className="alert alert-bad mb" role="alert">{err}</div>}
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'שולח…' : 'שליחת קישור'}</button>
        </form>
      )}
      <p className="mt"><Link to="/login">חזרה להתחברות</Link></p>
    </Shell>
  );
}

export function ResetPassword() {
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setErr('הסיסמה חייבת להכיל לפחות 8 תווים.');
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setErr(heError(error.message));
    setDone(true);
    setTimeout(() => nav('/'), 1200);
  };
  return (
    <Shell>
      <h1>בחירת סיסמה חדשה</h1>
      {done ? <div className="alert alert-ok" role="status">הסיסמה עודכנה בהצלחה. מעבירים אתכם…</div> : (
        <form onSubmit={submit} noValidate>
          <div className="field"><label htmlFor="np">סיסמה חדשה</label><input id="np" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {err && <div className="alert alert-bad mb" role="alert">{err}</div>}
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'שומר…' : 'שמירת סיסמה'}</button>
        </form>
      )}
    </Shell>
  );
}
