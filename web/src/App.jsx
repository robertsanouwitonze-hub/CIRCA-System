import { Navigate, Route, Routes } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import AppShell from './components/AppShell';
import { Loading, PageHeader, Card } from './components/ui';
import { can, useAuth } from './lib/auth';
import { homeFor } from './lib/format';

import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import Activate from './pages/Activate';
import AcademyJoin from './pages/AcademyJoin';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import UpdateDetails from './pages/UpdateDetails';
import NotFound from './pages/NotFound';

import AcademyOverview from './pages/academy/Overview';
import AcademySchools from './pages/academy/Schools';
import AcademySchoolDetail from './pages/academy/SchoolDetail';
import AcademyApplications from './pages/academy/Applications';
import AcademyInvitations from './pages/academy/Invitations';
import AcademyAnalytics from './pages/academy/Analytics';
import AcademyStaff from './pages/academy/Staff';
import AcademyAudit from './pages/academy/Audit';
import AcademySettings from './pages/academy/Settings';
import AcademyEmailDelivery from './pages/academy/EmailDelivery';

import SchoolOverview from './pages/school/Overview';
import SchoolStaff from './pages/school/Staff';
import SchoolDepartments from './pages/school/Departments';
import SchoolClassrooms from './pages/school/Classrooms';
import SchoolStudents from './pages/school/Students';
import SchoolStudentDetail from './pages/school/StudentDetail';
import SchoolImportStudents from './pages/school/ImportStudents';
import SchoolAnalytics from './pages/school/Analytics';
import SchoolPermissions from './pages/school/Permissions';
import SchoolProfile from './pages/school/Profile';

import TeacherOverview from './pages/teacher/Overview';
import TeacherAttendance from './pages/teacher/Attendance';
import TeacherLookup from './pages/teacher/Lookup';

import Health from './pages/welfare/Health';
import Discipline from './pages/welfare/Discipline';

import ParentOverview from './pages/parent/Overview';
import ParentChildDetail from './pages/parent/ChildDetail';
import ParentPermissions from './pages/parent/Permissions';
import ParentAnnouncements from './pages/parent/Announcements';
import ParentProfile from './pages/parent/Profile';

import Messages from './pages/shared/Messages';
import Announcements from './pages/shared/Announcements';
import Account from './pages/shared/Account';

function FullPageLoading() {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50">
      <Loading label="Loading your workspace…" />
    </div>
  );
}

function AccessDenied() {
  return (
    <div>
      <PageHeader title="Access restricted" subtitle="Your role does not include this area." />
      <Card>
        <div className="flex items-start gap-3 text-sm text-slate-600">
          <ShieldAlert className="mt-0.5 h-5 w-5 text-amber-500" />
          <p>
            CIRCA protects sensitive school records with server-side permissions. If you believe you should have access,
            contact your school owner or CIRCA Academy.
          </p>
        </div>
      </Card>
    </div>
  );
}

function Gate({ portal, roles, permission, children }) {
  const { user } = useAuth();
  if (portal && user.portal !== portal) return <Navigate to={homeFor(user)} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  if (permission && !can(user, permission)) return <AccessDenied />;
  return children;
}

