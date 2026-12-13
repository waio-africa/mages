import { ApiError } from '../lib/api';
import { readPref, writePref } from '../lib/storage';
import type { ProgressRecord, TrackId } from '../lib/curriculum';

export type Role = 'student' | 'coach' | 'admin';
export type Visibility = 'country' | 'pending_global' | 'global';

export interface MagesUser {
  id: string;
  role: Role;
  full_name: string | null;
  country_code: string | null;
  track: TrackId | null;
  cohort?: string | null;
  email: string | null;
  status: string;
  avatar_url?: string | null;
  phone?: string | null;
  discord_url?: string | null;
  must_change_password: boolean;
}

interface Session {
  token: string;
  user: MagesUser;
}

const KEY = 'mages-session';
const EVENT = 'mages-session-change';

/** Configurable API origin for decoupled deployments (defaults to same-origin /api). */
export const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '') + '/api';

/** Portal base: "/" when built standalone or on mages.*, "/mages/" under the combined dev server. */
export const BASE: string =
  (import.meta.env.VITE_MAGES_BASE as string | undefined) ??
  (typeof location !== 'undefined' && location.hostname.startsWith('mages.') ? '/' : '/mages/');
export const href = (path = '') => BASE + path.replace(/^\//, '');

let current: Session | null = (() => {
  try {
    const raw = readPref(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
})();

export function getSession(): Session | null {
  return current;
}

export function setSession(s: Session | null): void {
  current = s;
  writePref(KEY, s ? JSON.stringify(s) : '');
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function onSessionChange(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** Authenticated JSON request; clears the session on 401. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (current) headers.Authorization = `Bearer ${current.token}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && current && !path.startsWith('/auth/')) setSession(null);
  if (!res.ok) {
    const detail = (data as { detail?: unknown }).detail;
    throw new ApiError(res.status, typeof detail === 'string' ? detail : res.statusText);
  }
  return data as T;
}

/** Authenticated multipart upload; lets the browser set Content-Type boundary. */
export async function apiUpload<T>(path: string, form: FormData, method = 'POST'): Promise<T> {
  const headers: Record<string, string> = {};
  if (current) headers.Authorization = `Bearer ${current.token}`;
  const res = await fetch(`${API_BASE}${path}`, { method, headers, body: form });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && current) setSession(null);
  if (!res.ok) {
    const detail = (data as { detail?: unknown }).detail;
    throw new ApiError(res.status, typeof detail === 'string' ? detail : res.statusText);
  }
  return data as T;
}

/** Authenticated file download (triggers browser download via Blob URL). */
export async function apiDownload(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (current) headers.Authorization = `Bearer ${current.token}`;
  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function signIn(path: string, body: unknown): Promise<MagesUser> {
  const s = await api<Session>(path, { body });
  setSession(s);
  return s.user;
}

export function signOut(): void {
  setSession(null);
}

/** Refreshes the stored user (role/status may have changed server-side). */
export async function refreshUser(): Promise<void> {
  if (!current) return;
  try {
    const user = await api<MagesUser>('/me');
    setSession({ ...current, user });
  } catch {
    /* 401 already cleared the session; offline keeps the cached user */
  }
}

// Student endpoints
export const getProgress = () => api<ProgressRecord[]>('/me/progress');
export const recordProgress = (lesson_id: string, track: TrackId, status: 'in_progress' | 'completed', fail = false) =>
  api<ProgressRecord>('/me/progress', { body: { lesson_id, track, status, fail } });

// Custom Lessons & Resources
export interface CustomLessonSummary {
  id: string;
  track: TrackId;
  unit: string;
  order: number;
  title: Record<string, string>;
  summary: Record<string, string>;
  status: 'draft' | 'published';
  visibility: Visibility;
  country_code: string | null;
  source: 'custom' | 'github';
}
export interface CustomLessonDetail extends CustomLessonSummary {
  content: Record<string, string>;
}
export interface ResourceItem {
  id: string;
  kind: 'file' | 'link' | 'github_file';
  title: string;
  description: string;
  track: TrackId | null;
  unit: string | null;
  lesson_id: string | null;
  url: string | null;
  filename: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  visibility: Visibility;
  country_code: string | null;
  source: 'custom' | 'github';
}

export const listCustomLessons = (track?: TrackId) =>
  api<CustomLessonSummary[]>(`/lessons${track ? `?track=${track}` : ''}`);
export const getCustomLesson = (id: string) => api<CustomLessonDetail>(`/lessons/${encodeURIComponent(id)}`);
export const listResources = (params: { track?: string; unit?: string; lesson_id?: string } = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => !!v) as [string, string][]).toString();
  return api<ResourceItem[]>(`/resources${qs ? `?${qs}` : ''}`);
};

// Training Plans
export interface PlanItem {
  id: string;
  phase: string;
  week: string;
  day: string;
  target_date?: string | null;
  practical: string;
  theory: string;
  focus_area: string;
  lesson_ids: string[];
  problem_ids: string[];
  resource_ids: string[];
}
export interface TrainingPlan {
  id: string;
  title: Record<string, string>;
  track: TrackId;
  cohort: string | null;
  country_code: string | null;
  visibility: Visibility;
  source: 'custom' | 'github';
  items: PlanItem[];
}
export const listPlans = () => api<TrainingPlan[]>('/plans');
export const getPlanProgress = (planId: string) => api<{ plan_id: string; completed_ids: string[] }>(`/me/plan-progress/${encodeURIComponent(planId)}`);
export const setPlanProgress = (planId: string, itemId: string, completed: boolean) =>
  api(`/me/plan-progress/${encodeURIComponent(planId)}/${encodeURIComponent(itemId)}`, { body: { completed } });

// GitHub Sync Sources
export interface SyncSource {
  id: string;
  name: string;
  repo: string;
  branch: string;
  country_code: string | null;
  scope: 'country' | 'global';
  last_commit?: string | null;
  last_synced_at?: string | null;
  last_status?: string | null;
  last_summary?: { lessons?: number; problems?: number; resources?: number; plans?: number; errors?: string[]; error?: string } | null;
}

// Practice problems / judge
export type Verdict = 'AC' | 'WA' | 'TLE' | 'RE' | 'CE' | 'IE' | 'PENDING';
export interface ProblemSummary {
  id: string;
  title: Record<string, string> & { en: string };
  difficulty: number;
  tags: string[];
  lesson: string | null;
  max_score: number;
  best_score?: number | null;
  kind?: 'code' | 'prediction';
  source?: 'builtin' | 'custom' | 'github';
  visibility?: Visibility;
  dataset_url?: string | null;
  colab_url?: string | null;
  kaggle_url?: string | null;
  metric?: string;
}
export interface ProblemDetail extends ProblemSummary {
  time_limit_ms: number;
  memory_mb: number;
  statements: Record<string, string>;
  subtasks: { points: number; samples: boolean; description: Record<string, string>; tests: number }[];
  samples: { input: string; output: string }[];
  id_column?: string;
  target_column?: string;
  sample_submission?: string;
}
export interface Submission {
  id: string;
  problem_id: string;
  kind?: 'code' | 'prediction';
  backend?: string;
  language: 'cpp' | 'python' | null;
  status: 'judging' | 'done' | 'error';
  verdict: Verdict | null;
  score: number | null;
  max_score: number;
  created_at: string;
  compile_output: string;
  error?: string | null;
  code?: string;
  metric?: string;
  metric_value?: number;
  public_score?: number | null;
  rows_evaluated?: number;
  message?: string;
  subtasks: { points: number; earned: number; verdict: Verdict; samples: boolean }[];
  tests: { subtask: number; name: string; verdict: Verdict; time_ms?: number; memory_kb?: number; sample?: boolean; stdout?: string | null }[];
}
export const listProblems = () => api<ProblemSummary[]>('/problems');
export const getProblem = (id: string) => api<ProblemDetail>(`/problems/${encodeURIComponent(id)}`);
export const submitSolution = (problem_id: string, language: string, code: string, contest_id?: string) =>
  api<{ id: string }>('/submissions', { body: { problem_id, language, code, contest_id } });
export const submitPrediction = (problem_id: string, file: File, contest_id?: string) => {
  const fd = new FormData();
  fd.append('problem_id', problem_id);
  if (contest_id) fd.append('contest_id', contest_id);
  fd.append('file', file);
  return apiUpload<Submission>('/submissions/prediction', fd);
};
export const getSubmission = (id: string) => api<Submission>(`/submissions/${encodeURIComponent(id)}`);
export const mySubmissions = (problem_id: string, contest_id?: string) =>
  api<Submission[]>(`/submissions?problem_id=${encodeURIComponent(problem_id)}${contest_id ? `&contest_id=${encodeURIComponent(contest_id)}` : ''}`);

// Contests / leaderboard
export interface Contest {
  id: string;
  title: Record<string, string> & { en: string };
  description: Record<string, string>;
  start_at: string;
  end_at: string;
  duration_min: number;
  countries: string[];
  scoreboard: 'live' | 'after';
  format: string;
  problem_count: number;
  phase: 'upcoming' | 'running' | 'ended';
  participation?: { started_at: string; ends_at: string; active: boolean };
  problems?: (ProblemSummary & { letter: string })[];
}
export interface ScoreRow {
  user_id?: string;
  name: string;
  country_code: string | null;
  scores: (number | null)[];
  total: number;
  rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  me: boolean;
}
export interface Scoreboard {
  contest: Contest;
  problems: { id: string; letter: string; max_score: number }[];
  cutoffs: { gold: number | null; silver: number | null; bronze: number | null };
  rows: ScoreRow[];
}
export interface LeaderRow {
  name: string;
  country_code: string | null;
  total: number;
  solved: number;
  rank: number;
  me: boolean;
}
export const listContests = () => api<Contest[]>('/contests');
export const getContest = (id: string) => api<Contest>(`/contests/${encodeURIComponent(id)}`);
export const startContest = (id: string) => api<Contest>(`/contests/${encodeURIComponent(id)}/start`, { method: 'POST' });
export const getScoreboard = (id: string) => api<Scoreboard>(`/contests/${encodeURIComponent(id)}/scoreboard`);
export const getLeaderboard = (country?: string) =>
  api<{ max_total: number; rows: LeaderRow[] }>(`/leaderboard${country ? `?country=${encodeURIComponent(country)}` : ''}`);
