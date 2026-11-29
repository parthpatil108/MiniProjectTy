export interface CanonicalSkill {
  id: string;
  name: string;
  category: 'Programming' | 'Core CS' | 'Data & Cloud' | 'Hardware & Systems' | 'Professional';
}

export const SKILL_CATALOG: readonly CanonicalSkill[] = [
  { id: 'java', name: 'Java', category: 'Programming' },
  { id: 'python', name: 'Python', category: 'Programming' },
  { id: 'c', name: 'C', category: 'Programming' },
  { id: 'cpp', name: 'C++', category: 'Programming' },
  { id: 'javascript', name: 'JavaScript', category: 'Programming' },
  { id: 'sql', name: 'SQL', category: 'Data & Cloud' },
  { id: 'data_structures', name: 'Data Structures', category: 'Core CS' },
  { id: 'algorithms', name: 'Algorithms', category: 'Core CS' },
  { id: 'dbms', name: 'Database Management', category: 'Core CS' },
  { id: 'os', name: 'Operating Systems', category: 'Core CS' },
  { id: 'cn', name: 'Computer Networks', category: 'Core CS' },
  { id: 'oop', name: 'Object-Oriented Programming', category: 'Core CS' },
  { id: 'se', name: 'Software Engineering', category: 'Core CS' },
  { id: 'web_dev', name: 'Web Development', category: 'Programming' },
  { id: 'ml', name: 'Machine Learning', category: 'Data & Cloud' },
  { id: 'data_analysis', name: 'Data Analysis', category: 'Data & Cloud' },
  { id: 'cloud_basics', name: 'Cloud Basics', category: 'Data & Cloud' },
  { id: 'linux', name: 'Linux', category: 'Data & Cloud' },
  { id: 'git', name: 'Git', category: 'Programming' },
  { id: 'testing', name: 'Software Testing', category: 'Core CS' },
  { id: 'cybersecurity', name: 'Cybersecurity', category: 'Data & Cloud' },
  { id: 'embedded', name: 'Embedded Systems', category: 'Hardware & Systems' },
  { id: 'iot', name: 'Internet of Things', category: 'Hardware & Systems' },
  { id: 'robotics', name: 'Robotics', category: 'Hardware & Systems' },
  { id: 'plc_automation', name: 'PLC and Automation', category: 'Hardware & Systems' },
  { id: 'aptitude', name: 'Aptitude', category: 'Professional' },
  { id: 'problem_solving', name: 'Problem Solving', category: 'Professional' },
  { id: 'communication', name: 'Communication', category: 'Professional' },
] as const;

const SKILL_BY_ID = new Map<string, CanonicalSkill>(SKILL_CATALOG.map((s) => [s.id, s]));
const SKILL_BY_NAME = new Map<string, CanonicalSkill>(
  SKILL_CATALOG.map((s) => [s.name.toLowerCase(), s]),
);

export function isValidSkillId(id: string): boolean {
  return SKILL_BY_ID.has(id);
}

export function getSkillDisplayName(id: string): string {
  return SKILL_BY_ID.get(id)?.name ?? id;
}

export function findSkillByIdOrName(raw: string): CanonicalSkill | undefined {
  const key = String(raw).trim();
  return SKILL_BY_ID.get(key) ?? SKILL_BY_NAME.get(key.toLowerCase());
}

export function validateSkillIds(rawIds: unknown[]): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawIds) {
    const val = String(raw ?? '').trim();
    if (!val) continue;
    if (SKILL_BY_ID.has(val)) {
      if (!seen.has(val)) {
        seen.add(val);
        valid.push(val);
      }
    } else {
      invalid.push(val);
    }
  }
  return { valid, invalid };
}
