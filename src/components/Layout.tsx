import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { useAuth } from '../lib/auth';
import { pendingWrites } from '../lib/api';

const NAV = [
  { to: '/', label: 'דשבורד', icon: 'home', end: true },
  { to: '/plan', label: 'תוכנית לימוד', icon: 'calendar' },
  { to: '/vocab', label: 'אוצר מילים', icon: 'cards' },
  { to: '/practice/sc', label: 'השלמת משפטים', icon: 'pen' },
  { to: '/practice/rs', label: 'ניסוח מחדש', icon: 'repeat' },
  { to: '/reading', label: 'הבנת הנקרא', icon: 'read' },
  { to: '/exams', label: 'מבחני סימולציה', icon: 'timer' },
  { to: '/mistakes', label: 'הטעויות שלי', icon: 'alert' },
  { to: '/stats', label: 'סטטיסטיקה', icon: 'chart' },
];
const MOBILE = [
  { to: '/', label: 'בית', icon: 'home', end: true },
  { to: '/vocab', label: 'מילים', icon: 'cards' },
  { to: '/practice', label: 'תרגול', icon: 'pen' },
  { to: '/exams', label: 'מבחנים', icon: 'timer' },
  { to: '/more', label: 'עוד', icon: 'more' },
];

export function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden="true">AP</div>
      <div className="en-inline">AMIRNET PRO<small>ENGLISH EXAM PREP</small></div>
    </div>
  );
}

export function Layout() {
  const { signOut, profile } = useAuth();
  const nav = useNavigate();
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(pendingWrites());
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const t = setInterval(() => setPending(pendingWrites()), 3000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(t); };
  }, []);

  return (
    <div className="app">
      <aside className="sidebar" aria-label="ניווט ראשי">
        <Brand />
        <nav className="stack-sm" style={{ gap: 2 }}>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Icon name={n.icon} />{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="spacer" />
        <NavLink to="/exam-info" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><Icon name="info" />על מבחן אמירנט</NavLink>
        <NavLink to="/profile" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><Icon name="user" />{profile?.display_name ?? 'פרופיל'}</NavLink>
        <button className="nav-link" style={{ border: 0, background: 'none', cursor: 'pointer', textAlign: 'start' }} onClick={async () => { await signOut(); nav('/login'); }}>
          <Icon name="logout" />התנתקות
        </button>
      </aside>
      <div style={{ flex: 1, minWidth: 0 }}>
        {(!online || pending > 0) && (
          <div className="offline-banner" role="status">
            {!online ? 'אין חיבור – אפשר להמשיך ללמוד בתוכן שכבר נטען. ההתקדמות תסונכרן אוטומטית.' : `מסנכרן ${pending} פעולות שנשמרו במצב לא מקוון…`}
          </div>
        )}
        <header className="topbar">
          <Brand />
          <NavLink to="/profile" className="icon-btn" aria-label="פרופיל"><Icon name="user" /></NavLink>
        </header>
        <main className="main" id="main"><Outlet /></main>
      </div>
      <nav className="bottom-nav" aria-label="ניווט">
        {MOBILE.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon name={n.icon} />{n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
