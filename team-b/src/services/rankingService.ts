// Team B: Coordinates profile sync, version-aware ranking cache, and cohort analytics.
// Called by Team B routes to compute drive rankings and branch summaries.
import { v4 as uuidv4 } from 'uuid';
import {
  Drive,
  RankingAlgorithm,
  RankingResult,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';
import { VersionMismatchError } from '../../../shared/src/errorEnvelope';
import { VersionedSkillGraph } from '../graph/skillGraph';
import { SkillTrie } from '../graph/trie';
import {
  heapTopKCandidates,
  mergeSortCandidates,
  scoreCandidate,
} from '../ranking/algorithms';
import { AvlShortlistIndex } from '../ranking/avlShortlist';

export class RankingService {
  public readonly graph = new VersionedSkillGraph();
  public readonly trie = new SkillTrie();
  private readonly cache = new Map<string, { graphVersion: number; result: RankingResult }>();
  private readonly shortlistIndexes = new Map<string, AvlShortlistIndex>();

  syncStudent(student: StudentProfile): string {
    const ver = this.graph.upsertStudent(student);
    for (const skill of student.skills) this.trie.insert(skill);
    return String(ver);
  }

  syncDrive(drive: Drive): string {
    const ver = this.graph.upsertDrive(drive);
    for (const skill of drive.criteria?.required_skill_tags || []) this.trie.insert(skill);
    return String(ver);
  }

  deleteDrive(driveId: string): string {
    const ver = this.graph.deleteDrive(driveId);
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${driveId}:`)) this.cache.delete(key);
    }
    this.shortlistIndexes.delete(driveId);
    return String(ver);
  }

  computeRanking(input: {
    drive_id: string;
    graph_version?: string;
    algorithm?: RankingAlgorithm;
    constraints?: { top_k?: number };
  }): RankingResult {
    if (input.graph_version && Number(input.graph_version) > this.graph.version) {
      throw new VersionMismatchError('SkillGraph', input.graph_version, this.graph.version);
    }

    const algo: RankingAlgorithm = input.algorithm || 'WEIGHTED_SCORE';
    const cacheKey = `${input.drive_id}:${algo}:${input.constraints?.top_k ?? 'all'}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.graphVersion === this.graph.version) {
      return cached.result;
    }

    const drive = this.graph.getDrive(input.drive_id);
    const students = this.graph.getStudents();
    const scored = students.map((s) => scoreCandidate(s, drive));

    const ordered =
      algo === 'HEAP_TOPK'
        ? heapTopKCandidates(scored, input.constraints?.top_k || drive?.seats || 10)
        : mergeSortCandidates(scored);

    const avl = new AvlShortlistIndex();
    ordered.forEach((c) => avl.insert(c.student_id, c.score));
    this.shortlistIndexes.set(input.drive_id, avl);

    const result: RankingResult = {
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
    };

    this.cache.set(cacheKey, { graphVersion: this.graph.version, result });
    return result;
  }

  getCohortAnalytics() {
    const students = this.graph.getStudents();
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
