# AMIRNET PRO

A Hebrew, RTL, mobile-first study platform for the Israeli AMIRNET English exam (target: 134+ / exemption).
React + TypeScript + Vite on the front end, Supabase (Postgres + Auth + Row Level Security) as the single source of truth, installable as a PWA.

> **Not affiliated with NITE (מאל"ו).** All questions, passages and mock exams are original practice material written for this app, not official AMIRNET items. Every score the app shows is an *internal estimate*; NITE's scoring formula is not published and is not reproduced here.

---

## What's inside

| Area | What it does |
|---|---|
| Auth | Email + password register / login / logout, password reset by email, change password, optional Google sign-in (off by default, see below). |
| Onboarding & placement | Preferences (target score, daily minutes, study days, exam date, reminder time) and an adaptive 20-question placement test with per-section internal estimates, strengths/weaknesses and a starting plan. |
| Personal plan | Daily plan regenerated from real data (weak skills, due reviews, open mistakes), adjustable time split, weekly goals, streaks, weekly report, calendar reminder (`.ics`). |
| Vocabulary | 1,041 academic words in 3 levels: Hebrew translation, IPA, part of speech, example + Hebrew translation, synonyms, collocations. Intro cards, 5 exercise types, Known / Learning / Difficult marking, personal list, SM-2-style spaced repetition with a daily review and a long-term-retention metric. |
| Practice | Sentence completion and restatements in Learning mode (instant feedback, Hebrew explanation, why each distractor is wrong) or Exam mode (timer, feedback at the end). Adaptive difficulty from per-skill Elo ratings. |
| Reading | 50 passages × 5 questions (main idea, detail, inference, vocabulary in context, purpose) with evidence sentences; Learning mode or a 15-minute exam mode. |
| Mock exams | 6 full + 4 short mocks from a held-out question pool that never appears in regular practice. Per-section timers, auto-advance, no returning to a closed section, resume after refresh, auto-submit, full results + review. |
| Mistakes | Every wrong answer is saved; an item counts as mastered after 2 consecutive correct answers; dedicated mistakes practice. |
| Statistics | Only real stored activity: study time, accuracy by type, response times, mocks over time, vocabulary retention, improvement by skill, readiness criteria. Every chart has a table view. |
| Readiness | Never from one test: requires ≥3 full mocks, last 3 at the target, consistency across types, accuracy on unseen questions and under time pressure. Otherwise capped below "ready". |
| UI | Full RTL Hebrew UI, English content rendered LTR, light / dark / system theme, responsive mobile + desktop layouts. |

### Content counts (from `content/build/stats.json`)

- Vocabulary: **1,041** words (388 / 333 / 320 by level), all with IPA
- Sentence completion: **305** (100 held out for mocks)
- Restatements: **203** (67 held out for mocks)
- Reading: **50** passages, **250** questions (8 passages held out for mocks)
- Mocks: **6 full** (6 sections, 23 questions, 39 min) + **4 short**
- **1,849** validation records stored in `content_validation`

## Official exam facts vs. estimates

Shown in-app on the "על מבחן אמירנט" page.

- **Verified (nite.org.il):** section timings (SC 4 q / 4 min, RS 3 q / 6 min, RC 5 q / 15 min), a separate clock per section, no returning to a finished section, unused time is not carried over, unanswered = wrong, score scale 50–150, formula not published.
- **Third-party estimate:** the full-test blueprint (number and order of sections) used for the mocks.
- **Internal:** the score estimate (`50 + 100 × difficulty-weighted accuracy`) and placement estimates. They are labelled as internal everywhere they appear.

## Architecture

```
src/
  lib/supabase.ts     Supabase client (env-configured)
  lib/auth.tsx        session, profile, theme, password-recovery state
  lib/content.tsx     loads the content tables once per session
  lib/api.ts          all reads/writes of user data
  lib/srs.ts          spaced repetition (SM-2 variant)
  lib/adaptive.ts     question picker by skill rating / mistakes / unseen
  lib/planner.ts      daily plan + weekly goals
  lib/readiness.ts    readiness criteria
  lib/snapshot.ts     dashboard snapshot, plan regeneration
  lib/vocabQuiz.ts    vocabulary exercise generator
  pages/*             one file per area (Dashboard, Vocab, Practice, Reading, Exams, …)
supabase/migrations/  schema, RLS policies, triggers
supabase/seed.sql     generated content seed (do not edit by hand)
scripts/build-content.mjs  content validator + seed generator
content/              human-readable content sources (+ CMUdict for IPA, BSD licence)
```

**Database:** 15 tables.
- **Content (read-only to users):** `vocab_words`, `questions`, `passages`, `mock_exams`, `content_validation`.
- **User data:** `profiles`, `answers` (append-only), `user_vocab`, `mistakes`, `skill_ratings`, `learning_sessions`, `daily_progress`, `daily_plans`, `exam_attempts`, `readiness_snapshots`.

**Data rules:**
- Every user table has RLS `user_id = auth.uid()`.
- A `force_owner` trigger overwrites any client-supplied `user_id`.
- `anon` has no access at all.
- `authenticated` gets only the privileges the app needs.

**Triggers on `answers`:** update daily progress (Asia/Jerusalem day), skill ratings and the mistakes list on the server, so progress cannot drift between devices.

## Running locally

Requirements: Node 20+, Docker, Supabase CLI (`npx supabase`).

```bash
npm install
```

```bash
npx supabase start
```

```bash
npx supabase db reset
```

`supabase db reset` applies the migration and loads `supabase/seed.sql`.

Copy `.env.example` to `.env.local` and fill in the `API URL` and `anon key` printed by `supabase start`. Then:

```bash
npm run dev
```

Local emails (sign-up confirmation is off locally, password reset is on) appear in Mailpit at http://127.0.0.1:54324.

Other commands:

```bash
npx tsc -b && npx vitest run && npx oxlint src
```

```bash
npm run build
```

## Deploying

1. Create a Supabase project (free tier is enough to start).
2. Push the schema and content:
   ```bash
   npx supabase link --project-ref YOUR_REF
   ```
   ```bash
   npx supabase db push
   ```
   ```bash
   psql "$YOUR_DB_URL" -f supabase/seed.sql
   ```
3. In **Auth → URL configuration**, set Site URL to your domain and add `https://YOUR-DOMAIN/**` to the redirect URLs, so password-reset links work. Configure an SMTP sender for production email.
4. Build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set, and host `dist/` on any static host (Netlify, Vercel, Cloudflare Pages…) with an SPA fallback to `index.html`.

## External services: what is and isn't enabled

- **Google sign-in:** the code is in place but hidden. It needs your own Google Cloud OAuth client. Enable the Google provider in Supabase Auth, then set `VITE_ENABLE_GOOGLE=true`. Free.
- **Push notifications:** not enabled. They would require a server-side sender (e.g. a scheduled Edge Function with Web Push / VAPID keys). Instead, the plan page offers a recurring calendar reminder (`.ics`), which needs no external service.
- **Pronunciation audio:** uses the browser's built-in speech synthesis. No API, no cost.

## Editing content

Edit the text files in `content/` (one item per line, `|`-separated; `d` = difficulty 1–4, options and notes in order A–D, the note for the correct option left empty):

```
vocab/*.txt    word | pos | hebrew | example | example_he | synonyms | collocations | topic | freq
sc/*.txt       d|skill|stem with ___|A|B|C|D|correct(1-4)|explanation_he|noteA|noteB|noteC|noteD
rs/*.txt       d|skill|original sentence|A|B|C|D|correct(1-4)|explanation_he|noteA|noteB|noteC|noteD
reading/*.txt  ### id | title | topic | difficulty
               <passage paragraphs>
               Q|kind|d|stem|o1|o2|o3|o4|correct|explanation_he|evidence (verbatim from passage)|n1|n2|n3|n4
```

Then:

```bash
node scripts/build-content.mjs
```

```bash
npx supabase db reset
```

The build validates every item:
- answer key and option count;
- Hebrew explanations, including a note for every wrong option;
- duplicates and near-duplicates;
- reading evidence must appear verbatim in the passage;
- examples must contain the word;
- answer-length bias.

It writes `content/build/report.md`. Items with errors are excluded from the seed.

**Honest note:** all content was written with AI assistance and passed these automated checks. It has **not** been reviewed by a human English teacher. A human review pass is recommended before using it with students beyond personal practice.

## Testing status

Verified end-to-end with Playwright against a local Supabase, on mobile (390 px) and desktop (1366 px) viewports:

- **Auth:** registration → onboarding; login with a wrong password (error shown) and a correct one; logout (private routes redirect to login); password reset via the emailed link → new password works, old one rejected; password change from the profile page.
- **Data separation:** two accounts. Each sees only its own rows in every user table. Cross-user update/delete is blocked. A forged `user_id` on insert is rewritten to the caller. Content is read-only. Anonymous access is denied.
- **Persistence:** reload, logout/login, and a fresh browser context ("another device") all show the same progress.
- **Learning flows:**
  - placement;
  - new-words and review vocabulary sessions (SRS scheduling written to the DB);
  - SC Learning mode and RS Exam mode;
  - reading in Learning and Exam mode;
  - mistakes practice.
- **Mocks:**
  - Full mock: per-section timeout auto-advance, early section end, resume after refresh with the timer still running, auto-submit, results.
  - Short mock.
- **Plan, stats and UI:** time-split edit, `.ics` reminder download, stats table view, dark mode persisted across reloads, no horizontal overflow on any route.
- **PWA:** production build has a valid manifest (RTL / Hebrew, maskable icon); the service worker activates and controls the page; the app shell loads offline. Learning itself needs a connection, because progress is saved on the server.
- **Automated:** `tsc` clean, 16 unit tests (SRS, planner, readiness, scoring) pass, `oxlint` shows warnings only.

**Not verified:**
- Google sign-in (needs your credentials).
- Real email delivery in production (needs SMTP).
- Behaviour on physical iOS / Android devices; "add to home screen" was checked only through the manifest and service worker.
