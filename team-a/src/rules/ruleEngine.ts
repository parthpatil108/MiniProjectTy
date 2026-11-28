// Team A: Evaluates student profiles against drive criteria using three rule-chaining strategies.
// Supports Decision Tree, Sequential AND, and Weighted Priority scoring.
import {
  DriveCriteria,
  ELIGIBILITY_RESULTS,
  EligibilityResult,
  RuleChainingStrategy,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';

export interface RuleEvaluationOutput {
  eligibility_result: EligibilityResult;
  failed_rules: string[];
  strategy: RuleChainingStrategy;
  score: number;
}

interface RuleCheck {
  code: string;
  weight: number;
  hard: boolean;
  passes: (s: StudentProfile, c: DriveCriteria) => boolean;
}

const RULES: RuleCheck[] = [
  {
    code: 'MIN_CGPA',
    weight: 35,
    hard: true,
    passes: (s, c) => s.cgpa >= c.min_cgpa,
  },
  {
    code: 'MAX_BACKLOGS',
    weight: 25,
    hard: true,
    passes: (s, c) => s.backlogs <= c.max_backlogs,
  },
  {
    code: 'ALLOWED_BRANCH',
    weight: 20,
    hard: true,
    passes: (s, c) => c.allowed_branches.length === 0 || c.allowed_branches.includes(s.branch),
  },
  {
    code: 'MIN_ATTENDANCE',
    weight: 10,
    hard: false,
    passes: (s, c) => s.attendance >= c.min_attendance,
  },
  {
    code: 'REQUIRED_SKILLS',
    weight: 10,
    hard: false,
    passes: (s, c) => {
      if (c.required_skill_tags.length === 0) return true;
      const owned = new Set(s.skills.map((x) => x.toLowerCase()));
      return c.required_skill_tags.every((req) => owned.has(req.toLowerCase()));
    },
  },
];

export function evaluateEligibility(
  student: StudentProfile,
  criteria: DriveCriteria,
  strategy: RuleChainingStrategy = 'SEQUENTIAL_AND',
): RuleEvaluationOutput {
  if (strategy === 'DECISION_TREE') {
    const failed: string[] = [];
    if (!RULES[0].passes(student, criteria)) failed.push('MIN_CGPA');
    else if (!RULES[1].passes(student, criteria)) failed.push('MAX_BACKLOGS');
    else if (!RULES[2].passes(student, criteria)) failed.push('ALLOWED_BRANCH');
    else {
      if (!RULES[3].passes(student, criteria)) failed.push('MIN_ATTENDANCE');
      if (!RULES[4].passes(student, criteria)) failed.push('REQUIRED_SKILLS');
    }
    const hardFail = failed.some((f) => ['MIN_CGPA', 'MAX_BACKLOGS', 'ALLOWED_BRANCH'].includes(f));
    const result =
      failed.length === 0
        ? ELIGIBILITY_RESULTS.ELIGIBLE
        : hardFail
          ? ELIGIBILITY_RESULTS.NOT_ELIGIBLE
          : ELIGIBILITY_RESULTS.CONDITIONAL;
    return { eligibility_result: result, failed_rules: failed, strategy, score: failed.length === 0 ? 100 : 50 };
  }

  if (strategy === 'WEIGHTED_PRIORITY') {
    let score = 0;
    const failed: string[] = [];
    let hardFail = false;
    for (const rule of RULES) {
      if (rule.passes(student, criteria)) {
        score += rule.weight;
      } else {
        failed.push(rule.code);
        if (rule.hard) hardFail = true;
      }
    }
    const result =
      !hardFail && score >= 85
        ? ELIGIBILITY_RESULTS.ELIGIBLE
        : !hardFail && score >= 70
          ? ELIGIBILITY_RESULTS.CONDITIONAL
          : ELIGIBILITY_RESULTS.NOT_ELIGIBLE;
    return { eligibility_result: result, failed_rules: failed, strategy, score };
  }

  // SEQUENTIAL_AND (default)
  const failed: string[] = [];
  let hardFail = false;
  for (const rule of RULES) {
    if (!rule.passes(student, criteria)) {
      failed.push(rule.code);
      if (rule.hard) hardFail = true;
    }
  }
  const result =
    failed.length === 0
      ? ELIGIBILITY_RESULTS.ELIGIBLE
      : hardFail
        ? ELIGIBILITY_RESULTS.NOT_ELIGIBLE
        : ELIGIBILITY_RESULTS.CONDITIONAL;
  return { eligibility_result: result, failed_rules: failed, strategy, score: failed.length === 0 ? 100 : 0 };
}
