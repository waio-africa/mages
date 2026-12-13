import curriculumJson from '../../content/curriculum.json';
import type { Localized } from './i18n';

export type TrackId = 'informatics' | 'ai';

export interface Lesson {
  id: string;
  unit: string;
  title: Localized;
  summary: Localized;
  /** Present while the lesson is still the original standalone page. */
  legacy?: { url: string; phase: number; week: number; day: number };
}

export interface Track {
  id: TrackId;
  lessons: Lesson[];
}

export const TRACKS = (curriculumJson as { tracks: Track[] }).tracks;

export function getTrack(id: TrackId): Track | undefined {
  return TRACKS.find((t) => t.id === id);
}

export function findLesson(id: string): { track: Track; lesson: Lesson; index: number } | undefined {
  for (const track of TRACKS) {
    const index = track.lessons.findIndex((l) => l.id === id);
    if (index >= 0) return { track, lesson: track.lessons[index], index };
  }
  return undefined;
}

export type LessonStatus = 'completed' | 'in_progress' | 'available' | 'locked';

export interface ProgressRecord {
  lesson_id: string;
  track: string;
  status: 'in_progress' | 'completed';
  fail_count: number;
  updated_at?: string | null;
}

/**
 * Same rule as the original Mage Academy dashboard: the first lesson is open,
 * and each later lesson unlocks only when the previous one is completed.
 */
export function lessonStates(track: Track, progress: ProgressRecord[]): { lesson: Lesson; status: LessonStatus; fails: number }[] {
  const byId = new Map(progress.map((p) => [p.lesson_id, p]));
  let previousDone = true;
  return track.lessons.map((lesson, i) => {
    const p = byId.get(lesson.id);
    const unlocked = i === 0 || previousDone;
    let status: LessonStatus;
    if (p?.status === 'completed') status = 'completed';
    else if (!unlocked) status = 'locked';
    else if (p?.status === 'in_progress') status = 'in_progress';
    else status = 'available';
    previousDone = status === 'completed';
    return { lesson, status, fails: p?.fail_count ?? 0 };
  });
}

/** Lesson to continue with: first not-completed unlocked lesson. */
export function nextLesson(track: Track, progress: ProgressRecord[]) {
  return lessonStates(track, progress).find((s) => s.status === 'in_progress' || s.status === 'available');
}

/** Merges DB/GitHub-synced published lessons onto a built-in track without duplicates. */
export function mergeCustomLessons(
  track: Track,
  custom: { id: string; track: TrackId; unit: string; title: Record<string, string>; summary: Record<string, string> }[],
): Track {
  const existing = new Set(track.lessons.map((l) => l.id));
  const extra: Lesson[] = custom
    .filter((c) => c.track === track.id && !existing.has(c.id))
    .map((c) => ({
      id: c.id,
      unit: c.unit || 'custom',
      title: { en: c.title.en || c.title.fr || c.id, fr: c.title.fr || c.title.en || c.id, pt: c.title.pt },
      summary: { en: c.summary.en || c.summary.fr || '', fr: c.summary.fr || c.summary.en || '', pt: c.summary.pt },
    }));
  return { ...track, lessons: [...track.lessons, ...extra] };
}
