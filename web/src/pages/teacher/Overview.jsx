import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Megaphone,
  RefreshCw,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Loading,
  PageHeader,
  StatCard,
} from '../../components/ui';
import { formatDate, initials, relativeTime, titleCase } from '../../lib/format';

function greetingFor(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function TeacherOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.teaching.overview();
      setData(result || null);
    } catch (err) {
      setError(err.message || 'We could not load your teaching overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <Loading label="Loading your teaching overview…" />;

  if (error) {
    return (
      <>
        <PageHeader eyebrow="Teaching" title="Overview" />
        <Alert tone="error" title="Your overview could not be loaded">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      </>
    );
  }

  const overview = data || {};
  const user = overview.user || {};
  const counts = overview.counts || {};
  const classrooms = Array.isArray(overview.classrooms) ? overview.classrooms : [];
  const announcements = Array.isArray(overview.announcements) ? overview.announcements : [];
  const approved = Array.isArray(overview.approved_permissions) ? overview.approved_permissions : [];
  const today = overview.today || new Date().toISOString().slice(0, 10);
  const firstName = String(user.full_name || '').split(' ').filter(Boolean)[0];

  return (
    <>
      <PageHeader
        eyebrow="Teaching"
        title={`${greetingFor()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={`${titleCase(user.role || 'teacher')} · ${formatDate(today, { weekday: 'long' })}`}
        actions={
          <>
            <Link
              to="/teaching/attendance"
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
            >
              <CalendarCheck className="h-4 w-4" /> Take attendance
            </Link>
            <Button variant="secondary" onClick={load}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="My classrooms" value={counts.classrooms ?? 0} hint="Classes assigned to you" icon={BookOpen} tone="brand" />
        <StatCard label="Students" value={counts.students ?? 0} hint="Active students in your classes" icon={Users} tone="navy" />
        <StatCard
          label="Attendance today"
          value={counts.attendance_recorded_today ?? 0}
          hint={`Records captured for ${formatDate(today)}`}
          icon={CalendarCheck}
          tone="green"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card
            title="My classrooms"
            subtitle="Open a class to record today's attendance."
            actions={
              <Link to="/teaching/attendance" className="text-[13px] font-semibold text-brand-700 hover:underline">
                Attendance register
              </Link>
            }
            bodyClassName="p-4 sm:p-5"
          >
            {classrooms.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="No classrooms assigned yet"
                description="Once a school administrator assigns you a class, it will appear here."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {classrooms.map((room) => (
                  <Link
                    key={room.id}
                    to={`/teaching/attendance?classroom=${room.id}`}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                        <BookOpen className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-navy-900">{room.name || 'Classroom'}</p>
                        <p className="text-[12px] text-slate-500">
                          {room.student_count ?? 0} student{(room.student_count ?? 0) === 1 ? '' : 's'}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-brand-600" />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="Announcements"
            subtitle="The latest notices for teachers."
            actions={
              <Link to="/announcements" className="text-[13px] font-semibold text-brand-700 hover:underline">
                View all
              </Link>
            }
            bodyClassName="p-0"
          >
            {announcements.length === 0 ? (
              <EmptyState icon={Megaphone} title="No announcements yet" description="School announcements will show up here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {announcements.map((item) => (
                  <li key={item.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-navy-900">{item.title || 'Untitled announcement'}</p>
                      {item.audience && <Badge tone="blue">{titleCase(item.audience)}</Badge>}
                    </div>
                    {item.body && <p className="mt-1 line-clamp-3 whitespace-pre-line text-[13px] text-slate-600">{item.body}</p>}
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      {item.author_name || 'School office'} · {relativeTime(item.created_at) || formatDate(item.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card
            title="Approved permissions"
            subtitle="Students away from class with an approved request."
            bodyClassName="p-0"
          >
            {approved.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="Nothing approved"
                description="Approved absence and leave requests for your students will be listed here."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {approved.map((request) => (
                  <li key={request.id} className="flex items-start gap-3 px-5 py-3.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-800">
                      {initials(`${request.first_name || ''} ${request.last_name || ''}`)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-navy-900">
                        {request.first_name} {request.last_name}
                      </p>
                      <p className="mt-0.5 text-[12px] text-slate-500">
                        {titleCase(request.type)} · {formatDate(request.start_date)} → {formatDate(request.end_date)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Quick links">
            <div className="space-y-2">
              <Link
                to="/teaching/attendance"
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13px] font-semibold text-navy-900 transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                Attendance register <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
              <Link
                to="/teaching/lookup"
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13px] font-semibold text-navy-900 transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                Student lookup <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
              <Link
                to="/messages"
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13px] font-semibold text-navy-900 transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                Messages <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
