// Team B: Candidate scoring and sorting algorithms (Weighted Score, Merge Sort, and Min-Heap Top-K).
// Ranks students for a drive with deterministic tie-breaking.
import { Drive, StudentProfile } from '../../../shared/src/commonEnvelope';

export interface ScoredCandidate {
  student_id: string;
  score: number;
  cgpa: number;
}

export function scoreCandidate(student: StudentProfile, drive?: Drive): ScoredCandidate {
  const cgpaScore = (student.cgpa / 10) * 60;
  const attScore = (student.attendance / 100) * 15;
  const backlogPenalty = student.backlogs * 8;

  let skillScore = 25;
  const reqSkills = drive?.criteria?.required_skill_tags || [];
  if (reqSkills.length > 0) {
    const owned = new Set(student.skills.map((s) => s.toLowerCase()));
    const matched = reqSkills.filter((s) => owned.has(s.toLowerCase())).length;
    skillScore = (matched / reqSkills.length) * 25;
  }

  const raw = Math.max(0, cgpaScore + attScore + skillScore - backlogPenalty);
  return {
    student_id: student.student_id,
    score: Number(raw.toFixed(2)),
    cgpa: student.cgpa,
  };
}

function compareCandidates(a: ScoredCandidate, b: ScoredCandidate): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.cgpa !== a.cgpa) return b.cgpa - a.cgpa;
  return a.student_id.localeCompare(b.student_id);
}

export function mergeSortCandidates(items: ScoredCandidate[]): ScoredCandidate[] {
  if (items.length <= 1) return [...items];
  const mid = Math.floor(items.length / 2);
  const left = mergeSortCandidates(items.slice(0, mid));
  const right = mergeSortCandidates(items.slice(mid));
  const merged: ScoredCandidate[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (compareCandidates(left[i], right[j]) <= 0) merged.push(left[i++]);
    else merged.push(right[j++]);
  }
  while (i < left.length) merged.push(left[i++]);
  while (j < right.length) merged.push(right[j++]);
  return merged;
}

/** Min-heap of size K to extract Top-K candidates in O(N log K). */
export function heapTopKCandidates(items: ScoredCandidate[], k: number): ScoredCandidate[] {
  if (k <= 0) return [];
  const heap: ScoredCandidate[] = [];

  const worseThan = (a: ScoredCandidate, b: ScoredCandidate) => compareCandidates(a, b) > 0;

  const siftUp = (idx: number) => {
    while (idx > 0) {
      const p = Math.floor((idx - 1) / 2);
      if (worseThan(heap[idx], heap[p])) {
        [heap[idx], heap[p]] = [heap[p], heap[idx]];
        idx = p;
      } else break;
    }
  };

  const siftDown = (idx: number) => {
    while (true) {
      let worst = idx;
      const l = 2 * idx + 1;
      const r = 2 * idx + 2;
      if (l < heap.length && worseThan(heap[l], heap[worst])) worst = l;
      if (r < heap.length && worseThan(heap[r], heap[worst])) worst = r;
      if (worst === idx) break;
      [heap[idx], heap[worst]] = [heap[worst], heap[idx]];
      idx = worst;
    }
  };

  for (const item of items) {
    if (heap.length < k) {
      heap.push(item);
      siftUp(heap.length - 1);
    } else if (compareCandidates(item, heap[0]) < 0) {
      heap[0] = item;
      siftDown(0);
    }
  }

  return mergeSortCandidates(heap);
}