function Shell() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/login" replace />;
  return <AppShell />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/login/:portal" element={<Login />} />
      <Route path="/academy/join" element={<AcademyJoin />} />
      <Route path="/register" element={<Register />} />
      <Route path="/activate" element={<Activate />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/update-details" element={<UpdateDetails />} />

      <Route element={<Shell />}>
        <Route path="/dashboard" element={<Navigate to="/" replace />} />

        <Route
          path="/academy"
          element={
            <Gate portal="academy">
              <AcademyOverview />
            </Gate>
          }
        />
        <Route
          path="/academy/schools"
          element={
            <Gate portal="academy">
              <AcademySchools />
            </Gate>
          }
        />
        <Route
          path="/academy/schools/:id"
          element={
            <Gate portal="academy">
              <AcademySchoolDetail />
            </Gate>
          }
        />
        <Route
          path="/academy/applications"
          element={
            <Gate portal="academy">
              <AcademyApplications />
            </Gate>
          }
        />
        <Route
          path="/academy/invitations"
          element={
            <Gate portal="academy">
              <AcademyInvitations />
            </Gate>
          }
        />
        <Route
          path="/academy/analytics"
          element={
            <Gate portal="academy" permission="analytics.read">
              <AcademyAnalytics />
            </Gate>
          }
        />
        <Route
          path="/academy/staff"
          element={
            <Gate portal="academy">
              <AcademyStaff />
            </Gate>
          }
        />
        <Route
          path="/academy/audit"
          element={
            <Gate portal="academy" permission="audit.read">
              <AcademyAudit />
            </Gate>
          }
        />
        <Route
          path="/academy/settings"
          element={
            <Gate portal="academy" permission="settings.manage">
              <AcademySettings />
            </Gate>
          }
        />
        <Route
          path="/academy/email"
          element={
            <Gate portal="academy" permission="settings.manage">
              <AcademyEmailDelivery />
            </Gate>
          }
        />

        <Route
          path="/school"
          element={
            <Gate portal="school">
              <SchoolOverview />
            </Gate>
          }
        />
        <Route
          path="/school/students"
          element={
            <Gate portal="school" permission="students.read.basic">
              <SchoolStudents />
            </Gate>
          }
        />
        <Route
          path="/school/students/import"
          element={
            <Gate portal="school" permission="imports.run">
              <SchoolImportStudents />
            </Gate>
          }
        />
        <Route
          path="/school/students/:id"
          element={
            <Gate portal="school" permission="students.read.basic">
              <SchoolStudentDetail />
            </Gate>
          }
        />
        <Route
          path="/school/staff"
          element={
            <Gate portal="school" permission="staff.manage">
              <SchoolStaff />
            </Gate>
          }
        />
        <Route
          path="/school/departments"
          element={
            <Gate portal="school" permission="departments.manage">
              <SchoolDepartments />
            </Gate>
          }
        />
        <Route
          path="/school/classrooms"
          element={
            <Gate portal="school">
              <SchoolClassrooms />
            </Gate>
          }
        />
        <Route
          path="/school/permissions"
          element={
            <Gate portal="school" permission="permissions.read">
              <SchoolPermissions />
            </Gate>
          }
        />
        <Route
          path="/school/analytics"
          element={
            <Gate portal="school" permission="analytics.read">
              <SchoolAnalytics />
            </Gate>
          }
        />
        <Route
          path="/school/profile"
          element={
            <Gate portal="school" permission="school.manage">
              <SchoolProfile />
            </Gate>
          }
        />

        <Route
          path="/teaching"
          element={
            <Gate portal="school">
              <TeacherOverview />
            </Gate>
          }
        />
        <Route
          path="/teaching/attendance"
          element={
            <Gate portal="school">
              <TeacherAttendance />
            </Gate>
          }
        />
        <Route
          path="/teaching/lookup"
          element={
            <Gate portal="school">
              <TeacherLookup />
            </Gate>
          }
        />

        <Route
          path="/health"
          element={
            <Gate portal="school" roles={['health_officer', 'school_owner']}>
              <Health />
            </Gate>
          }
        />
        <Route
          path="/discipline"
          element={
            <Gate portal="school" roles={['discipline_officer', 'school_owner']}>
              <Discipline />
            </Gate>
          }
        />

        <Route
          path="/parent"
          element={
            <Gate portal="parent">
              <ParentOverview />
            </Gate>
          }
        />
        <Route
          path="/parent/children/:id"
          element={
            <Gate portal="parent">
              <ParentChildDetail />
            </Gate>
          }
        />
        <Route
          path="/parent/permissions"
          element={
            <Gate portal="parent">
              <ParentPermissions />
            </Gate>
          }
        />
        <Route
          path="/parent/announcements"
          element={
            <Gate portal="parent">
              <ParentAnnouncements />
            </Gate>
          }
        />
        <Route
          path="/parent/profile"
          element={
            <Gate portal="parent">
              <ParentProfile />
            </Gate>
          }
        />

        <Route path="/messages" element={<Messages />} />
        <Route path="/announcements" element={<Announcements />} />
        <Route path="/account" element={<Account />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
