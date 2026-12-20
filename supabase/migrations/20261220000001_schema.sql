-- AMIRNET PRO — core schema
-- Content tables are readable by signed-in users and writable only by the service role (seed/admin).
-- Student tables are protected by Row Level Security: a user can only ever see/modify rows where user_id = auth.uid().

create extension if not exists pg_trgm;

-- ───────────────────────────── CONTENT ─────────────────────────────

create table public.vocab_words (
  id            text primary key,
  word          text not null unique,
  pos           text not null,
  ipa           text,
  he            text not null,
  example       text not null,
  example_he    text not null,
  synonyms      text[] not null default '{}',
  collocations  text[] not null default '{}',
  level         smallint not null check (level between 1 and 3),   -- 1 Intermediate, 2 Upper-Intermediate, 3 Advanced
  topic         text not null default 'general',
  freq_band     smallint not null default 2 check (freq_band between 1 and 3), -- 1 very common in academic texts … 3 less common
  source        text not null default 'original',
  validation_status text not null default 'pending' check (validation_status in ('pending','passed','failed','needs_review')),
  created_at    timestamptz not null default now()
);
create index on public.vocab_words (level);
create index on public.vocab_words (topic);

create table public.passages (
  id          text primary key,
  title       text not null,
  topic       text not null,
  difficulty  smallint not null check (difficulty between 1 and 4),
  body        text not null,
  word_count  int not null,
  pool        text not null default 'practice' check (pool in ('practice','exam')),
  source      text not null default 'original',
  is_official boolean not null default false,
  validation_status text not null default 'pending' check (validation_status in ('pending','passed','failed','needs_review')),
  created_at  timestamptz not null default now()
);

create table public.questions (
  id          text primary key,
  type        text not null check (type in ('sc','rs','rc')),   -- sentence completion, restatement, reading comprehension
  difficulty  smallint not null check (difficulty between 1 and 4), -- 1 Intermediate … 4 Expert
  skill       text not null,                                      -- e.g. connectors, vocabulary, passive, inference
  stem        text not null,
  options     text[] not null check (array_length(options, 1) = 4),
  correct     smallint not null check (correct between 0 and 3),
  explanation_he text not null,
  distractor_notes_he text[] not null default '{}',
  hint_he     text,
  passage_id  text references public.passages(id) on delete cascade,
  evidence    text,                                               -- RC: the supporting sentence from the passage
  pool        text not null default 'practice' check (pool in ('practice','exam')),
  source      text not null default 'original',
  is_official boolean not null default false,
  validation_status text not null default 'pending' check (validation_status in ('pending','passed','failed','needs_review')),
  created_at  timestamptz not null default now(),
  check (type <> 'rc' or passage_id is not null)
);
create index on public.questions (type, difficulty);
create index on public.questions (passage_id);
create index on public.questions (pool);

create table public.mock_exams (
  id          text primary key,
  title       text not null,
  kind        text not null check (kind in ('full','short')),
  description text,
  sections    jsonb not null,   -- [{ "type":"sc", "title":"…", "minutes":4, "question_ids":[…], "passage_id":null }]
  sort        int not null default 0,
  is_official boolean not null default false
);

create table public.content_validation (
  content_id   text primary key,
  content_type text not null,
  status       text not null check (status in ('passed','failed','needs_review')),
  checks       jsonb not null,
  validator_version text not null,
  validated_at timestamptz not null default now()
);

-- ───────────────────────────── STUDENT DATA ─────────────────────────────

