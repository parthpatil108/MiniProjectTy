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
    this.adjList.set(
      drive.drive_id,
      new Set((drive.criteria?.required_skill_tags || []).map((s) => s.toLowerCase())),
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

  getDrive(driveId: string): Drive | undefined {
    return this.drives.get(driveId);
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
