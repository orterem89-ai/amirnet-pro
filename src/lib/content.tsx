import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchAll } from './api';
import type { MockExam, Passage, Question, VocabWord } from './types';

export interface ContentStore {
  vocab: VocabWord[];
  vocabById: Map<string, VocabWord>;
  questions: Question[];
  questionById: Map<string, Question>;
  passages: Passage[];
  passageById: Map<string, Passage>;
  exams: MockExam[];
}

const Ctx = createContext<{ content: ContentStore | null; error: string | null; reload: () => void }>({ content: null, error: null, reload: () => {} });

export function ContentProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const [content, setContent] = useState<ContentStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setError(null);
    (async () => {
      try {
        // the service worker caches these responses, so previously downloaded content works offline
        const [vocab, questions, passages, exams] = await Promise.all([
          fetchAll<VocabWord>('vocab_words', 'id,word,pos,ipa,he,example,example_he,synonyms,collocations,level,topic,freq_band', (q) => q.order('id')),
          fetchAll<Question>('questions', 'id,type,difficulty,skill,stem,options,correct,explanation_he,distractor_notes_he,hint_he,passage_id,evidence,pool,validation_status', (q) => q.neq('validation_status', 'failed').order('id')),
          fetchAll<Passage>('passages', 'id,title,topic,difficulty,body,word_count,pool', (q) => q.order('id')),
          fetchAll<MockExam>('mock_exams', '*', (q) => q.order('sort')),
        ]);
        if (!alive) return;
        setContent({
          vocab, questions, passages, exams,
          vocabById: new Map(vocab.map((v) => [v.id, v])),
          questionById: new Map(questions.map((q) => [q.id, q])),
          passageById: new Map(passages.map((p) => [p.id, p])),
        });
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => { alive = false; };
  }, [enabled, nonce]);

  const value = useMemo(() => ({ content, error, reload: () => setNonce((n) => n + 1) }), [content, error]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useContent() {
  return useContext(Ctx);
}
