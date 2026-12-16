export const DEFAULT_TARGETS = {
  teamName: 'PrepSquad',
  dsaTarget: 3,
  jobsTarget: 10,
};

export const CORE_SUBJECT_OPTIONS = ['OS', 'DBMS', 'CN', 'OOPs', 'SQL', 'Linux'];
export const SYSTEM_DESIGN_TRACKS = ['HLD', 'LLD', 'Patterns', 'Case Study'];
export const DSA_PLATFORMS = ['LeetCode', 'GFG', 'Codeforces', 'CodeStudio', 'HackerRank', 'Other'];
export const DSA_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
export const JOB_STATUSES = ['Applied', 'OA', 'Interview', 'Offer', 'Rejected'];
export const PROJECT_STATUSES = ['Planning', 'In Progress', 'Deployed', 'Completed'];

export const PILLAR_META = [
  {
    key: 'dsa',
    label: 'DSA',
    shortLabel: 'DSA',
    description: 'Solve daily coding problems',
    accent: '#6366f1',
  },
  {
    key: 'jobs',
    label: 'Job Apply',
    shortLabel: 'Jobs',
    description: 'Apply to target roles daily',
    accent: '#10b981',
  },
  {
    key: 'projects',
    label: 'Projects',
    shortLabel: 'Projects',
    description: 'Build, ship & polish portfolio projects',
    accent: '#f59e0b',
  },
  {
    key: 'aptitude',
    label: 'Logical Reasoning & Aptitude',
    shortLabel: 'Aptitude',
    description: 'Quant, puzzles & logical reasoning',
    accent: '#ec4899',
  },
  {
    key: 'communication',
    label: 'Communication',
    shortLabel: 'Comm',
    description: 'HR answers, mocks & speaking clarity',
    accent: '#06b6d4',
  },
  {
    key: 'core',
    label: 'Core Subjects',
    shortLabel: 'Core CS',
    description: 'OS, DBMS, CN, OOPs & SQL fundamentals',
    accent: '#8b5cf6',
  },
  {
    key: 'systemDesign',
    label: 'System Design',
    shortLabel: 'Sys Design',
    description: 'HLD, LLD & architecture patterns',
    accent: '#f97316',
  },
];

export function emptyDailyLog(memberId = '', logDate = '') {
  return {
    member_id: memberId,
    log_date: logDate,
    dsa_count: 0,
    dsa_notes: '',
    projects_done: 0,
    projects_minutes: 0,
    projects_notes: '',
    jobs_count: 0,
    jobs_notes: '',
    aptitude_done: 0,
    aptitude_count: 0,
    aptitude_notes: '',
    communication_done: 0,
    communication_minutes: 0,
    communication_notes: '',
    core_done: 0,
    core_subjects: '',
    core_notes: '',
    system_design_done: 0,
    system_design_track: '',
    system_design_notes: '',
    daily_reflection: '',
    updated_at: null,
  };
}

export function computeDailyScore(log, targets = DEFAULT_TARGETS) {
  const safeLog = log || emptyDailyLog();
  const dsaTarget = Math.max(1, Number(targets?.dsaTarget) || DEFAULT_TARGETS.dsaTarget);
  const jobsTarget = Math.max(1, Number(targets?.jobsTarget) || DEFAULT_TARGETS.jobsTarget);

  const pillarsDone = {
    dsa: (Number(safeLog.dsa_count) || 0) >= dsaTarget,
    jobs: (Number(safeLog.jobs_count) || 0) >= jobsTarget,
    projects: Boolean(safeLog.projects_done),
    aptitude: Boolean(safeLog.aptitude_done),
    communication: Boolean(safeLog.communication_done),
    core: Boolean(safeLog.core_done),
    systemDesign: Boolean(safeLog.system_design_done),
  };

  const completedCount = Object.values(pillarsDone).filter(Boolean).length;
  const hasAnyActivity =
    completedCount > 0 ||
    (Number(safeLog.dsa_count) || 0) > 0 ||
    (Number(safeLog.jobs_count) || 0) > 0 ||
    Boolean(safeLog.dsa_notes?.trim()) ||
    Boolean(safeLog.projects_notes?.trim()) ||
    Boolean(safeLog.jobs_notes?.trim()) ||
    Boolean(safeLog.aptitude_notes?.trim()) ||
    Boolean(safeLog.communication_notes?.trim()) ||
    Boolean(safeLog.core_notes?.trim()) ||
    Boolean(safeLog.system_design_notes?.trim());

  return {
    pillarsDone,
    completedCount,
    totalCount: 7,
    percentage: Math.round((completedCount / 7) * 100),
    hasAnyActivity,
  };
}

export function isValidDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function shiftDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
