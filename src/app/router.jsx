import { createBrowserRouter } from 'react-router-dom';
import {
  AdminRoute,
  LoginPage,
  ProtectedRoute,
  PublicOnlyRoute,
  RegisterPage,
  TeacherRoute,
} from '@features/auth';
import { AnalyticsDashboard } from '@features/analytics';
import { AdminVariantsPage } from '@features/question-bank';
import { TestPage } from '@features/testing';
import {
  TeacherLayout,
  TeacherOverviewPage,
  TeacherStudentsPage,
  TeacherStudentDetailPage,
  TeacherGroupsPage,
  TeacherGroupDetailPage,
  TeacherExamsPage,
  TeacherExamLivePage,
  TeacherExamFormPage,
  TeacherExamResultsPage,
  TeacherStudentAnalyticsPage,
  TeacherQuestionsPage,
  TeacherQuestionFormPage,
} from '@features/teacher';
import { StudentExamJoinPage, StudentExamPage } from '@features/exams';
import { AppShell } from './AppShell';
import LandingPage from './pages/LandingPage';
import HomePage from './pages/HomePage';
import PracticePage from './pages/PracticePage';
import TestsHubPage from './pages/TestsHubPage';
import ProfilePage from './pages/ProfilePage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import CookiePolicyPage from './pages/CookiePolicyPage';

export const routes = [
  {
    element: <AppShell />,
    children: [
      {
        path: '/',
        element: (
          <ProtectedRoute>
            <HomePage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/practice',
        element: (
          <ProtectedRoute>
            <PracticePage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/mistakes',
        element: (
          <ProtectedRoute>
            <PracticePage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/tests',
        element: (
          <ProtectedRoute>
            <TestsHubPage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/profile',
        element: (
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/landing',
        element: <LandingPage />,
      },
      {
        path: '/admin/variants',
        element: (
          <AdminRoute>
            <AdminVariantsPage />
          </AdminRoute>
        ),
      },
      {
        path: '/teacher',
        element: (
          <TeacherRoute>
            <TeacherLayout />
          </TeacherRoute>
        ),
        children: [
          {
            index: true,
            element: <TeacherOverviewPage />,
          },
          {
            path: 'students',
            element: <TeacherStudentsPage />,
          },
          {
            path: 'students/:studentId',
            element: <TeacherStudentDetailPage />,
          },
          {
            path: 'groups',
            element: <TeacherGroupsPage />,
          },
          {
            path: 'groups/:groupId',
            element: <TeacherGroupDetailPage />,
          },
          {
            path: 'exams',
            element: <TeacherExamsPage />,
          },
          {
            path: 'exams/new',
            element: <TeacherExamFormPage />,
          },
          {
            path: 'exams/:examId/edit',
            element: <TeacherExamFormPage />,
          },
          {
            path: 'exams/:examId',
            element: <TeacherExamLivePage />,
          },
          {
            path: 'exams/:examId/results',
            element: <TeacherExamResultsPage />,
          },
          {
            path: 'exams/:examId/results/:studentId',
            element: <TeacherStudentAnalyticsPage />,
          },
          {
            path: 'questions',
            element: <TeacherQuestionsPage />,
          },
          {
            path: 'questions/new',
            element: <TeacherQuestionFormPage />,
          },
          {
            path: 'questions/:questionId/edit',
            element: <TeacherQuestionFormPage />,
          },
        ],
      },
      {
        path: '/exam/join',
        element: (
          <ProtectedRoute>
            <StudentExamJoinPage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/exam/:examId',
        element: (
          <ProtectedRoute>
            <StudentExamPage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/exam/:examId/result',
        element: (
          <ProtectedRoute>
            <StudentExamPage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/analytics',
        element: (
          <ProtectedRoute>
            <AnalyticsDashboard />
          </ProtectedRoute>
        ),
      },
      {
        path: '/test/:sessionId',
        element: (
          <ProtectedRoute>
            <TestPage />
          </ProtectedRoute>
        ),
      },
      {
        path: '/login',
        element: (
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        ),
      },
      {
        path: '/register',
        element: (
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        ),
      },
      {
        path: '/privacy-policy',
        element: <PrivacyPolicyPage />,
      },
      {
        path: '/cookie-policy',
        element: <CookiePolicyPage />,
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
