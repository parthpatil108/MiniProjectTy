// Team B: Stores student-to-skill and drive-to-skill links in both an adjacency list and a matrix.
// Increments graph_version on every update so stale rankings are easy to detect.
import { Drive, StudentProfile } from '../../../shared/src/commonEnvelope';

/**
 * Versioned bipartite Skill Graph maintained in BOTH Adjacency List and Adjacency Matrix forms.
 */
export class VersionedSkillGraph {
  public version = 1;
  private readonly students = new Map<string, StudentProfile>();
  private readonly drives = new Map<string, Drive>();
  private readonly adjList = new Map<string, Set<string>>();
  private skillIndex = new Map<string, number>();
  private entityIndex = new Map<string, number>();
  private adjMatrix: number[][] = [];

  upsertStudent(student: StudentProfile): number {
    this.students.set(student.student_id, student);
    this.adjList.set(student.student_id, new Set(student.skills.map((s) => s.toLowerCase())));
    this.version++;
    this._rebuildMatrix();
    return this.version;
  }

  upsertDrive(drive: Drive): number {
    this.drives.set(drive.drive_id, drive);
    const req = drive.criteria?.required_skills ?? drive.criteria?.required_skill_tags ?? [];
    const pref = (drive.criteria?.preferred_skills ?? []).map((p) => p.skill);
    this.adjList.set(
      drive.drive_id,
      new Set([...req, ...pref].map((s) => s.toLowerCase())),
    );
    this.version++;
    this._rebuildMatrix();
    return this.version;
  }

  deleteDrive(driveId: string): number {
    this.drives.delete(driveId);
    this.adjList.delete(driveId);
    this.version++;
    this._rebuildMatrix();
    return this.version;
  }

  getStudents(): StudentProfile[] {
    return Array.from(this.students.values());
  }

  getDrives(): Drive[] {
    return Array.from(this.drives.values());
  }

  getDrive(driveId: string): Drive | undefined {
    return this.drives.get(driveId);
  }

  getCoverageSummary(studentId: string, driveId: string) {
    const student = this.students.get(studentId);
    const drive = this.drives.get(driveId);
    if (!student || !drive) return null;
    const owned = this.getEntitySkills(studentId);
    const req = drive.criteria?.required_skills ?? drive.criteria?.required_skill_tags ?? [];
    const pref = drive.criteria?.preferred_skills ?? [];
    const matchedRequired = req.filter((s) => owned.has(s.toLowerCase()));
    const missingRequired = req.filter((s) => !owned.has(s.toLowerCase()));
    const matchedPreferred = pref.filter((p) => owned.has(p.skill.toLowerCase()));
    const missingPreferred = pref.filter((p) => !owned.has(p.skill.toLowerCase()));
    const totalPrefW = pref.reduce((sum, p) => sum + (Number(p.weightage) || 0), 0);
    const matchedPrefW = matchedPreferred.reduce((sum, p) => sum + (Number(p.weightage) || 0), 0);
    return {
      matched_required: matchedRequired,
      missing_required: missingRequired,
      matched_preferred: matchedPreferred.map((p) => p.skill),
      missing_preferred: missingPreferred.map((p) => p.skill),
      required_coverage_percent: req.length > 0 ? Math.round((matchedRequired.length / req.length) * 100) : 100,
      preferred_coverage_percent: totalPrefW > 0 ? Math.round((matchedPrefW / totalPrefW) * 100) : 100,
    };
  }

  compareRepresentations(): {
    entities: number;
    skills: number;
    adj_list_bytes_est: number;
    adj_matrix_bytes_est: number;
    adj_list_lookup_ns: number;
    adj_matrix_lookup_ns: number;
  } {
    const dims = this.matrixDimensions();
    let edgeCount = 0;
    for (const s of this.adjList.values()) edgeCount += s.size;
    const adjListBytes = this.adjList.size * 48 + edgeCount * 32;
    const adjMatrixBytes = dims.entities * dims.skills * 8;
    const sampleEntity = this.adjList.keys().next().value as string | undefined;
    const sampleSkill = this.skillIndex.keys().next().value as string | undefined;
    const t0 = performance.now();
    for (let i = 0; i < 500; i++) {
      if (sampleEntity && sampleSkill) this.adjList.get(sampleEntity)?.has(sampleSkill);
    }
    const t1 = performance.now();
    for (let i = 0; i < 500; i++) {
      if (sampleEntity && sampleSkill) this.hasMatrixEdge(sampleEntity, sampleSkill);
    }
    const t2 = performance.now();
    return {
      entities: dims.entities,
      skills: dims.skills,
      adj_list_bytes_est: adjListBytes,
      adj_matrix_bytes_est: adjMatrixBytes,
      adj_list_lookup_ns: Math.round(((t1 - t0) * 1e6) / 500),
      adj_matrix_lookup_ns: Math.round(((t2 - t1) * 1e6) / 500),
    };
  }

  getEntitySkills(entityId: string): Set<string> {
    return this.adjList.get(entityId) || new Set();
  }

  hasMatrixEdge(entityId: string, skill: string): boolean {
    const ei = this.entityIndex.get(entityId);
    const si = this.skillIndex.get(skill.toLowerCase());
    if (ei === undefined || si === undefined) return false;
    return this.adjMatrix[ei]?.[si] === 1;
  }

  matrixDimensions(): { entities: number; skills: number } {
    return { entities: this.entityIndex.size, skills: this.skillIndex.size };
  }

  private _rebuildMatrix(): void {
    this.entityIndex = new Map();
    this.skillIndex = new Map();
    let eCount = 0;
    let sCount = 0;

    for (const [entityId, skills] of this.adjList.entries()) {
      this.entityIndex.set(entityId, eCount++);
      for (const sk of skills) {
        if (!this.skillIndex.has(sk)) this.skillIndex.set(sk, sCount++);
      }
    }

    this.adjMatrix = Array.from({ length: eCount }, () => new Array<number>(sCount).fill(0));
    for (const [entityId, skills] of this.adjList.entries()) {
      const ei = this.entityIndex.get(entityId)!;
      for (const sk of skills) {
        const si = this.skillIndex.get(sk)!;
        this.adjMatrix[ei][si] = 1;
      }
    }
  }
}
