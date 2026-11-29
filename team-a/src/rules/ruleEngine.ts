// Team A: Evaluates student profiles against drive criteria using three rule-chaining strategies.
// Supports Decision Tree, Sequential AND, and Weighted Priority scoring.
import {
  DriveCriteria,
  ELIGIBILITY_RESULTS,
  EligibilityResult,
  RuleChainingStrategy,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';
import { getSkillDisplayName } from '../../../shared/src/skillCatalog';

export interface RuleEvaluationOutput {
  eligibility_result: EligibilityResult;
  failed_rules: string[];
  missing_required_skills: string[];
  missing_preferred_skills: string[];
  preferred_coverage_percent: number;
  recommendations: string[];
  strategy: RuleChainingStrategy;
  score: number;
}

function normalizeList(items: string[] | undefined): string[] {
  return (items || []).map((x) => x.trim().toLowerCase()).filter(Boolean);
}

function computeSkillCoverage(student: StudentProfile, criteria: DriveCriteria) {
  const owned = new Set(normalizeList(student.skills));
  const reqIds = criteria.required_skills ?? criteria.required_skill_tags ?? [];
  const missingReqIds = reqIds.filter((id) => !owned.has(id.trim().toLowerCase()));
  const missingReqNames = missingReqIds.map((id) => getSkillDisplayName(id));

  const prefList = criteria.preferred_skills ?? [];
  let totalPrefWeight = 0;
  let matchedPrefWeight = 0;
  const missingPrefNames: string[] = [];

  for (const p of prefList) {
    const w = Number(p.weightage) || 0;
    totalPrefWeight += w;
    if (owned.has(p.skill.trim().toLowerCase())) {
      matchedPrefWeight += w;
    } else {
      missingPrefNames.push(getSkillDisplayName(p.skill));
    }
  }

  const preferredCoveragePercent =
    totalPrefWeight > 0 ? Math.round((matchedPrefWeight / totalPrefWeight) * 100) : 100;

  return {
    missingReqNames,
    missingPrefNames,
    preferredCoveragePercent,
  };
}

export function evaluateEligibility(
  student: StudentProfile,
  criteria: DriveCriteria,
  strategy: RuleChainingStrategy = 'SEQUENTIAL_AND',
): RuleEvaluationOutput {
  const minAtt = criteria.min_attendance_percent ?? criteria.min_attendance ?? 0;
  const stuAtt = student.attendance_percent ?? student.attendance ?? 0;
  const { missingReqNames, missingPrefNames, preferredCoveragePercent } = computeSkillCoverage(
    student,
    criteria,
  );

  const checkCgpa = student.cgpa >= criteria.min_cgpa;
  const checkBacklogs = student.backlogs <= criteria.max_backlogs;
  const checkBranch =
    criteria.allowed_branches.length === 0 || criteria.allowed_branches.includes(student.branch);
  const checkAtt = stuAtt >= minAtt;
  const checkReqSkills = missingReqNames.length === 0;

  const failed: string[] = [];

  if (strategy === 'DECISION_TREE') {
    if (!checkCgpa) failed.push('MIN_CGPA');
    if (!checkBacklogs) failed.push('MAX_BACKLOGS');
    if (!checkBranch) failed.push('ALLOWED_BRANCH');
    if (!checkAtt) failed.push('MIN_ATTENDANCE');
    if (!checkReqSkills) {
      failed.push('REQUIRED_SKILLS');
      for (const name of missingReqNames) failed.push(`MISSING_SKILL:${name}`);
    }
  } else if (strategy === 'WEIGHTED_PRIORITY') {
    const checks: Array<[string, boolean]> = [
      ['MIN_CGPA', checkCgpa],
      ['MAX_BACKLOGS', checkBacklogs],
      ['ALLOWED_BRANCH', checkBranch],
      ['MIN_ATTENDANCE', checkAtt],
      ['REQUIRED_SKILLS', checkReqSkills],
    ];
    for (const [code, ok] of checks) {
      if (!ok) {
        failed.push(code);
        if (code === 'REQUIRED_SKILLS') {
          for (const name of missingReqNames) failed.push(`MISSING_SKILL:${name}`);
        }
      }
    }
  } else {
    // SEQUENTIAL_AND
    if (!checkCgpa) failed.push('MIN_CGPA');
    if (!checkBacklogs) failed.push('MAX_BACKLOGS');
    if (!checkBranch) failed.push('ALLOWED_BRANCH');
    if (!checkAtt) failed.push('MIN_ATTENDANCE');
    if (!checkReqSkills) {
      failed.push('REQUIRED_SKILLS');
      for (const name of missingReqNames) failed.push(`MISSING_SKILL:${name}`);
    }
  }

  const hardPass = checkCgpa && checkBacklogs && checkBranch && checkAtt && checkReqSkills;
  let eligibility_result: EligibilityResult;
  const recommendations: string[] = [];

  if (!hardPass) {
    eligibility_result = ELIGIBILITY_RESULTS.NOT_ELIGIBLE;
  } else if (preferredCoveragePercent < 50) {
    eligibility_result = ELIGIBILITY_RESULTS.CONDITIONAL;
    recommendations.push(`Improve these skills: ${missingPrefNames.join(', ')}`);
  } else {
    eligibility_result = ELIGIBILITY_RESULTS.ELIGIBLE;
    if (missingPrefNames.length > 0) {
      recommendations.push(`Optional skills to strengthen: ${missingPrefNames.join(', ')}`);
    }
  }

  const baseScore = hardPass ? Math.round(60 + (preferredCoveragePercent * 40) / 100) : Math.max(0, 50 - failed.length * 10);

  return {
    eligibility_result,
    failed_rules: failed,
    missing_required_skills: missingReqNames,
    missing_preferred_skills: missingPrefNames,
    preferred_coverage_percent: preferredCoveragePercent,
    recommendations,
    strategy,
    score: baseScore,
  };
}
