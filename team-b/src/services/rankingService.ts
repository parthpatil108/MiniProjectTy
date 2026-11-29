// Team B: Coordinates profile sync, version-aware ranking cache, and cohort analytics.
// Called by Team B routes to compute drive rankings and branch summaries.
import { v4 as uuidv4 } from 'uuid';
import {
  Drive,
  RankingAlgorithm,
  RankingResult,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';
import { NotFoundError, ValidationError, VersionMismatchError } from '../../../shared/src/errorEnvelope';
import { validateSkillIds } from '../../../shared/src/skillCatalog';
import { VersionedSkillGraph } from '../graph/skillGraph';
import { SkillTrie } from '../graph/trie';
import {
  RankingWeights,
  heapTopKCandidates,
  mergeSortCandidates,
  scoreCandidate,
  validateWeights,
} from '../ranking/algorithms';
import { AvlShortlistIndex } from '../ranking/avlShortlist';

export class RankingService {
  public readonly graph = new VersionedSkillGraph();
  public readonly trie = new SkillTrie();
  private readonly cache = new Map<string, { graphVersion: number; result: RankingResult }>();
  private readonly rankingsById = new Map<string, RankingResult>();
  private readonly shortlistIndexes = new Map<string, AvlShortlistIndex>();
  private readonly hashShortlists = new Map<string, Map<string, { rank: number; score: number }>>();
  private cacheHits = 0;
  private cacheMisses = 0;
  private latencySamplesMs: number[] = [];

  syncStudent(student: StudentProfile): string {
    const { valid, invalid } = validateSkillIds(student.skills || []);
    if (invalid.length > 0) {
      throw new ValidationError(`Unknown skill id: ${invalid.join(', ')}`, [
        { field: 'skills', reason: 'unknown_skill', message: invalid.join(', ') },
      ]);
    }
    const clean = { ...student, skills: valid };
    const ver = this.graph.upsertStudent(clean);
    for (const skill of valid) this.trie.insert(skill);
    return String(ver);
  }

  syncDrive(drive: Drive): string {
    const reqSkills = drive.criteria?.required_skills ?? drive.criteria?.required_skill_tags ?? [];
    const prefSkills = (drive.criteria?.preferred_skills ?? []).map((p) => p.skill);
    const { invalid: invalidReq } = validateSkillIds(reqSkills);
    const { invalid: invalidPref } = validateSkillIds(prefSkills);
    const invalid = [...invalidReq, ...invalidPref];
    if (invalid.length > 0) {
      throw new ValidationError(`Unknown skill id: ${invalid.join(', ')}`, [
        { field: 'skills', reason: 'unknown_skill', message: invalid.join(', ') },
      ]);
    }
    const ver = this.graph.upsertDrive(drive);
    for (const skill of [...reqSkills, ...prefSkills]) this.trie.insert(skill);
    return String(ver);
  }

  deleteDrive(driveId: string): string {
    const ver = this.graph.deleteDrive(driveId);
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${driveId}:`)) this.cache.delete(key);
    }
    this.shortlistIndexes.delete(driveId);
    this.hashShortlists.delete(driveId);
    return String(ver);
  }

  computeRanking(input: {
    drive_id: string;
    graph_version?: string;
    algorithm?: RankingAlgorithm;
    optimization_metric?: string;
    constraints?: { top_k?: number; min_score?: number };
    weights?: Partial<RankingWeights>;
    candidate_pool?: string[];
    preview?: boolean;
  }): RankingResult & {
    components_by_student?: Record<string, unknown>;
    optimization_metric?: string;
  } {
    const t0 = performance.now();
    if (input.graph_version && Number(input.graph_version) > this.graph.version) {
      throw new VersionMismatchError('SkillGraph', input.graph_version, this.graph.version);
    }

    let parsedWeights: RankingWeights;
    try {
      parsedWeights = validateWeights(input.weights);
    } catch (err) {
      throw new ValidationError((err as Error).message, [
        { field: 'weights', reason: 'invalid_weights' },
      ]);
    }

    const algo: RankingAlgorithm = input.algorithm || 'WEIGHTED_SCORE';
    const weightKey = `${parsedWeights.cgpa}-${parsedWeights.skills}-${parsedWeights.attendance}-${parsedWeights.project ?? 0}`;
    const cacheKey = `${input.drive_id}:${algo}:${input.constraints?.top_k ?? 'all'}:${input.constraints?.min_score ?? 0}:${weightKey}:${(input.candidate_pool || []).join(',')}`;

    if (!input.preview) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.graphVersion === this.graph.version) {
        this.cacheHits++;
        this.latencySamplesMs.push(Number((performance.now() - t0).toFixed(3)));
        return cached.result;
      }
      this.cacheMisses++;
    }

    const drive = this.graph.getDrive(input.drive_id);
    let students = this.graph.getStudents();
    if (input.candidate_pool && input.candidate_pool.length > 0) {
      const poolSet = new Set(input.candidate_pool);
      students = students.filter((s) => poolSet.has(s.student_id));
    }

    if (students.length === 0) {
      throw new ValidationError('No candidates available to rank for this drive.', [
        { field: 'candidate_pool', reason: 'no_candidates' },
      ]);
    }

    let scored = students.map((s) => scoreCandidate(s, drive, parsedWeights));
    if (input.constraints?.min_score !== undefined) {
      const minScore = Number(input.constraints.min_score);
      scored = scored.filter((c) => c.score >= minScore);
    }

    const ordered =
      algo === 'HEAP_TOPK'
        ? heapTopKCandidates(scored, input.constraints?.top_k || drive?.seats || 10)
        : mergeSortCandidates(scored).slice(
            0,
            input.constraints?.top_k ? Number(input.constraints.top_k) : scored.length,
          );

    const componentsByStudent: Record<string, unknown> = {};
    for (const c of ordered) {
      if (c.components) componentsByStudent[c.student_id] = c.components;
    }

    const result: RankingResult & {
      components_by_student?: Record<string, unknown>;
      optimization_metric?: string;
    } = {
      ranking_id: `RNK-${uuidv4().slice(0, 8).toUpperCase()}`,
      ordered_candidates: ordered.map((c, idx) => ({
        student_id: c.student_id,
        score: c.score,
        rank: idx + 1,
      })),
      total_score: Number(ordered.reduce((sum, c) => sum + c.score, 0).toFixed(2)),
      algorithm: algo,
      graph_version: String(this.graph.version),
      tie_break_rule: 'score DESC, cgpa DESC, student_id ASC',
      explored_candidate_count: students.length,
      components_by_student: componentsByStudent,
      optimization_metric: input.optimization_metric || 'composite_score',
    };

    if (!input.preview) {
      const avl = new AvlShortlistIndex();
      const hashMap = new Map<string, { rank: number; score: number }>();
      result.ordered_candidates.forEach((c) => {
        avl.insert(c.student_id, c.score);
        hashMap.set(c.student_id, { rank: c.rank, score: c.score });
      });
      this.shortlistIndexes.set(input.drive_id, avl);
      this.hashShortlists.set(input.drive_id, hashMap);
      this.cache.set(cacheKey, { graphVersion: this.graph.version, result });
      this.rankingsById.set(result.ranking_id, result);
    }

    this.latencySamplesMs.push(Number((performance.now() - t0).toFixed(3)));
    if (this.latencySamplesMs.length > 200) this.latencySamplesMs.shift();
    return result;
  }

  getRanking(rankingId: string): RankingResult {
    const found = this.rankingsById.get(rankingId);
    if (!found) throw new NotFoundError('Ranking', rankingId);
    return found;
  }

  getProfiles() {
    return {
      graph_version: String(this.graph.version),
      students_count: this.graph.getStudents().length,
      drives_count: this.graph.getDrives().length,
      students: this.graph.getStudents().slice(0, 50),
      drives: this.graph.getDrives(),
      representation_comparison: this.graph.compareRepresentations(),
    };
  }

  lookupShortlist(key: string, driveId?: string) {
    const targetDrive = driveId || this.shortlistIndexes.keys().next().value;
    if (!targetDrive) {
      return {
        key,
        found: false,
        cache_hit: false,
        rank: null,
        score: null,
        avl_lookup_us: 0,
        hash_lookup_us: 0,
        index_stats: { drives_indexed: 0, entries: 0 },
      };
    }
    const avl = this.shortlistIndexes.get(targetDrive);
    const hash = this.hashShortlists.get(targetDrive);
    const t0 = performance.now();
    const avlScore = avl ? avl.lookupScore(key) : null;
    const t1 = performance.now();
    const hashRes = hash ? hash.get(key) : undefined;
    const t2 = performance.now();

    return {
      key,
      drive_id: targetDrive,
      found: Boolean(hashRes || avlScore !== null),
      cache_hit: Boolean(hashRes),
      rank: hashRes?.rank ?? null,
      score: hashRes?.score ?? avlScore ?? null,
      avl_lookup_us: Number(((t1 - t0) * 1000).toFixed(2)),
      hash_lookup_us: Number(((t2 - t1) * 1000).toFixed(2)),
      index_stats: {
        drives_indexed: this.shortlistIndexes.size,
        entries: hash?.size ?? 0,
        profile_version: String(this.graph.version),
      },
    };
  }

  invalidateCache() {
    const t0 = performance.now();
    const cleared = this.cache.size;
    this.cache.clear();
    return {
      invalidated: true,
      cleared_entries: cleared,
      duration_ms: Number((performance.now() - t0).toFixed(3)),
      graph_version: String(this.graph.version),
    };
  }

  analyseCohort(input: { department?: string; algorithm?: string; benchmark_size?: number; repetitions?: number } = {}) {
    const reps = Math.min(Math.max(Number(input.repetitions ?? 5), 1), 50);
    const benchSize = Math.min(Math.max(Number(input.benchmark_size ?? 100), 10), 2000);
    const dept = input.department?.trim().toUpperCase();
    let students = this.graph.getStudents();
    if (dept && dept !== 'ALL') {
      students = students.filter((s) => s.branch.toUpperCase() === dept);
    }

    const t0 = performance.now();
    for (let r = 0; r < reps; r++) {
      const sample = students.slice(0, benchSize);
      const scored = sample.map((s) => scoreCandidate(s));
      mergeSortCandidates(scored);
    }
    const elapsedMs = Number((performance.now() - t0).toFixed(3));
    const analytics = this.getCohortAnalytics(students);
    return {
      ...analytics,
      department: dept || 'ALL',
      algorithm: input.algorithm || 'MERGE_SORT',
      benchmark_size: Math.min(benchSize, students.length),
      repetitions: reps,
      elapsed_ms: elapsedMs,
      complexity: {
        time: 'O(N log N)',
        space: 'O(N)',
      },
    };
  }

  getRankingMetrics() {
    const total = this.cacheHits + this.cacheMisses;
    const hitRate = total > 0 ? Number(((this.cacheHits / total) * 100).toFixed(1)) : 0;
    const sorted = [...this.latencySamplesMs].sort((a, b) => a - b);
    const p95 = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] ?? sorted[sorted.length - 1] : 0;
    return {
      graph_version: String(this.graph.version),
      cache_hits: this.cacheHits,
      cache_misses: this.cacheMisses,
      cache_hit_rate_percent: hitRate,
      p95_latency_ms: p95,
      cached_rankings: this.cache.size,
      shortlist_indexes: this.shortlistIndexes.size,
      representation_comparison: this.graph.compareRepresentations(),
      complexity: {
        weighted_score: 'O(N log N)',
        heap_topk: 'O(N log K)',
        merge_sort: 'O(N log N)',
        avl_lookup: 'O(log N)',
        hash_lookup: 'O(1)',
      },
    };
  }

  getCohortAnalytics(subset?: StudentProfile[]) {
    const students = subset ?? this.graph.getStudents();
    const byBranch: Record<string, { count: number; avgCgpa: number }> = {};
    const skillFreq: Record<string, number> = {};

    for (const s of students) {
      const b = s.branch;
      if (!byBranch[b]) byBranch[b] = { count: 0, avgCgpa: 0 };
      byBranch[b].count++;
      byBranch[b].avgCgpa += s.cgpa;
      for (const sk of s.skills) {
        skillFreq[sk] = (skillFreq[sk] || 0) + 1;
      }
    }
    for (const b of Object.keys(byBranch)) {
      byBranch[b].avgCgpa = Number((byBranch[b].avgCgpa / byBranch[b].count).toFixed(2));
    }

    const topSkills = Object.entries(skillFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([skill, count]) => ({ skill, count }));

    return {
      graph_version: String(this.graph.version),
      total_students: students.length,
      matrix_dimensions: this.graph.matrixDimensions(),
      by_branch: byBranch,
      top_skills: topSkills,
    };
  }
}
