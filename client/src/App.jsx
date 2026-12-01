import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';

// Layout & Protected Route
import AppLayout from './components/layout/AppLayout';
import ProtectedRoute from './components/layout/ProtectedRoute';
import LoadingSpinner from './components/common/LoadingSpinner';

// Auth Pages (eagerly loaded for instant initial paint)
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import ForgotPassword from './pages/auth/ForgotPassword';

// Shared & Route-Split Pages
const BookDetails = lazy(() => import('./pages/BookDetails'));
const NotFound = lazy(() => import('./pages/NotFound'));

// Admin Pages
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Books = lazy(() => import('./pages/admin/Books'));
const Categories = lazy(() => import('./pages/admin/Categories'));
const Students = lazy(() => import('./pages/admin/Students'));
const Circulation = lazy(() => import('./pages/admin/Circulation'));
const Reservations = lazy(() => import('./pages/admin/Reservations'));
const Fines = lazy(() => import('./pages/admin/Fines'));
const Reports = lazy(() => import('./pages/admin/Reports'));
const Settings = lazy(() => import('./pages/admin/Settings'));
const Notifications = lazy(() => import('./pages/admin/Notifications'));
const Announcements = lazy(() => import('./pages/admin/Announcements'));
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'));

// Student Pages
const StudentDashboard = lazy(() => import('./pages/student/Dashboard'));
const BookCatalog = lazy(() => import('./pages/student/BookCatalog'));
const MyBooks = lazy(() => import('./pages/student/MyBooks'));
const MyReservations = lazy(() => import('./pages/student/MyReservations'));
const MyFines = lazy(() => import('./pages/student/MyFines'));
const Profile = lazy(() => import('./pages/student/Profile'));
const Favorites = lazy(() => import('./pages/student/Favorites'));
const ReadingHistory = lazy(() => import('./pages/student/ReadingHistory'));
const StudentNotifications = lazy(() => import('./pages/student/Notifications'));

// Root redirector based on authentication status & role
const RootRedirect = () => {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
  return <Navigate to="/student/dashboard" replace />;
};

const PageLoader = () => (
  <div className="min-h-[50vh] flex items-center justify-center">
    <LoadingSpinner text="Loading module..." size="lg" />
  </div>
);

export const App = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public Auth Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Main Layout Nested Routes */}
        <Route element={<AppLayout />}>
          <Route path="/" element={<RootRedirect />} />

          {/* Catalog & Book Details */}
          <Route path="/catalog" element={<BookCatalog />} />
          <Route path="/books/external/:externalId" element={<BookDetails />} />
          <Route path="/books/:id" element={<BookDetails />} />

          {/* Admin Routes */}
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/books"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Books />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/categories"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Categories />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/students"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Students />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/circulation"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Circulation />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/reservations"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Reservations />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/fines"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Fines />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/reports"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Reports />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/notifications"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Notifications />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/announcements"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Announcements />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AuditLogs />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Settings />
              </ProtectedRoute>
            }
          />

          {/* Student Routes */}
          <Route
            path="/student/dashboard"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/my-books"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <MyBooks />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/my-reservations"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <MyReservations />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/my-fines"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <MyFines />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/profile"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/favorites"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <Favorites />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/history"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <ReadingHistory />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/notifications"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                <StudentNotifications />
              </ProtectedRoute>
            }
          />
        </Route>

        {/* 404 Fallback */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

export default App;
