export type FileType = "pdf" | "image" | "handwritten";
export type ZoneStatus = "locked" | "available" | "in_progress" | "mastered" | "review_due";
export type QuizDifficulty = "remember" | "understand" | "apply" | "analyze" | "evaluate" | "create";

export type OcrWord = {
  word: string;
  confidence: number;
};

export type UserProfile = {
  userId: string;
  displayName: string | null;
  xp: number;
  level: number;
  currentStreak: number;
  longestStreak: number;
  lastStudyDate: string | null;
  energy: number;
  energyLastRefill: string;
  energyRefillCost?: number;
  energyRefillUsedToday?: boolean;
  gems: number;
  streakFreezesAvailable: number;
  dailyGoalMinutes: number;
  todayStudySeconds: number;
  timezone: string;
  reminderTime: string;
  notificationsEnabled: boolean;
  onboarded: boolean;
  studyHeatmap?: { date: string; value: number }[];
};

export type DailyQuest = {
  id: string;
  key: "complete_zone" | "high_score" | "review_zone";
  title: string;
  description: string;
  target: number;
  progress: number;
  rewardGems: number;
  claimed: boolean;
};

export type StreakDay = {
  date: string;
  studied: boolean;
  frozen: boolean;
  today: boolean;
};

export type Zone = {
  id: string;
  islandId: string;
  zoneOrder: number;
  title: string;
  chunkText: string;
  status: ZoneStatus;
  unlockThreshold: number;
  masteryScore: number;
  nextReviewDate: string | null;
  reviewDue?: boolean;
};

export type Island = {
  id: string;
  title: string;
  fileType: FileType;
  fileUrl?: string | null;
  extractedText: string | null;
  extractedTextConfidence: number | null;
  extractedTextWords?: OcrWord[] | null;
  textReviewed: boolean;
  totalZones: number;
  masteredZones: number;
  progressPercentage: number;
  createdAt: string;
  nextReviewDue: string | null;
};

export type IslandDetail = Island & {
  zones: Zone[];
};

export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  difficulty?: QuizDifficulty;
};

/**
 * Returned by `submit_quiz_attempt` after the answers are scored. The answer
 * key stays on the server; this is the only place correctness is revealed.
 */
export type QuizReviewItem = {
  questionIndex: number;
  correctText: string;
  explanation: string;
  isCorrect: boolean;
};

export type Quiz = {
  id: string;
  zoneId: string;
  questions: QuizQuestion[];
};

/** Returned by check_quiz_answer() after the first selected option is recorded. */
export type QuizAnswerCheckResult = {
  isCorrect: boolean;
  correctText: string;
  explanation?: string;
};

export type ReviewDue = {
  zoneId: string;
  islandId: string;
  islandTitle: string;
  zoneTitle: string;
  nextReviewDate: string;
  masteryScore: number;
};

export type RecentActivity = {
  id: string;
  label: string;
  detail: string;
  createdAt: string;
};

export type Dashboard = {
  profile: UserProfile;
  dailyQuests: DailyQuest[];
  streakWeek: StreakDay[];
  islands: Island[];
  dueReviews: ReviewDue[];
  recentActivity: RecentActivity[];
  studyGoalProgress: number;
};

export type EnergyOutcome = "charged" | "free_pass" | "zero_energy_practice" | "review";

export type QuizAccessRefill = {
  cost: number;
  usedToday: boolean;
  canAfford: boolean;
  missingGems: number;
  available: boolean;
};

export type QuizAccess = {
  zoneId: string;
  isFirstAttempt: boolean;
  energy: number;
  energyMax: number;
  gems: number;
  freeScoreThresholdPct: number;
  firstAttemptEnergyCost: number;
  zeroEnergyXpMultiplier: number;
  zeroEnergyQuizGems: number;
  mode: "first_attempt" | "review";
  showOutOfEnergy: boolean;
  showCostBriefing: boolean;
  nextRefillAt: string | null;
  refill: QuizAccessRefill;
};

export type PracticeStartResult = {
  recorded: boolean;
  reason?: string;
  eventId?: number;
};

export type QuizAttemptInput = {
  quizId: string;
  zoneId: string;
  answers: {
    questionIndex: number;
    selectedOption: string;
  }[];
  timeSpentSeconds: number;
};

export type QuizAttemptResult = {
  attemptId: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  xpEarned: number;
  gemsEarned: number;
  energyUsed: number;
  /** Present on servers running migration 018; older mocks may omit it. */
  energyOutcome?: EnergyOutcome;
  isReview: boolean;
  leveledUp: boolean;
  streakExtended: boolean;
  freezeUsed: boolean;
  streakUpdated: boolean;
  nextZoneUnlocked: boolean;
  reviewScheduled: boolean;
  zoneStatus: ZoneStatus;
  review: QuizReviewItem[];
  profile: UserProfile;
};

/**
 * Passed through router state when a finished quiz opens the next zone, so the
 * island map can show the panda crossing from the completed stop to the new one.
 */
export type PandaCrossing = {
  fromId: string;
  toId: string;
};