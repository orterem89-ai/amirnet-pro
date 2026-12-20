import { useEffect, useState } from 'react';
import type { Question } from '../lib/types';
import { DIFF_LABEL, SKILL_HINT, SKILL_LABEL, TYPE_LABEL } from '../lib/adaptive';
import { Icon } from './Icon';

const KEYS = ['A', 'B', 'C', 'D'];

export function Stem({ q }: { q: Question }) {
  if (q.type === 'sc') {
    const [a, b] = q.stem.split('___');
    return <p className="q-stem en">{a}<span className="blank" aria-label="blank">&nbsp;</span>{b}</p>;
  }
  return <p className="q-stem en">{q.stem}</p>;
}

/**
 * Renders one multiple-choice question.
 * - learning mode: after choosing, the answer is revealed with Hebrew explanations (and a hint is available before answering)
 * - exam mode: selection only, no feedback, no hints
 */
export function QuestionCard({ q, mode, selected, onSelect, revealed, showMeta = true, number }: {
  q: Question; mode: 'learning' | 'exam' | 'review'; selected: number | null; onSelect: (i: number) => void; revealed: boolean; showMeta?: boolean; number?: string;
}) {
  const [hint, setHint] = useState(false);
  useEffect(() => setHint(false), [q.id]);

  // keyboard: 1–4 or A–D selects an option
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toUpperCase();
      const i = ['1', '2', '3', '4'].indexOf(k) >= 0 ? ['1', '2', '3', '4'].indexOf(k) : KEYS.indexOf(k);
      if (i >= 0 && !(revealed && mode !== 'exam')) { e.preventDefault(); onSelect(i); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect, revealed, mode]);

  const cls = (i: number) => {
    if (revealed && mode !== 'exam') {
      if (i === q.correct) return 'option correct';
      if (i === selected) return 'option wrong';
      return 'option';
    }
    return i === selected ? 'option selected' : 'option';
  };
  const hintText = q.hint_he ?? SKILL_HINT[q.skill];

  return (
    <div className="fade-in">
      {showMeta && (
        <div className="row" style={{ marginBottom: 12, gap: 6 }}>
          {number && <span className="badge">{number}</span>}
          <span className="badge primary">{TYPE_LABEL[q.type]}</span>
          {mode !== 'exam' && <span className="badge">{DIFF_LABEL[q.difficulty]}</span>}
          {mode !== 'exam' && <span className="badge accent">{SKILL_LABEL[q.skill] ?? q.skill}</span>}
        </div>
      )}
      {q.type === 'rs' && <p className="faint" style={{ marginBottom: 6 }}>בחרו את המשפט ששומר על המשמעות של המשפט המקורי:</p>}
      <Stem q={q} />
      <div className="options" role="radiogroup" aria-label="אפשרויות תשובה">
        {q.options.map((o, i) => (
          <button key={i} type="button" role="radio" aria-checked={selected === i} className={cls(i)} disabled={revealed && mode !== 'exam'} onClick={() => onSelect(i)}>
            <span className="key" aria-hidden="true">{KEYS[i]}</span>
            <span className="en" style={{ flex: 1 }}>{o}</span>
            {revealed && mode !== 'exam' && i === q.correct && <Icon name="check" size={20} />}
            {revealed && mode !== 'exam' && i === selected && i !== q.correct && <Icon name="x" size={20} />}
          </button>
        ))}
      </div>
      {mode === 'learning' && !revealed && hintText && (
        <div className="mt-sm">
          {hint ? <div className="alert alert-info small"><b>רמז: </b>{hintText}</div>
            : <button className="btn btn-ghost btn-sm" onClick={() => setHint(true)}><Icon name="bulb" size={18} />רמז</button>}
        </div>
      )}
      {revealed && mode !== 'exam' && <Explanation q={q} selected={selected} />}
    </div>
  );
}

export function Explanation({ q, selected }: { q: Question; selected: number | null }) {
  const ok = selected === q.correct;
  return (
    <div className="explain" aria-live="polite">
      <h4 style={{ color: ok ? 'var(--ok)' : 'var(--bad)' }}>{ok ? '✓ נכון!' : selected === null ? 'לא נבחרה תשובה' : '✗ לא נכון'}</h4>
      <p style={{ marginBottom: 8 }}>התשובה הנכונה: <b className="en-inline">({KEYS[q.correct]}) {q.options[q.correct]}</b></p>
      <p>{q.explanation_he}</p>
      {q.evidence && (
        <>
          <div className="faint">המשפט הרלוונטי מהקטע:</div>
          <div className="evidence en">{q.evidence}</div>
        </>
      )}
      {q.distractor_notes_he.some((n, i) => i !== q.correct && n) && (
        <>
          <div className="faint mt-sm">למה האפשרויות האחרות שגויות:</div>
          <ul>
            {q.distractor_notes_he.map((n, i) => i !== q.correct && n ? (
              <li key={i} style={i === selected ? { fontWeight: 600 } : undefined}><span className="en-inline">({KEYS[i]})</span> {n}</li>
            ) : null)}
          </ul>
        </>
      )}
    </div>
  );
}