create table public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  display_name   text,
  target_score   int not null default 134 check (target_score between 50 and 150),
  daily_minutes  int not null default 45 check (daily_minutes between 10 and 240),
  study_days     int[] not null default '{0,1,2,3,4,5,6}',   -- 0 = Sunday
  exam_date      date,
  level_estimate int check (level_estimate between 50 and 150),  -- internal estimate, NOT an official score
  start_difficulty smallint not null default 2 check (start_difficulty between 1 and 4),
  placement_done boolean not null default false,
  placement_result jsonb,
  plan_prefs     jsonb not null default '{}'::jsonb,
  reminder_time  time,
  theme          text not null default 'system' check (theme in ('system','light','dark')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.learning_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity     text not null,          -- vocab_review, vocab_new, sc, rs, rc, mistakes, placement, exam
  mode         text not null check (mode in ('learning','exam','review','placement')),
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  duration_sec int not null default 0 check (duration_sec >= 0 and duration_sec <= 6*3600),
  total        int not null default 0,
  correct      int not null default 0,
  meta         jsonb not null default '{}'::jsonb
);
create index on public.learning_sessions (user_id, started_at desc);

create table public.answers (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id   uuid references public.learning_sessions(id) on delete set null,
  exam_attempt_id uuid,
  item_kind    text not null check (item_kind in ('question','vocab')),
  question_id  text references public.questions(id) on delete cascade,
  word_id      text references public.vocab_words(id) on delete cascade,
  qtype        text not null check (qtype in ('sc','rs','rc','vocab')),
  skill        text,
  difficulty   smallint,
  exercise     text,                   -- vocab: flashcard | en_he | he_en | fill | context
  selected     smallint,
  is_correct   boolean not null,
  response_ms  int check (response_ms is null or response_ms between 0 and 3600000),
  mode         text not null check (mode in ('learning','exam','review','placement')),
  activity     text,                   -- which study activity produced it (vocab_review, vocab_new, sc, rs, rc, mistakes, exam, placement)
  meta         jsonb not null default '{}'::jsonb,  -- e.g. vocab review interval at time of answer (for long-term retention)
  first_seen   boolean not null default false,  -- first time this student ever answered this item
  created_at   timestamptz not null default now(),
  check ((item_kind = 'question' and question_id is not null) or (item_kind = 'vocab' and word_id is not null))
);
create index on public.answers (user_id, created_at desc);
create index on public.answers (user_id, question_id);
create index on public.answers (user_id, word_id);

create table public.user_vocab (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  word_id      text not null references public.vocab_words(id) on delete cascade,
  status       text not null default 'learning' check (status in ('learning','known','difficult')),
  ease         real not null default 2.5,
  interval_days real not null default 0,
  reps         int not null default 0,
  lapses       int not null default 0,
  due_at       timestamptz not null default now(),
  first_seen_at timestamptz not null default now(),
  last_reviewed_at timestamptz,
  correct_count int not null default 0,
  wrong_count  int not null default 0,
  in_my_list   boolean not null default false,
  manual_status boolean not null default false,
  primary key (user_id, word_id)
);
create index on public.user_vocab (user_id, due_at);

create table public.mistakes (
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id   text not null references public.questions(id) on delete cascade,
  qtype         text not null,
  skill         text,
  wrong_count   int not null default 0,
  correct_streak int not null default 0,
  first_wrong_at timestamptz not null default now(),
  last_wrong_at timestamptz not null default now(),
  last_attempt_at timestamptz not null default now(),
  last_selected smallint,
  mastered_at   timestamptz,
  primary key (user_id, question_id)
);
create index on public.mistakes (user_id, mastered_at);

create table public.skill_ratings (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill     text not null,            -- 'sc', 'rs', 'rc', 'vocab' and 'sc:connectors', 'rc:inference', …
  rating    real not null default 1000,
  n         int not null default 0,
  correct   int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, skill)
);

create table public.daily_progress (
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day            date not null,
  questions      int not null default 0,
  correct        int not null default 0,
  words_reviewed int not null default 0,
  words_correct  int not null default 0,
  new_words      int not null default 0,
  study_seconds  int not null default 0,
  primary key (user_id, day)
);

