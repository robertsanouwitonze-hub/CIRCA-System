import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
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
  StatusBadge,
} from '../../components/ui';
import { formatDate, initials, relativeTime, titleCase } from '../../lib/format';

const ATTENDANCE_TONE = {
  present: 'bg-emerald-500',
  absent: 'bg-red-500',
  late: 'bg-amber-500',
  excused: 'bg-brand-500',
};

const ATTENDANCE_BADGE = {
  present: 'green',
  absent: 'red',
  late: 'amber',
  excused: 'blue',
};

export default function ParentOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.parent.overview();
      setData(result || null);
    } catch (err) {
      setError(err.message || 'We could not load your family overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const children = useMemo(() => (Array.isArray(data?.children) ? data.children : []), [data]);
  const attendance = useMemo(
    () => (Array.isArray(data?.attendance_last_30_days) ? data.attendance_last_30_days : []),
    [data]
  );
  const announcements = useMemo(() => (Array.isArray(data?.announcements) ? data.announcements : []), [data]);
  const pending = useMemo(() => (Array.isArray(data?.pending_permissions) ? data.pending_permissions : []), [data]);
  const unread = Number(data?.unread_notifications || 0);
  const attendanceTotal = attendance.reduce((sum, row) => sum + Number(row?.c || 0), 0);

  if (loading) return <Loading label="Loading your family overview…" />;

  if (error) {
    return (
      <>
        <PageHeader eyebrow="Parent portal" title="Family overview" />
        <Alert tone="error" title="Your overview could not be loaded">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Parent portal"
        title="Family overview"
        subtitle="Attendance, announcements and permission requests for the children linked to your account."
        actions={
          <>
            <Link
              to="/parent/permissions"
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
            >
              <ClipboardCheck className="h-4 w-4" /> Request permission
            </Link>
            <Button variant="secondary" onClick={load}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {unread > 0 && (
        <Alert tone="info" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              You have <span className="font-semibold">{unread}</span> unread notification{unread === 1 ? '' : 's'}.
            </span>
            <Link to="/messages" className="font-semibold text-brand-800 hover:underline">
              Open messages
            </Link>
          </div>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="My children" subtitle="Open a child's profile to see attendance, results and permissions." bodyClassName="p-4 sm:p-5">
            {children.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No children linked yet"
                description="Your school links your account to your child's record. Contact the school office if a child is missing here."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {children.map((child) => (
                  <Link
                    key={child.id}
                    to={`/parent/children/${child.id}`}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-100 text-[13px] font-bold text-brand-800">
                        {initials(`${child.first_name || ''} ${child.last_name || ''}`)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-navy-900">
                          {child.first_name} {child.last_name}
                        </p>
                        <p className="truncate text-[12px] text-slate-500">
                          {child.classroom_name || 'Unassigned'} · {child.student_code || '—'}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <StatusBadge value={child.status} />
                          {child.relationship && <Badge tone="blue">{titleCase(child.relationship)}</Badge>}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-brand-600" />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="Attendance · last 30 days"
            subtitle={`${attendanceTotal} record${attendanceTotal === 1 ? '' : 's'} across your children`}
          >
            {attendanceTotal === 0 ? (
              <EmptyState
                icon={CalendarCheck}
                title="No attendance recorded yet"
                description="Attendance will appear here once your child's teacher marks the class register."
              />
            ) : (
              <div className="space-y-3">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  {attendance.map((row) => (
                    <span
                      key={row.status}
                      className={ATTENDANCE_TONE[row.status] || 'bg-slate-300'}
                      style={{ width: `${Math.round((Number(row.c || 0) / attendanceTotal) * 100)}%` }}
                      title={`${titleCase(row.status)}: ${row.c}`}
                    />
                  ))}
                </div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {attendance.map((row) => (
                    <li
                      key={row.status}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5"
                    >
                      <Badge tone={ATTENDANCE_BADGE[row.status] || 'slate'}>{titleCase(row.status)}</Badge>
                      <span className="text-sm font-bold text-navy-900">{row.c}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[12px] text-slate-500">
                  Counts cover the last 30 days of recorded school days. A day without a record is not counted.
                </p>
              </div>
            )}
          </Card>

          <Card
            title="Announcements"
            subtitle="The latest news from your school."
            actions={
              <Link to="/parent/announcements" className="text-[13px] font-semibold text-brand-700 hover:underline">
                View all
              </Link>
            }
            bodyClassName="p-0"
          >
            {announcements.length === 0 ? (
              <EmptyState icon={Megaphone} title="No announcements yet" description="School notices will appear here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {announcements.map((item) => (
                  <li key={item.id} className="px-5 py-4">
                    <p className="text-sm font-bold text-navy-900">{item.title || 'Untitled announcement'}</p>
                    {item.body && <p className="mt-1 line-clamp-2 whitespace-pre-line text-[13px] text-slate-600">{item.body}</p>}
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
            title="Pending requests"
            subtitle="Permission requests awaiting a school decision."
            actions={
              <Link to="/parent/permissions" className="text-[13px] font-semibold text-brand-700 hover:underline">
                All requests
              </Link>
            }
            bodyClassName="p-0"
          >
            {pending.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="Nothing pending"
                description="Requests you submit will be tracked here until the school decides."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {pending.map((request) => (
                  <li key={request.id} className="px-5 py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-semibold text-navy-900">
                        {request.first_name} {request.last_name}
                      </p>
                      <StatusBadge value={request.status} />
                    </div>
                    <p className="mt-0.5 text-[12px] text-slate-500">
                      {titleCase(request.type)} · {formatDate(request.start_date)} → {formatDate(request.end_date)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Notifications">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <Bell className="h-5 w-5" />
              </span>
              <div className="text-[13px] text-slate-600">
                {unread > 0 ? (
                  <>
                    <p className="font-semibold text-navy-900">
                      {unread} unread notification{unread === 1 ? '' : 's'}
                    </p>
                    <p className="mt-0.5">Decisions on permission requests and school notices are sent to your messages.</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-navy-900">You're all caught up</p>
                    <p className="mt-0.5">New school notices and decisions will appear in your messages.</p>
                  </>
                )}
                <Link to="/messages" className="mt-2 inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                  Go to messages <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
