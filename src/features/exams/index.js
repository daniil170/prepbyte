import { lazyNamedExport } from '@shared/lib/lazyComponent';

export const StudentExamJoinPage = lazyNamedExport(
  () => import('./ui/StudentExamJoinPage'),
  'StudentExamJoinPage'
);
export const StudentExamPage = lazyNamedExport(
  () => import('./ui/StudentExamPage'),
  'StudentExamPage'
);
export const StudentExamResultPage = lazyNamedExport(
  () => import('./ui/StudentExamResultPage'),
  'StudentExamResultPage'
);
export { useStudentExamJoin } from './hooks/useStudentExamJoin';
export { useStudentExamSession } from './hooks/useStudentExamSession';
