import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../lib/content';
import { getAnswers, getMistakes, getRatings } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { buildHistory, CATEGORY_LABEL, SKILL_CATEGORY, SKILL_LABEL, TYPE_LABEL, weakestSkills } from '../lib/adaptive';
import { Explanation, Stem } from '../components/QuestionCard';
import { Bar, Empty, ErrorBox, fmtDate, PageHead, Spinner, Stat } from '../components/ui';
import { PracticeRunner } from './Practice';
import { Icon } from '../components/Icon';
import type { Question } from '../lib/types';

export function Mistakes() {
  const { content } = useContent();
  const { data: mistakes, error } = useAsync(getMistakes, []);
  const [filter, setFilter] = useState<'open' | 'mastered' | 'all'>('open');
  const [type, setType] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!content || !mistakes) return <Spinner />;

  const openList = mistakes.filter((m) => !m.mastered_at);
  const mastered = mistakes.filter((m) => m.mastered_at);
  const repeated = mistakes.filter((m) => m.wrong_count >= 2 && !m.mastered_at);
  const byCat: Record<string, number> = {};
  const bySkill: Record<string, number> = {};
  for (const m of openList) {
    const c = SKILL_CATEGORY[m.skill ?? ''] ?? 'grammar';
    byCat[c] = (byCat[c] ?? 0) + m.wrong_count;
    const k = `${m.qtype}:${m.skill}`;
    bySkill[k] = (bySkill[k] ?? 0) + m.wrong_count;
  }
  const maxCat = Math.max(1, ...Object.values(byCat));
  const topSkills = Object.entries(bySkill).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const list = (filter === 'open' ? openList : filter === 'mastered' ? mastered : mistakes).filter((m) => !type || m.qtype === type);

  return (
    <div className="container stack">
      <PageHead title="הטעויות שלי" sub="כל תשובה שגויה נשמרת כאן. שאלה נחשבת 'נשלטה' אחרי שתי תשובות נכונות ברצף."
        actions={openList.length > 0 && <Link className="btn btn-primary" to="/mistakes/practice"><Icon name="play" size={18} />תרגול הטעויות ({Math.min(openList.length, 15)})</Link>} />
      {!mistakes.length ? <div className="card"><Empty icon="check" title="עדיין אין טעויות">ברגע שתטעו בשאלה, היא תישמר כאן ותחזור אליכם בתרגול ממוקד.</Empty></div> : (
        <>
          <div className="grid g4">
            <Stat icon="alert" label="טעויות פתוחות" value={openList.length} />
            <Stat icon="check" label="נשלטו" value={mastered.length} sub={mistakes.length ? `${Math.round((mastered.length / mistakes.length) * 100)}% מכל הטעויות` : undefined} />
            <Stat icon="repeat" label="טעויות חוזרות" value={repeated.length} sub="נטעו פעמיים ומעלה" />
            <Stat icon="list" label="סה״כ שאלות" value={mistakes.length} />
          </div>
          <div className="grid g2">
            <div className="card">
              <h3>סוגי הטעויות</h3>
              <div className="stack-sm">
                {Object.entries(CATEGORY_LABEL).map(([k, label]) => (
                  <div key={k}><div className="row between small"><span>{label}</span><span className="num">{byCat[k] ?? 0}</span></div><Bar value={(byCat[k] ?? 0) / maxCat} tone="warn" /></div>
                ))}
              </div>
            </div>
            <div className="card">
              <h3>המיומנויות שבהן טעיתם הכי הרבה</h3>
              {topSkills.length ? topSkills.map(([k, n]) => {
                const [t, s] = k.split(':');
                return (
                  <div key={k} className="list-item row between">
                    <span className="small">{TYPE_LABEL[t]} · <b>{SKILL_LABEL[s] ?? s}</b> <span className="faint">({n})</span></span>
                    {t !== 'rc' ? <Link className="btn btn-secondary btn-sm" to={`/practice/${t}?skill=${s}&autostart=1`}>שאלות חדשות בנושא</Link> : <Link className="btn btn-secondary btn-sm" to="/reading">קטע חדש</Link>}
                  </div>
                );
              }) : <p className="muted small">כל הטעויות נשלטו. 🎉</p>}
            </div>
          </div>
          <div className="card">
            <div className="row between mb">
              <div className="seg" role="group" aria-label="סינון">
                <button aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>פתוחות</button>
                <button aria-pressed={filter === 'mastered'} onClick={() => setFilter('mastered')}>נשלטו</button>
                <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>הכול</button>
              </div>
              <select className="input" style={{ maxWidth: 200 }} value={type} onChange={(e) => setType(e.target.value)} aria-label="סוג שאלה"><option value="">כל הסוגים</option>{['sc', 'rs', 'rc'].map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
            </div>
            <div className="list">
              {list.map((m) => {
                const q = content.questionById.get(m.question_id);
                if (!q) return null;
                return (
                  <div key={m.question_id}>
                    <button className="list-item" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'start' }} onClick={() => setOpen(open === q.id ? null : q.id)} aria-expanded={open === q.id}>
                      <span className={`badge ${m.mastered_at ? 'ok' : m.wrong_count > 1 ? 'bad' : 'warn'}`}>{m.mastered_at ? 'נשלט' : `×${m.wrong_count}`}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span className="en small" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.stem}</span>
                        <span className="faint" style={{ fontSize: '.78rem' }}>{TYPE_LABEL[q.type]} · {SKILL_LABEL[q.skill]} · {fmtDate(m.last_wrong_at)}</span>
                      </span>
                    </button>
                    {open === q.id && (
                      <div style={{ padding: '0 4px 12px' }}>
                        {q.passage_id && <details className="mb"><summary className="small">הצגת הקטע</summary><div className="passage en small mt-sm">{content.passageById.get(q.passage_id)?.body}</div></details>}
                        <Stem q={q} />
                        <Explanation q={q} selected={m.last_selected} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!list.length && <Empty title="אין שאלות בסינון הזה" />}
          </div>
        </>
      )}
    </div>
  );
}

export function MistakesPractice() {
  const { content } = useContent();
  const { data, error } = useAsync(async () => {
    const [mistakes, answers, ratings] = await Promise.all([getMistakes(), getAnswers(undefined, 'question'), getRatings()]);
    return { mistakes, ratings, history: buildHistory(answers) };
  }, []);
  if (error) return <ErrorBox error={error} />;
  if (!content || !data) return <Spinner />;
  // open mistakes, most-repeated and longest-unpracticed first; RC questions are reviewed with their passage in the list view
  const pool: Question[] = data.mistakes
    .filter((m) => !m.mastered_at && m.qtype !== 'rc')
    .sort((a, b) => b.wrong_count - a.wrong_count || a.last_attempt_at.localeCompare(b.last_attempt_at))
    .map((m) => content.questionById.get(m.question_id))
    .filter((q): q is Question => !!q)
    .slice(0, 15);
  if (!pool.length) {
    const weak = weakestSkills(data.ratings, undefined, 1)[0];
    return <div className="narrow"><Empty icon="check" title="אין טעויות פתוחות לתרגול" action={<Link className="btn btn-primary" to={weak ? `/practice/sc?skill=${weak}&autostart=1` : '/practice/sc'}>תרגול שאלות חדשות</Link>}>טעויות בהבנת הנקרא נסקרות יחד עם הקטע בעמוד "הטעויות שלי".</Empty></div>;
  }
  return <PracticeRunner type="mixed" pool={pool} ctx={{ history: data.history, mistakes: data.mistakes, ratings: data.ratings }} mode="review" length={pool.length} activity="mistakes" ordered title="חזרה על טעויות" />;
}
