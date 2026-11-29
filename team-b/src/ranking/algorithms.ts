// Team B: Candidate scoring and sorting algorithms (Weighted Score, Merge Sort, and Min-Heap Top-K).
// Ranks students for a drive with deterministic tie-breaking.
import { Drive, StudentProfile } from '../../../shared/src/commonEnvelope';

export interface RankingWeights {
  cgpa: number;
  skills: number;
  attendance: number;
  project?: number;
}

export interface ScoredCandidate {
  student_id: string;
  score: number;
  cgpa: number;
  components?: {
    cgpa: number;
    skills: number;
    attendance: number;
    project: number;
    backlog_penalty: number;
  };
}

export function validateWeights(weights: Partial<RankingWeights> | undefined): RankingWeights {
  if (!weights) return { cgpa: 55, skills: 25, attendance: 10, project: 10 };
  const cgpa = Number(weights.cgpa ?? 0);
  const skills = Number(weights.skills ?? 0);
  const attendance = Number(weights.attendance ?? 0);
  const project = Number(weights.project ?? 0);
  if ([cgpa, skills, attendance, project].some((v) => Number.isNaN(v) || v < 0)) {
    throw new Error('Weight values cannot be negative.');
  }
  const sum = cgpa + skills + attendance + project;
  if (Math.abs(sum - 100) > 0.01) {
    throw new Error(`Weight vector must sum to 100 (got ${sum}).`);
  }
  return { cgpa, skills, attendance, project };
}

export function scoreCandidate(
  student: StudentProfile,
  drive?: Drive,
  weights?: RankingWeights,
): ScoredCandidate {
  const w = weights ?? { cgpa: 55, skills: 25, attendance: 10, project: 10 };
  const cgpaScore = (student.cgpa / 10) * w.cgpa;
  const att = student.attendance_percent ?? student.attendance ?? 0;
  const attScore = (att / 100) * w.attendance;
  const projScore = ((student.project_score ?? 75) / 100) * (w.project ?? 0);
  const backlogPenalty = student.backlogs * 8;

  const owned = new Set(student.skills.map((s) => s.toLowerCase()));
  const reqSkills = drive?.criteria?.required_skills ?? drive?.criteria?.required_skill_tags ?? [];
  const reqCov =
    reqSkills.length > 0
      ? reqSkills.filter((s) => owned.has(s.toLowerCase())).length / reqSkills.length
      : 1;

  const prefSkills = drive?.criteria?.preferred_skills ?? [];
  let prefCov = 1;
  if (prefSkills.length > 0) {
    const totalPref = prefSkills.reduce((sum, p) => sum + (Number(p.weightage) || 0), 0);
    const matchedPref = prefSkills
      .filter((p) => owned.has(p.skill.toLowerCase()))
      .reduce((sum, p) => sum + (Number(p.weightage) || 0), 0);
    prefCov = totalPref > 0 ? matchedPref / totalPref : 1;
  }

  const skillFactor = prefSkills.length > 0 ? reqCov * 0.6 + prefCov * 0.4 : reqCov;
  const skillScore = skillFactor * w.skills;

  const raw = Math.max(0, cgpaScore + attScore + projScore + skillScore - backlogPenalty);
  return {
    student_id: student.student_id,
    score: Number(raw.toFixed(2)),
    cgpa: student.cgpa,
    components: {
      cgpa: Number(cgpaScore.toFixed(2)),
      skills: Number(skillScore.toFixed(2)),
      attendance: Number(attScore.toFixed(2)),
      project: Number(projScore.toFixed(2)),
      backlog_penalty: Number(backlogPenalty.toFixed(2)),
    },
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
