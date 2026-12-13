import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS, findLesson, lessonStates, nextLesson, type ProgressRecord, type Track } from './curriculum';

const track: Track = {
  id: 'informatics',
  lessons: ['a', 'b', 'c', 'd'].map((id) => ({ id, unit: 'u', title: { en: id }, summary: { en: id } })),
};
const p = (lesson_id: string, status: 'in_progress' | 'completed', fail_count = 0): ProgressRecord => ({ lesson_id, track: 'informatics', status, fail_count });

describe('lessonStates (sequential unlock)', () => {
  it('opens only the first lesson for a new student', () => {
    expect(lessonStates(track, []).map((s) => s.status)).toEqual(['available', 'locked', 'locked', 'locked']);
  });

  it('unlocks the next lesson only after completion', () => {
    const s = lessonStates(track, [p('a', 'completed'), p('b', 'in_progress', 3)]);
    expect(s.map((x) => x.status)).toEqual(['completed', 'in_progress', 'locked', 'locked']);
    expect(s[1].fails).toBe(3);
    expect(nextLesson(track, [p('a', 'completed')])?.lesson.id).toBe('b');
  });

  it('keeps a completed lesson completed even if an earlier one is not', () => {
    expect(lessonStates(track, [p('b', 'completed')]).map((x) => x.status)).toEqual(['available', 'completed', 'available', 'locked']);
  });

  it('returns undefined when everything is done', () => {
    expect(nextLesson(track, track.lessons.map((l) => p(l.id, 'completed')))).toBeUndefined();
  });
});

describe('curriculum.json', () => {
  it('has unique lesson ids across tracks', () => {
    const ids = TRACKS.flatMap((t) => t.lessons.map((l) => l.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('points every legacy lesson at an existing file', () => {
    for (const t of TRACKS) for (const l of t.lessons) {
      if (l.legacy) expect(existsSync(new URL(`../../../static/${l.legacy.url}`, import.meta.url)), l.legacy.url).toBe(true);
    }
  });

  it('finds lessons by id', () => {
    expect(findLesson('p0-w1-d5')?.track.id).toBe('informatics');
    expect(findLesson('nope')).toBeUndefined();
  });
});
