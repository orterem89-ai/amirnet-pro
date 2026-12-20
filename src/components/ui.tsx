import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

export function Spinner({ label = 'טוען…' }: { label?: string }) {
  return (
    <div className="center" role="status" aria-live="polite">
      <div><div className="spinner" style={{ margin: '0 auto 12px' }} /><div className="muted">{label}</div></div>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  return (
    <div className="alert alert-bad" role="alert">
      <b>{offline ? 'אין חיבור לאינטרנט.' : 'משהו השתבש.'}</b>{' '}
      {offline ? 'התוכן שכבר נטען זמין, והתשובות יישמרו ויסונכרנו כשהחיבור יחזור.' : <span className="faint en-inline">{error}</span>}
      {onRetry && <button className="btn btn-sm btn-secondary" style={{ marginInlineStart: 8 }} onClick={onRetry}>נסו שוב</button>}
    </div>
  );
}

export function Empty({ icon = 'info', title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="em-ico"><Icon name={icon} /></div>
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function Bar({ value, tone }: { value: number; tone?: 'ok' | 'accent' | 'warn' | 'bad' }) {
  const v = Math.max(0, Math.min(1, value));
  return <div className={`bar ${tone ?? ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}><span style={{ width: `${v * 100}%` }} /></div>;
}

export function Ring({ value, size = 128, stroke = 11, label, sub, color = 'var(--primary)', track = 'var(--bg-2)' }: {
  value: number; size?: number; stroke?: number; label: ReactNode; sub?: ReactNode; color?: string; track?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v * 100)}%`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="ring-label"><b>{label}</b>{sub && <span className="faint">{sub}</span>}</div>
    </div>
  );
}

export function Stat({ label, value, sub, icon }: { label: string; value: ReactNode; sub?: ReactNode; icon?: string }) {
  return (
    <div className="card pad-sm stat">
      <span className="label row" style={{ gap: 6 }}>{icon && <Icon name={icon} size={16} />}{label}</span>
      <span className="value">{value}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  );
}

export function PageHead({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: string; actions?: ReactNode }) {
  return (
    <div className="page-head row between">
      <div>
        {back && <Link to={back} className="faint row" style={{ gap: 4, marginBottom: 4 }}><Icon name="arrowNext" size={16} />חזרה</Link>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Disclaimer({ children }: { children?: ReactNode }) {
  return <p className="disclaimer">{children ?? 'הערכה פנימית של AMIRNET PRO לצורכי למידה בלבד. זה אינו ציון אמירנט רשמי, ואינו מבוסס על נוסחת הציינון של מאל"ו (שאינה מפורסמת).'}</p>;
}

export function pct(x: number | null | undefined) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  return `${Math.round(x * 100)}%`;
}

export function fmtMinutes(sec: number) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} ד׳`;
  return `${Math.floor(m / 60)} ש׳ ${m % 60} ד׳`;
}

export function fmtClock(sec: number) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
}
