import { lazyNamedExport } from '@shared/lib/lazyComponent';

// Domain
export {
  createGroup,
  validateGroupName,
  addStudentToGroupEntity,
  removeStudentFromGroupEntity,
} from './domain/group';
export { calculateTeacherOverview } from './domain/teacherOverview';
export {
  enrichStudentSummary,
  formatActivityDate,
} from './domain/studentProfile';
export {
  createExam,
  validateExamInput,
  isExamAccessibleByStudent,
} from './domain/exam';
export {
  EXAM_STATUS,
  canTransitionExamStatus,
  transitionExamStatus,
} from './domain/examLifecycle';
export {
  generateExamPin,
  isValidExamPin,
  normalizeExamPin,
} from './domain/examPin';
export {
  createExamSession,
  startExamSession,
  updateExamSessionAnswer,
  toggleExamSessionFlag,
  submitExamSession,
  getExamSessionRemainingSeconds,
  isExamSessionExpired,
  EXAM_SESSION_STATUS,
} from './domain/examSession';

// Data
export { groupRepository, createGroupRepository } from './data/groupRepository';
export {
  teacherStudentRepository,
  createTeacherStudentRepository,
} from './data/teacherStudentRepository';
export { examRepository, createExamRepository } from './data/examRepository';
export {
  documentToExam,
  examToDocument,
  documentToExamSession,
  examSessionToDocument,
} from './data/examMappers';
export {
  submitExamSessionClient,
  submitExamSessionService,
  startExamSessionClient,
} from './data/submitExamSessionService';

// Hooks
export { useTeacherOverview } from './hooks/useTeacherOverview';
export { useTeacherStudents } from './hooks/useTeacherStudents';
export { useTeacherStudentDetails } from './hooks/useTeacherStudentDetails';
export { useTeacherGroups } from './hooks/useTeacherGroups';
export { useTeacherGroupDetails } from './hooks/useTeacherGroupDetails';
export { useTeacherExams } from './hooks/useTeacherExams';
export { useTeacherExamLive } from './hooks/useTeacherExamLive';
export { useTeacherQuestions } from './hooks/useTeacherQuestions';
export { useExamBuilder } from './hooks/useExamBuilder';
export { useTeacherExamResults } from './hooks/useTeacherExamResults';
export { useTeacherStudentAnalytics } from './hooks/useTeacherStudentAnalytics';

// UI (route-level code splitting)
export const TeacherLayout = lazyNamedExport(
  () => import('./ui/TeacherLayout'),
  'TeacherLayout'
);
export const TeacherOverviewPage = lazyNamedExport(
  () => import('./ui/TeacherOverviewPage'),
  'TeacherOverviewPage'
);
export const TeacherStudentsPage = lazyNamedExport(
  () => import('./ui/TeacherStudentsPage'),
  'TeacherStudentsPage'
);
export const TeacherStudentDetailPage = lazyNamedExport(
  () => import('./ui/TeacherStudentDetailPage'),
  'TeacherStudentDetailPage'
);
export const TeacherGroupsPage = lazyNamedExport(
  () => import('./ui/TeacherGroupsPage'),
  'TeacherGroupsPage'
);
export const TeacherGroupDetailPage = lazyNamedExport(
  () => import('./ui/TeacherGroupDetailPage'),
  'TeacherGroupDetailPage'
);
export const TeacherExamsPage = lazyNamedExport(
  () => import('./ui/TeacherExamsPage'),
  'TeacherExamsPage'
);
export const TeacherExamLivePage = lazyNamedExport(
  () => import('./ui/TeacherExamLivePage'),
  'TeacherExamLivePage'
);
export const TeacherExamFormPage = lazyNamedExport(
  () => import('./ui/TeacherExamFormPage'),
  'TeacherExamFormPage'
);
export const TeacherExamResultsPage = lazyNamedExport(
  () => import('./ui/TeacherExamResultsPage'),
  'TeacherExamResultsPage'
);
export const TeacherStudentAnalyticsPage = lazyNamedExport(
  () => import('./ui/TeacherStudentAnalyticsPage'),
  'TeacherStudentAnalyticsPage'
);
export const TeacherQuestionsPage = lazyNamedExport(
  () => import('./ui/TeacherQuestionsPage'),
  'TeacherQuestionsPage'
);
export const TeacherQuestionFormPage = lazyNamedExport(
  () => import('./ui/TeacherQuestionFormPage'),
  'TeacherQuestionFormPage'
);
export { CreateExamModal } from './ui/CreateExamModal';
