#!/usr/bin/env node
// AMIRNET PRO content pipeline.
// Reads human-authored source files in content/, validates every item, generates IPA from CMUdict,
// assembles mock exams, and writes:
//   supabase/seed.sql              – idempotent seed for the content tables (+ validation records)
//   content/build/report.md        – validation report
//   content/build/stats.json       – counts
// Usage: node scripts/build-content.mjs [--strict]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const C = (...p) => path.join(ROOT, 'content', ...p);
const VALIDATOR_VERSION = '1.0.0';
const STRICT = process.argv.includes('--strict');

const HEB = /[\u0590-\u05FF]/;
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const issues = [];          // {id, level: 'error'|'warn', msg}
const flag = (id, level, msg) => issues.push({ id, level, msg });

// ───────────── IPA from CMUdict ─────────────
const ARPA = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', EH: 'ɛ', ER: 'ɝ',
  EY: 'eɪ', F: 'f', G: 'ɡ', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ',
  OY: 'ɔɪ', P: 'p', R: 'r', S: 's', SH: 'ʃ', T: 't', TH: 'θ', UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};
const VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);
const cmu = new Map();
for (const line of fs.readFileSync(C('vendor', 'cmudict.dict'), 'utf8').split('\n')) {
  const m = line.match(/^([a-z'.-]+)(?:\(\d\))?\s+(.+?)(?:\s+#.*)?$/);
  if (m && !cmu.has(m[1])) cmu.set(m[1], m[2].split(' '));
}
// CMUdict is American: map common British spellings (behaviour, analyse, centre, organise…) to US ones for lookup only
function usSpelling(w) {
  return w.replace(/our(s|ed|ing|able|ite)?$/, 'or$1').replace(/yse(s|d)?$/, 'yze$1').replace(/ys(ing|ation)$/, 'yz$1')
    .replace(/ise(s|d)?$/, 'ize$1').replace(/is(ing|ation)$/, 'iz$1').replace(/tre(s)?$/, 'ter$1').replace(/ogue$/, 'og')
    .replace(/ence$/, 'ense').replace(/ll(ed|ing)$/, 'l$1').replace(/^(favo|colo|hono|labo|humo|neighbo)ur/, '$1r');
}
function toIPA(phrase) {
  const parts = [];
  for (const w of phrase.toLowerCase().split(/\s+/)) {
    const ph = cmu.get(w) ?? cmu.get(usSpelling(w));
    if (!ph) return null;
    // place stress mark before the onset consonant cluster of the stressed syllable (simple onset heuristic)
    const syms = ph.map((p) => ({ base: p.replace(/\d/, ''), stress: p.match(/\d/)?.[0] }));
    let out = [];
    for (let i = 0; i < syms.length; i++) {
      const s = syms[i];
      let ipa = ARPA[s.base];
      if (s.base === 'AH' && s.stress === '0') ipa = 'ə';
      if (s.base === 'ER' && s.stress === '0') ipa = 'ɚ';
      if (VOWELS.has(s.base) && (s.stress === '1' || s.stress === '2') && syms.filter((x) => VOWELS.has(x.base)).length > 1) {
        // move back over at most one onset consonant (plus a liquid/glide after a stop)
        let j = out.length;
        if (j > 0 && !VOWELS.has(syms[i - 1].base)) {
          j--;
          if (j > 0 && i >= 2 && !VOWELS.has(syms[i - 2].base) && ['L', 'R', 'W', 'Y'].includes(syms[i - 1].base) && ['P', 'B', 'T', 'D', 'K', 'G', 'F', 'TH', 'S'].includes(syms[i - 2].base)) j--;
        }
        out.splice(j, 0, s.stress === '1' ? 'ˈ' : 'ˌ');
      }
      out.push(ipa);
    }
    parts.push(out.join(''));
  }
  return '/' + parts.join(' ') + '/';
}

// ───────────── helpers ─────────────
function readLines(file) {
  return fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}
function listFiles(dir, ext = '.txt') {
  const d = C(dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith(ext)).sort().map((f) => path.join(d, f));
}
const sqlStr = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const sqlArr = (a) => `array[${a.map(sqlStr).join(',')}]::text[]`;
const tokens = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 2));
function jaccard(a, b) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

// ───────────── VOCABULARY ─────────────
// word | pos | hebrew | example | example_he | synonyms (comma) | collocations (semicolon) | topic | freq(1-3, optional)
const POS = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', conj: 'conjunction', prep: 'preposition', phr: 'phrase', pv: 'phrasal verb' };
const vocab = [];
const seenWords = new Map();
for (const file of listFiles('vocab')) {
  const level = Number(path.basename(file).match(/level(\d)/)?.[1]);
  for (const line of readLines(file)) {
    const f = line.split('|').map((x) => x.trim());
    const [word, pos, he, example, example_he, syn = '', coll = '', topic = 'general', freq = '2'] = f;
    const id = 'w-' + norm(word).replace(/ /g, '-');
    const item = {
      id, word, pos: POS[pos] ?? pos, he, example, example_he, level,
      synonyms: syn ? syn.split(',').map((s) => s.trim()).filter(Boolean) : [],
      collocations: coll ? coll.split(';').map((s) => s.trim()).filter(Boolean) : [],
      topic: topic || 'general', freq_band: Number(freq) || 2, ipa: toIPA(word),
    };
    const checks = {};
    checks.fields = f.length >= 5 && !!word && !!he && !!example && !!example_he;
    checks.level = [1, 2, 3].includes(level);
    checks.pos = Object.values(POS).includes(item.pos);
    checks.hebrew_translation = HEB.test(he) && HEB.test(example_he);
    checks.english_only = !HEB.test(word + example + item.synonyms.join('') + item.collocations.join(''));
    // the example must actually use the word (allow inflections: compare a stem of the first word of the entry)
    const stem = norm(word).split(' ').map((w) => w.slice(0, Math.max(3, Math.min(w.length - 2, 6))));
    checks.example_uses_word = stem.every((s) => norm(example).includes(s));
    checks.example_sentence = /^[A-Z"'].*[.!?"]$/.test(example) && example.split(' ').length >= 5;
    checks.unique = !seenWords.has(norm(word));
    checks.ipa = !!item.ipa;
    for (const [k, v] of Object.entries(checks)) if (!v) flag(id, k === 'ipa' ? 'warn' : 'error', `vocab "${word}": failed ${k}`);
    seenWords.set(norm(word), id);
    item.checks = checks;
    vocab.push(item);
  }
}

// ───────────── SENTENCE COMPLETION & RESTATEMENT ─────────────
// difficulty | skill | stem | o1 | o2 | o3 | o4 | correct(1-4) | explanation_he | note1 | note2 | note3 | note4
function parseMC(type, dir) {
  const out = [];
  for (const file of listFiles(dir)) {
    for (const line of readLines(file)) {
      const f = line.split('|').map((x) => x.trim());
      const [d, skill, stem, o1, o2, o3, o4, c, exp, ...notes] = f;
      const id = `${type}-${sha(norm(stem))}`;
      const q = {
        id, type, difficulty: Number(d), skill, stem, options: [o1, o2, o3, o4], correct: Number(c) - 1,
        explanation_he: exp, distractor_notes_he: [0, 1, 2, 3].map((i) => notes[i] ?? ''), file: path.basename(file),
      };
      out.push(q);
    }
  }
  return out;
}
const sc = parseMC('sc', 'sc');
const rs = parseMC('rs', 'rs');

// ───────────── READING ─────────────
// ### id | title | topic | difficulty
// paragraphs …
// Q | kind | difficulty | stem | o1 | o2 | o3 | o4 | correct | explanation_he | evidence | n1 | n2 | n3 | n4
const passages = [];
const rc = [];
for (const file of listFiles('reading')) {
  const blocks = fs.readFileSync(file, 'utf8').split(/^### /m).slice(1);
  for (const b of blocks) {
    const lines = b.split('\n');
    const [pid, title, topic, diff] = lines[0].split('|').map((x) => x.trim());
    const body = [];
    const qs = [];
    for (const l of lines.slice(1)) {
      if (l.startsWith('Q|') || l.startsWith('Q |')) qs.push(l);
      else body.push(l);
    }
    const text = body.join('\n').trim().replace(/\n{3,}/g, '\n\n');
    const p = { id: pid, title, topic, difficulty: Number(diff), body: text, word_count: text.split(/\s+/).length };
    passages.push(p);
    qs.forEach((ql, i) => {
      const f = ql.split('|').map((x) => x.trim());
      const [, kind, d, stem, o1, o2, o3, o4, c, exp, evidence, ...notes] = f;
      rc.push({
        id: `${pid}-q${i + 1}`, type: 'rc', difficulty: Number(d), skill: kind, stem, options: [o1, o2, o3, o4],
        correct: Number(c) - 1, explanation_he: exp, evidence, passage_id: pid,
        distractor_notes_he: [0, 1, 2, 3].map((j) => notes[j] ?? ''), file: path.basename(file),
      });
    });
  }
}

// ───────────── deterministic option shuffle ─────────────
// Authors may put the key anywhere; each item's options (with their Hebrew notes) are permuted with a
// seed derived from the item id, so the answer key is balanced and stable across builds.
function seededPerm(id) {
  let h = parseInt(crypto.createHash('sha1').update('perm:' + id).digest('hex').slice(0, 8), 16);
  const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 2 ** 32; };
  const p = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  return p;
}
for (const q of [...sc, ...rs, ...rc]) {
  if (q.options.length !== 4) continue;
  const p = seededPerm(q.id);
  q.options = p.map((i) => q.options[i]);
  q.distractor_notes_he = p.map((i) => q.distractor_notes_he[i]);
  q.correct = p.indexOf(q.correct);
}

// ───────────── validation of questions ─────────────
const SKILLS = {
  sc: ['vocabulary', 'connectors', 'prepositions', 'verb-forms', 'academic-expressions', 'complex-structures', 'logic', 'collocations'],
  rs: ['synonyms', 'paraphrase', 'cause-effect', 'conditionals', 'passive-active', 'negation', 'comparison', 'complex-structures', 'contrast', 'time-sequence'],
  rc: ['main-idea', 'detail', 'inference', 'vocab-in-context', 'purpose', 'reference', 'tone'],
};
const allQ = [...sc, ...rs, ...rc];
const seenStem = new Map();
for (const q of allQ) {
  const checks = {};
  checks.difficulty = [1, 2, 3, 4].includes(q.difficulty);
  checks.skill = SKILLS[q.type].includes(q.skill);
  checks.four_options = q.options.length === 4 && q.options.every((o) => o && o.length > 0);
  checks.distinct_options = new Set(q.options.map(norm)).size === 4;
  checks.single_key = Number.isInteger(q.correct) && q.correct >= 0 && q.correct <= 3;
  checks.hebrew_explanation = HEB.test(q.explanation_he ?? '') && (q.explanation_he ?? '').length >= 15;
  const distractors = q.distractor_notes_he.filter((_, i) => i !== q.correct);
  checks.distractor_explanations = distractors.every((n) => HEB.test(n));
  checks.english_content = !HEB.test(q.stem + q.options.join(''));
  if (q.type === 'sc') {
    checks.one_blank = (q.stem.match(/___/g) ?? []).length === 1;
  }
  if (q.type === 'rs') {
    checks.options_are_sentences = q.options.every((o) => /^[A-Z"'].*[.!?]$/.test(o));
  }
  if (q.type === 'rc') {
    const p = passages.find((x) => x.id === q.passage_id);
    checks.evidence_in_passage = !!p && !!q.evidence && p.body.replace(/\s+/g, ' ').includes(q.evidence.replace(/\s+/g, ' '));
  }
  // duplicate / near-duplicate detection
  // RC stems such as "What is the passage mainly about?" repeat legitimately across passages
  const key = q.type === 'rc' ? `${q.passage_id}|${norm(q.stem)}|${q.options.map(norm).join('|')}` : norm(q.stem);
  checks.unique = !seenStem.has(key);
  seenStem.set(key, q.id);
  for (const [k, v] of Object.entries(checks)) if (!v) flag(q.id, 'error', `${q.type} (${q.file}) "${q.stem.slice(0, 60)}…": failed ${k}`);
  // item-writing heuristics → warnings (needs_review)
  const lens = q.options.map((o) => o.length);
  const others = lens.filter((_, i) => i !== q.correct);
  const warn = {};
  warn.key_not_longest_outlier = !(lens[q.correct] > 1.6 * Math.max(...others) && lens[q.correct] - Math.max(...others) > 25);
  if (q.type === 'rs') warn.options_not_copy_of_original = !q.options.some((o) => norm(o) === norm(q.stem));
  for (const [k, v] of Object.entries(warn)) if (!v) flag(q.id, 'warn', `${q.type} "${q.stem.slice(0, 60)}…": ${k}`);
  q.checks = { ...checks, ...warn };
}
// near-duplicates within each type (O(n²) but n is small)
for (const type of ['sc', 'rs', 'rc']) {
  const list = allQ.filter((q) => q.type === type).map((q) => ({ q, t: tokens(q.stem + ' ' + q.options[q.correct]) }));
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      if (type === 'rc' && list[i].q.passage_id !== list[j].q.passage_id) continue;
      const s = jaccard(list[i].t, list[j].t);
      if (s >= 0.8) {
        flag(list[j].q.id, 'error', `${type}: near-duplicate of ${list[i].q.id} (similarity ${s.toFixed(2)})`);
        list[j].q.checks.near_duplicate_free = false;
      }
    }
}
for (const p of passages) {
  const qs = rc.filter((q) => q.passage_id === p.id);
  const checks = {
    has_questions: qs.length >= 4,
    question_types_mix: new Set(qs.map((q) => q.skill)).size >= 3,
    length: p.word_count >= 150 && p.word_count <= 700,
    english_only: !HEB.test(p.body),
    difficulty: [1, 2, 3, 4].includes(p.difficulty),
    unique_id: passages.filter((x) => x.id === p.id).length === 1,
  };
  for (const [k, v] of Object.entries(checks)) if (!v) flag(p.id, 'error', `passage ${p.id} "${p.title}": failed ${k} (${p.word_count} words, ${qs.length} questions)`);
  p.checks = checks;
}

// answer-key balance per type
for (const type of ['sc', 'rs', 'rc']) {
  const counts = [0, 0, 0, 0];
  allQ.filter((q) => q.type === type).forEach((q) => counts[q.correct]++);
  const n = counts.reduce((a, b) => a + b, 0);
  if (n && Math.max(...counts) / n > 0.4) flag(type, 'warn', `${type}: answer key unbalanced ${counts.join('/')}`);
}

const statusOf = (id, checks) => {
  if (issues.some((i) => i.id === id && i.level === 'error')) return 'failed';
  if (issues.some((i) => i.id === id && i.level === 'warn')) return 'needs_review';
  return 'passed';
};
for (const v of vocab) v.status = statusOf(v.id, v.checks);
for (const q of allQ) q.status = statusOf(q.id, q.checks);
for (const p of passages) p.status = statusOf(p.id, p.checks);

// ───────────── pools & mock exams ─────────────
// Reserve a fixed share of items for the exam pool so mock exams always measure performance on unseen questions.
function reserve(list, every) {
  for (const d of [1, 2, 3, 4]) {
    list.filter((q) => q.difficulty === d && q.status !== 'failed').forEach((q, i) => { q.pool = i % every === every - 1 ? 'exam' : 'practice'; });
  }
  list.forEach((q) => { q.pool ??= 'practice'; });
}
reserve(sc, 3);
reserve(rs, 3);
// passages: every 5th passage (by difficulty) goes to the exam pool
for (const d of [1, 2, 3, 4]) passages.filter((p) => p.difficulty === d && p.status !== 'failed').forEach((p, i) => { p.pool = i % 5 === 4 ? 'exam' : 'practice'; });
passages.forEach((p) => { p.pool ??= 'practice'; });
rc.forEach((q) => { q.pool = passages.find((p) => p.id === q.passage_id).pool; });

// Exam blueprint per NITE's published guidelines (verified Dec 2026): scored sections are
// sentence completion (4 q / 4 min), restatement (3 q / 6 min), reading comprehension (5 q / 15 min);
// a test has 6 scored sections (3 SC, 2 RS, 1 RC = 23 questions). Section ORDER and the difficulty
// progression below are our own approximation — NITE adapts between sections and does not publish the order.
function take(list, n, used, pred) {
  const pick = [];
  for (const q of list) {
    if (pick.length === n) break;
    if (!used.has(q.id) && pred(q)) { pick.push(q); used.add(q.id); }
  }
  return pick;
}
const usedExam = new Set();
const mockExams = [];
const examSc = sc.filter((q) => q.pool === 'exam' && q.status !== 'failed');
const examRs = rs.filter((q) => q.pool === 'exam' && q.status !== 'failed');
const examPassages = passages.filter((p) => p.pool === 'exam' && p.status !== 'failed').sort((a, b) => a.difficulty - b.difficulty);
const byDiff = (lo, hi) => (q) => q.difficulty >= lo && q.difficulty <= hi;
for (let e = 0; e < 12; e++) {
  const s1 = take(examSc, 4, usedExam, byDiff(1, 2));
  const r1 = take(examRs, 3, usedExam, byDiff(1, 3));
  const s2 = take(examSc, 4, usedExam, byDiff(2, 3));
  const passage = examPassages[e];
  const s3 = take(examSc, 4, usedExam, byDiff(3, 4));
  const r2 = take(examRs, 3, usedExam, byDiff(2, 4));
  if ([s1, s2, s3].some((s) => s.length < 4) || [r1, r2].some((s) => s.length < 3) || !passage) break;
  const pq = rc.filter((q) => q.passage_id === passage.id).slice(0, 5);
  mockExams.push({
    id: `mock-${String(e + 1).padStart(2, '0')}`, title: `מבחן סימולציה מלא ${e + 1}`, kind: 'full', sort: e + 1,
    description: '6 פרקים, 23 שאלות, כ-39 דקות. מבנה לפי ההנחיות שפרסם מאל"ו; סדר הפרקים והשאלות – מקורי.',
    sections: [
      { type: 'sc', title: 'השלמת משפטים', minutes: 4, question_ids: s1.map((q) => q.id) },
      { type: 'rs', title: 'ניסוח מחדש', minutes: 6, question_ids: r1.map((q) => q.id) },
      { type: 'sc', title: 'השלמת משפטים', minutes: 4, question_ids: s2.map((q) => q.id) },
      { type: 'rc', title: 'הבנת הנקרא', minutes: 15, passage_id: passage.id, question_ids: pq.map((q) => q.id) },
      { type: 'sc', title: 'השלמת משפטים', minutes: 4, question_ids: s3.map((q) => q.id) },
      { type: 'rs', title: 'ניסוח מחדש', minutes: 6, question_ids: r2.map((q) => q.id) },
    ],
  });
}
// Short practice tests: built from what is left in the exam pool (still unseen in practice mode)
for (let e = 0; e < 12; e++) {
  const s1 = take(examSc, 4, usedExam, () => true);
  const r1 = take(examRs, 3, usedExam, () => true);
  if (s1.length < 4 || r1.length < 3) break;
  mockExams.push({
    id: `short-${String(e + 1).padStart(2, '0')}`, title: `מבחן קצר ${e + 1}`, kind: 'short', sort: 100 + e,
    description: 'פרק השלמת משפטים ופרק ניסוח מחדש – 7 שאלות, 10 דקות, בתנאי מבחן.',
    sections: [
      { type: 'sc', title: 'השלמת משפטים', minutes: 4, question_ids: s1.map((q) => q.id) },
      { type: 'rs', title: 'ניסוח מחדש', minutes: 6, question_ids: r1.map((q) => q.id) },
    ],
  });
}

// ───────────── output ─────────────
const ok = (x) => x.status !== 'failed';
const sql = [];
sql.push('-- GENERATED by scripts/build-content.mjs — do not edit by hand.');
sql.push('begin;');
sql.push('delete from public.mock_exams; delete from public.content_validation;');
for (const v of vocab.filter(ok)) {
  sql.push(`insert into public.vocab_words (id, word, pos, ipa, he, example, example_he, synonyms, collocations, level, topic, freq_band, validation_status) values (${[
    sqlStr(v.id), sqlStr(v.word), sqlStr(v.pos), sqlStr(v.ipa), sqlStr(v.he), sqlStr(v.example), sqlStr(v.example_he), sqlArr(v.synonyms), sqlArr(v.collocations), v.level, sqlStr(v.topic), v.freq_band, sqlStr(v.status),
  ].join(',')}) on conflict (id) do update set word=excluded.word, pos=excluded.pos, ipa=excluded.ipa, he=excluded.he, example=excluded.example, example_he=excluded.example_he, synonyms=excluded.synonyms, collocations=excluded.collocations, level=excluded.level, topic=excluded.topic, freq_band=excluded.freq_band, validation_status=excluded.validation_status;`);
}
for (const p of passages.filter(ok)) {
  sql.push(`insert into public.passages (id, title, topic, difficulty, body, word_count, pool, validation_status) values (${[
    sqlStr(p.id), sqlStr(p.title), sqlStr(p.topic), p.difficulty, sqlStr(p.body), p.word_count, sqlStr(p.pool), sqlStr(p.status),
  ].join(',')}) on conflict (id) do update set title=excluded.title, topic=excluded.topic, difficulty=excluded.difficulty, body=excluded.body, word_count=excluded.word_count, pool=excluded.pool, validation_status=excluded.validation_status;`);
}
for (const q of allQ.filter(ok)) {
  if (q.type === 'rc' && !passages.find((p) => p.id === q.passage_id && ok(p))) continue;
  sql.push(`insert into public.questions (id, type, difficulty, skill, stem, options, correct, explanation_he, distractor_notes_he, passage_id, evidence, pool, validation_status) values (${[
    sqlStr(q.id), sqlStr(q.type), q.difficulty, sqlStr(q.skill), sqlStr(q.stem), sqlArr(q.options), q.correct, sqlStr(q.explanation_he), sqlArr(q.distractor_notes_he), sqlStr(q.passage_id ?? null), sqlStr(q.evidence ?? null), sqlStr(q.pool), sqlStr(q.status),
  ].join(',')}) on conflict (id) do update set type=excluded.type, difficulty=excluded.difficulty, skill=excluded.skill, stem=excluded.stem, options=excluded.options, correct=excluded.correct, explanation_he=excluded.explanation_he, distractor_notes_he=excluded.distractor_notes_he, passage_id=excluded.passage_id, evidence=excluded.evidence, pool=excluded.pool, validation_status=excluded.validation_status;`);
}
for (const m of mockExams) {
  sql.push(`insert into public.mock_exams (id, title, kind, description, sections, sort) values (${[sqlStr(m.id), sqlStr(m.title), sqlStr(m.kind), sqlStr(m.description), sqlStr(JSON.stringify(m.sections)) + '::jsonb', m.sort].join(',')});`);
}
const valRows = [
  ...vocab.map((v) => ({ id: v.id, type: 'vocab', status: v.status, checks: v.checks })),
  ...allQ.map((q) => ({ id: q.id, type: q.type, status: q.status, checks: q.checks })),
  ...passages.map((p) => ({ id: p.id, type: 'passage', status: p.status, checks: p.checks })),
];
for (const r of valRows) {
  sql.push(`insert into public.content_validation (content_id, content_type, status, checks, validator_version) values (${[sqlStr(r.id), sqlStr(r.type), sqlStr(r.status), sqlStr(JSON.stringify(r.checks)) + '::jsonb', sqlStr(VALIDATOR_VERSION)].join(',')});`);
}
sql.push('commit;');
fs.writeFileSync(path.join(ROOT, 'supabase', 'seed.sql'), sql.join('\n') + '\n');

const count = (list) => ({ total: list.length, passed: list.filter((x) => x.status === 'passed').length, needs_review: list.filter((x) => x.status === 'needs_review').length, failed: list.filter((x) => x.status === 'failed').length });
const stats = {
  vocab: { ...count(vocab), byLevel: [1, 2, 3].map((l) => vocab.filter((v) => v.level === l).length), withIPA: vocab.filter((v) => v.ipa).length },
  sc: { ...count(sc), byDifficulty: [1, 2, 3, 4].map((d) => sc.filter((q) => q.difficulty === d).length), examPool: sc.filter((q) => q.pool === 'exam').length },
  rs: { ...count(rs), byDifficulty: [1, 2, 3, 4].map((d) => rs.filter((q) => q.difficulty === d).length), examPool: rs.filter((q) => q.pool === 'exam').length },
  rc: { ...count(rc), passages: passages.length, examPassages: passages.filter((p) => p.pool === 'exam').length },
  mockExams: { full: mockExams.filter((m) => m.kind === 'full').length, short: mockExams.filter((m) => m.kind === 'short').length },
};
fs.mkdirSync(C('build'), { recursive: true });
fs.writeFileSync(C('build', 'stats.json'), JSON.stringify(stats, null, 2));
const report = [
  `# Content validation report (validator ${VALIDATOR_VERSION})`, '',
  '```json', JSON.stringify(stats, null, 2), '```', '',
  '## Automated checks', '',
  '- Questions: 4 non-empty distinct options, exactly one key (index 0–3), Hebrew explanation, a Hebrew note for every distractor, English-only stem/options, known skill tag, difficulty 1–4, exactly one blank (SC), full-sentence options (RS), evidence sentence found verbatim in the passage (RC), exact and near-duplicate detection (token Jaccard ≥ 0.8), key-length outlier warning, answer-key balance.',
  '- Vocabulary: required fields, Hebrew translation + Hebrew example translation present, example uses the word, unique headword, IPA generated from CMUdict.',
  '- Passages: 150–700 words, ≥ 4 questions covering ≥ 3 question kinds, English only.',
  '- Items that fail are excluded from the seed. Items with warnings are seeded as `needs_review`.',
  '- Automated checks cannot prove linguistic correctness; every item was written and reviewed by the author, and the per-item record lives in the `content_validation` table.',
  '', '## Issues', '',
  ...(issues.length ? issues.map((i) => `- **${i.level}** \`${i.id}\` — ${i.msg}`) : ['None.']),
];
fs.writeFileSync(C('build', 'report.md'), report.join('\n') + '\n');

console.log(JSON.stringify(stats, null, 2));
const errors = issues.filter((i) => i.level === 'error');
console.log(`${errors.length} errors, ${issues.length - errors.length} warnings → content/build/report.md`);
for (const e of errors.slice(0, 40)) console.log('  ✗', e.msg);
if (STRICT && errors.length) process.exit(1);
