export type QType = 'sc' | 'rs' | 'rc';
export type Mode = 'learning' | 'exam' | 'review' | 'placement';
export type Activity = 'vocab_review' | 'vocab_new' | 'sc' | 'rs' | 'rc' | 'mistakes' | 'exam' | 'placement';

export interface VocabWord {
  id: string;
  word: string;
  pos: string;
  ipa: string | null;
  he: string;
  example: string;
  example_he: string;
  synonyms: string[];
  collocations: string[];
  level: 1 | 2 | 3;
  topic: string;
  freq_band: number;
}

export interface Question {
  id: string;
  type: QType;
  difficulty: 1 | 2 | 3 | 4;
  skill: string;
  stem: string;
  options: string[];
  correct: number;
  explanation_he: string;
  distractor_notes_he: string[];
  hint_he: string | null;
  passage_id: string | null;
  evidence: string | null;
  pool: 'practice' | 'exam';
  validation_status: string;
}

export interface Passage {
  id: string;
  title: string;
  topic: string;
  difficulty: 1 | 2 | 3 | 4;
  body: string;
  word_count: number;
  pool: 'practice' | 'exam';
}

export interface ExamSection {
  type: QType;
  title: string;
  minutes: number;
  question_ids: string[];
  passage_id?: string | null;
}

export interface MockExam {
  id: string;
  title: string;
  kind: 'full' | 'short';
  description: string | null;
  sections: ExamSection[];
  sort: number;
}

export interface Profile {
  id: string;
  display_name: string | null;
  target_score: number;
  daily_minutes: number;
  study_days: number[];
  exam_date: string | null;
  level_estimate: number | null;
  start_difficulty: number;
  placement_done: boolean;
  placement_result: PlacementResult | null;
  plan_prefs: Record<string, number>;
  reminder_time: string | null;
  theme: 'system' | 'light' | 'dark';
}

export interface PlacementResult {
  taken_at: string;
  estimate: number;
  byType: Record<string, { correct: number; total: number }>;
  ratings: Record<string, number>;
  recommendedDifficulty: number;
  strengths: string[];
  weaknesses: string[];
}

export interface UserVocab {
  user_id?: string;
  word_id: string;
  status: 'learning' | 'known' | 'difficult';
  ease: number;
  interval_days: number;
  reps: number;
  lapses: number;
  due_at: string;
  first_seen_at?: string;
  last_reviewed_at: string | null;
  correct_count: number;
  wrong_count: number;
  in_my_list: boolean;
  manual_status: boolean;
}

export interface AnswerRow {
  id?: number;
  question_id?: string | null;
  word_id?: string | null;
  item_kind: 'question' | 'vocab';
  qtype: QType | 'vocab';
  skill?: string | null;
  difficulty?: number | null;
  selected?: number | null;
  is_correct: boolean;
  response_ms?: number | null;
  mode: Mode;
  activity?: Activity;
  first_seen?: boolean;
  created_at: string;
  session_id?: string | null;
  exam_attempt_id?: string | null;
  exercise?: string | null;
  meta?: Record<string, unknown>;
}

export interface Mistake {
  question_id: string;
  qtype: QType;
  skill: string | null;
  wrong_count: number;
  correct_streak: number;
  first_wrong_at: string;
  last_wrong_at: string;
  last_attempt_at: string;
  last_selected: number | null;
  mastered_at: string | null;
}

export interface SkillRating {
  skill: string;
  rating: number;
  n: number;
  correct: number;
  updated_at: string;
}

export interface DailyProgress {
  day: string;
  questions: number;
  correct: number;
  words_reviewed: number;
  words_correct: number;
  new_words: number;
  study_seconds: number;
}

export interface PlanTask {
  id: string;
  kind: Activity | 'mock';
  title: string;
  minutes: number;
  target: number;
  unit: string;
  reason: string;
  route: string;
}

export interface DailyPlan {
  day: string;
  tasks: PlanTask[];
  focus: { weakest?: string[]; message?: string; basis?: string };
}

export interface ExamAttempt {
  id: string;
  exam_id: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  started_at: string;
  finished_at: string | null;
  current_section: number;
  section_started_at: string;
  answers: Record<string, number>;
  flagged: string[];
  section_seconds: number[];
  results: ExamResults | null;
  correct: number | null;
  total: number | null;
  est_score: number | null;
  duration_sec: number | null;
}

export interface ExamResults {
  byType: Record<string, { correct: number; total: number }>;
  bySkill: Record<string, { correct: number; total: number }>;
  byDifficulty: Record<string, { correct: number; total: number }>;
  unanswered: number;
  weightedAccuracy: number;
  strongest: string[];
  weakest: string[];
  recommendations: string[];
}
