import { lazyNamedExport } from '@shared/lib/lazyComponent';

export {
  MASTERY_THRESHOLD_PERCENT,
  MAX_EXAM_SCORE,
  UNT_TOPICS,
} from './domain/analyticsConstants';
export {
  calculateKPIs,
  calculateExtendedKPIs,
  calculateStudyStreak,
} from './domain/kpiCalculator';
export {
  calculateTopicMastery,
  MIN_QUESTIONS_FOR_TOPIC_CONCLUSION,
} from './domain/topicMasteryCalculator';
export { computeScoreTimeline } from './domain/scoreTimelineCalculator';
export { calculateTaskTypeAnalytics } from './domain/taskTypeAnalyticsCalculator';
export { calculateTimeAnalytics } from './domain/timeAnalyticsCalculator';
export { buildStudentAnalytics } from './domain/studentAnalytics';

export {
  analyticsRepository,
  createAnalyticsRepository,
} from './data/analyticsRepository';

export { useStudentAnalytics } from './hooks/useStudentAnalytics';

export const AnalyticsDashboard = lazyNamedExport(
  () => import('./ui/AnalyticsDashboard'),
  'AnalyticsDashboard'
);
export { StreakFlame } from './ui/StreakFlame';