create table public.daily_plans (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day          date not null,
  tasks        jsonb not null,
  focus        jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table public.exam_attempts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exam_id       text not null references public.mock_exams(id),
  status        text not null default 'in_progress' check (status in ('in_progress','completed','abandoned')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  current_section int not null default 0,
  section_started_at timestamptz not null default now(),
  answers       jsonb not null default '{}'::jsonb,   -- { question_id: selected_index }
  flagged       jsonb not null default '[]'::jsonb,
  section_seconds jsonb not null default '[]'::jsonb,
  results       jsonb,
  correct       int,
  total         int,
  est_score     int,
  duration_sec  int
);
create index on public.exam_attempts (user_id, started_at desc);

create table public.readiness_snapshots (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day        date not null,
  readiness  int not null check (readiness between 0 and 100),
  est_score  int,
  details    jsonb not null default '{}'::jsonb,
  primary key (user_id, day)
);

-- ───────────────────────────── RLS ─────────────────────────────

alter table public.vocab_words enable row level security;
alter table public.passages enable row level security;
alter table public.questions enable row level security;
alter table public.mock_exams enable row level security;
alter table public.content_validation enable row level security;

create policy "content readable by signed-in users" on public.vocab_words for select to authenticated using (true);
create policy "content readable by signed-in users" on public.passages for select to authenticated using (true);
create policy "content readable by signed-in users" on public.questions for select to authenticated using (true);
create policy "content readable by signed-in users" on public.mock_exams for select to authenticated using (true);
create policy "content readable by signed-in users" on public.content_validation for select to authenticated using (true);

alter table public.profiles enable row level security;
create policy "own profile select" on public.profiles for select to authenticated using (id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "own profile insert" on public.profiles for insert to authenticated with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['learning_sessions','answers','user_vocab','mistakes','skill_ratings','daily_progress','daily_plans','exam_attempts','readiness_snapshots']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- answers are an append-only log
revoke update, delete on public.answers from authenticated, anon;
-- no anonymous access to anything
revoke all on all tables in schema public from anon;

-- ───────────────────────────── TRIGGERS ─────────────────────────────

-- profile row on sign-up
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- Local calendar day for Israeli students
create or replace function public.local_day(ts timestamptz) returns date language sql immutable as $$
  select (ts at time zone 'Asia/Jerusalem')::date
$$;

-- Item difficulty → Elo-style rating
create or replace function public.difficulty_rating(d smallint) returns real language sql immutable as $$
  select case coalesce(d, 2) when 1 then 850 when 2 then 1000 when 3 then 1150 else 1300 end::real
$$;

create or replace function public.bump_skill(p_user uuid, p_skill text, p_diff smallint, p_correct boolean)
returns void language plpgsql as $$
declare r real; cnt int; expected real; k real;
begin
  insert into public.skill_ratings (user_id, skill) values (p_user, p_skill) on conflict do nothing;
  select rating, n into r, cnt from public.skill_ratings where user_id = p_user and skill = p_skill for update;
  expected := 1.0 / (1.0 + power(10, (public.difficulty_rating(p_diff) - r) / 400.0));
  k := greatest(16, 64 / sqrt(cnt + 1));
  update public.skill_ratings
     set rating = least(1600, greatest(600, r + k * ((case when p_correct then 1 else 0 end) - expected))),
         n = n + 1,
         correct = correct + (case when p_correct then 1 else 0 end),
         updated_at = now()
   where user_id = p_user and skill = p_skill;
end $$;

-- Every answer updates: first_seen flag, daily progress, adaptive skill ratings, mistake history.
create or replace function public.on_answer_before() returns trigger language plpgsql as $$
begin
  new.user_id := auth.uid();  -- never trust client-provided user id
  if new.item_kind = 'question' then
    new.first_seen := not exists (select 1 from public.answers a where a.user_id = new.user_id and a.question_id = new.question_id);
    select q.type, q.skill, q.difficulty into new.qtype, new.skill, new.difficulty from public.questions q where q.id = new.question_id;
  else
    new.first_seen := not exists (select 1 from public.answers a where a.user_id = new.user_id and a.word_id = new.word_id);
    new.qtype := 'vocab';
    select w.level into new.difficulty from public.vocab_words w where w.id = new.word_id;
  end if;
  return new;
end $$;
create trigger answers_before before insert on public.answers for each row execute function public.on_answer_before();

create or replace function public.on_answer_after() returns trigger language plpgsql as $$
declare d date := public.local_day(new.created_at);
begin
  if new.item_kind = 'question' then
    insert into public.daily_progress (user_id, day, questions, correct)
    values (new.user_id, d, 1, case when new.is_correct then 1 else 0 end)
    on conflict (user_id, day) do update set questions = daily_progress.questions + 1,
      correct = daily_progress.correct + (case when new.is_correct then 1 else 0 end);

    -- placement answers calibrate the rating as well; review of known mistakes is excluded to avoid inflation
    if new.mode <> 'review' or new.first_seen then
      perform public.bump_skill(new.user_id, new.qtype, new.difficulty, new.is_correct);
      if new.skill is not null then
        perform public.bump_skill(new.user_id, new.qtype || ':' || new.skill, new.difficulty, new.is_correct);
      end if;
    end if;

    if not new.is_correct then
      insert into public.mistakes (user_id, question_id, qtype, skill, wrong_count, correct_streak, last_selected)
      values (new.user_id, new.question_id, new.qtype, new.skill, 1, 0, new.selected)
      on conflict (user_id, question_id) do update set
        wrong_count = mistakes.wrong_count + 1, correct_streak = 0, last_wrong_at = now(),
        last_attempt_at = now(), last_selected = new.selected, mastered_at = null;
    else
      -- mastered after two consecutive correct answers following the last mistake
      update public.mistakes set
        correct_streak = correct_streak + 1, last_attempt_at = now(),
        mastered_at = case when correct_streak + 1 >= 2 and mastered_at is null then now() else mastered_at end
      where user_id = new.user_id and question_id = new.question_id;
    end if;
  else
    insert into public.daily_progress (user_id, day, words_reviewed, words_correct, new_words)
    -- placement vocabulary items measure level; they are not words the student has started learning
    values (new.user_id, d, 1, case when new.is_correct then 1 else 0 end, case when new.first_seen and new.mode <> 'placement' then 1 else 0 end)
    on conflict (user_id, day) do update set words_reviewed = daily_progress.words_reviewed + 1,
      words_correct = daily_progress.words_correct + (case when new.is_correct then 1 else 0 end),
      new_words = daily_progress.new_words + (case when new.first_seen and new.mode <> 'placement' then 1 else 0 end);
    perform public.bump_skill(new.user_id, 'vocab', new.difficulty, new.is_correct);
  end if;
  return new;
end $$;
create trigger answers_after after insert on public.answers for each row execute function public.on_answer_after();

-- Study time is credited when a session is closed (ended_at set for the first time).
create or replace function public.on_session_end() returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id;
  if old.ended_at is null and new.ended_at is not null then
    new.duration_sec := least(greatest(0, extract(epoch from (new.ended_at - new.started_at))::int), 6*3600);
    insert into public.daily_progress (user_id, day, study_seconds)
    values (new.user_id, public.local_day(new.started_at), new.duration_sec)
    on conflict (user_id, day) do update set study_seconds = daily_progress.study_seconds + new.duration_sec;
  end if;
  return new;
end $$;
create trigger sessions_end before update on public.learning_sessions for each row execute function public.on_session_end();

create or replace function public.force_owner() returns trigger language plpgsql as $$
begin new.user_id := auth.uid(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['learning_sessions','user_vocab','daily_plans','exam_attempts','readiness_snapshots']
  loop
    execute format('create trigger force_owner before insert on public.%I for each row execute function public.force_owner()', t);
  end loop;
end $$;

-- Least privilege: start from nothing (Supabase's defaults include TRUNCATE etc.), then grant only what the app needs.
revoke all on all tables in schema public from authenticated;
grant select on public.vocab_words, public.passages, public.questions, public.mock_exams, public.content_validation to authenticated;
grant select, insert, update, delete on public.profiles, public.learning_sessions, public.user_vocab, public.mistakes,
  public.skill_ratings, public.daily_progress, public.daily_plans, public.exam_attempts, public.readiness_snapshots to authenticated;
grant select, insert on public.answers to authenticated;
