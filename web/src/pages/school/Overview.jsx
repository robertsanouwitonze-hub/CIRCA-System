import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  LayoutDashboard,
  MailPlus,
  Megaphone,
  ShieldQuestion,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Loading,
  PageHeader,
  StatCard,
  StatusBadge,
  cn,
} from '../../components/ui';

const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'];
const STATUS_COLORS = {
  present: '#10b981',
  absent: '#ef4444',
  late: '#f59e0b',
  excused: '#3b9df6',
};

export default function Overview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const result = await api.school.overview();
        if (alive) {
          setData(result);
          setError('');
        }
      } catch (err) {
        if (alive) setError(err.message || 'Failed to load the school overview.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const school = data?.school || null;
  const counts = data?.counts || {};

  const classroomData = useMemo(
    () =>
      (data?.by_classroom || []).map((row) => ({
        name: row?.name || '—',
        students: row?.students || 0,
      })),
    [data]
  );

  const attendanceData = useMemo(() => {
    const byDate = new Map();
    (data?.attendance || []).forEach((row) => {
      if (!row?.date) return;
      const key = String(row.date).slice(0, 10);
      if (!byDate.has(key)) byDate.set(key, { date: key });
      const bucket = byDate.get(key);
      const status = row.status || 'unknown';
      bucket[status] = (bucket[status] || 0) + (row.c || 0);
    });
    return Array.from(byDate.values())
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(-30);
  }, [data]);

  const recentStudents = data?.recent_students || [];
  const announcements = data?.announcements || [];

  if (loading) return <Loading label="Loading school overview…" />;

  if (error) {
    return (
      <Alert tone="error" title="Could not load the overview">
        {error}
      </Alert>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title={school?.name || 'School overview'}
        subtitle="A snapshot of your school: enrolment, staff, attendance and recent activity."
        actions={
          <>
            <Link to="/school/students">
              <Button variant="secondary" size="sm">
                <Users className="h-4 w-4" /> Students
              </Button>
            </Link>
            <Link to="/school/staff">
              <Button size="sm">
                <UserCog className="h-4 w-4" /> Manage staff
              </Button>
            </Link>
          </>
        }
      />

      {school && school.status !== 'active' && (
        <Alert tone="warning" title={`School status: ${titleCase(school.status)}`} className="mb-6">
          Your school is not currently active. Some features may be limited until CIRCA Academy restores
          your school to active status. Contact support if you believe this is a mistake.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Students" value={counts.students} icon={Users} tone="brand" />
        <StatCard label="Staff" value={counts.staff} icon={UserCog} tone="navy" />
        <StatCard label="Parents" value={counts.parents} icon={UserPlus} tone="green" />
        <StatCard label="Classrooms" value={counts.classrooms} icon={Building2} tone="brand" />
        <StatCard label="Departments" value={counts.departments} icon={LayoutDashboard} tone="navy" />
        <StatCard
          label="Pending items"
          value={(counts.pending_permissions || 0) + (counts.pending_invitations || 0)}
          hint={`${counts.pending_permissions || 0} permissions · ${counts.pending_invitations || 0} invitations`}
          icon={ClipboardList}
          tone="amber"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card
          title="Students by classroom"
          subtitle="Current enrolment per classroom"
          actions={
            <Link to="/school/classrooms" className="text-[13px] font-semibold text-brand-700 hover:underline">
              Manage classrooms
            </Link>
          }
        >
          {classroomData.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No classrooms yet"
              description="Create classrooms to start enrolling students."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classroomData} margin={{ top: 4, right: 8, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip cursor={{ fill: 'rgba(59,157,246,0.08)' }} />
                  <Bar dataKey="students" name="Students" fill="#1f7fe0" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card
          title="Attendance trend"
          subtitle="Daily counts by status (most recent 30 recorded days)"
          actions={
            <Link to="/school/analytics" className="text-[13px] font-semibold text-brand-700 hover:underline">
              Full analytics
            </Link>
          }
        >
          {attendanceData.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No attendance recorded yet"
              description="Attendance will appear here once teachers start recording it."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={attendanceData} margin={{ top: 4, right: 8, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(value) => String(value).slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip cursor={{ fill: 'rgba(59,157,246,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {ATTENDANCE_STATUSES.filter((status) => attendanceData.some((d) => d[status] > 0)).map(
                    (status) => (
                      <Bar
                        key={status}
                        dataKey={status}
                        stackId="attendance"
                        name={titleCase(status)}
                        fill={STATUS_COLORS[status] || '#94a3b8'}
                        radius={[3, 3, 0, 0]}
                        maxBarSize={28}
                      />
                    )
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title="Recently added students"
          subtitle="The latest enrolments in your school"
          padded={false}
          actions={
            <Link to="/school/students" className="text-[13px] font-semibold text-brand-700 hover:underline">
              View all
            </Link>
          }
        >
          {recentStudents.length === 0 ? (
            <EmptyState
              icon={UserPlus}
              title="No students yet"
              description="Add your first student to get started."
              action={
                <Link to="/school/students">
                  <Button size="sm">
                    <UserPlus className="h-4 w-4" /> Add student
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="table-wrap border-0">
              <table className="table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Code</th>
                    <th>Added</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {recentStudents.map((student) => (
                    <tr key={student.id}>
                      <td className="font-semibold">
                        {student.first_name} {student.last_name}
                      </td>
                      <td className="font-mono text-[13px] text-slate-600">{student.student_code || '—'}</td>
                      <td className="text-slate-600">{formatDate(student.created_at)}</td>
                      <td className="text-right">
                        <Link
                          to={`/school/students/${student.id}`}
                          className="text-[13px] font-semibold text-brand-700 hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Announcements"
          subtitle="Latest messages shared with your school"
        >
          {announcements.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No announcements"
              description="Announcements you publish will appear here."
            />
          ) : (
            <ul className="space-y-4">
              {announcements.slice(0, 5).map((item) => (
                <li key={item.id} className="border-b border-slate-100 pb-4 last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-navy-900">{item.title || 'Untitled'}</p>
                    <StatusBadge value={item.audience ? `${item.audience}` : null} />
                  </div>
                  <p className="mt-1 line-clamp-2 text-[13px] text-slate-600">{item.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {item.author_name ? `${item.author_name} · ` : ''}
                    {formatDateTime(item.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {(counts.pending_permissions > 0 || counts.pending_invitations > 0) && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {counts.pending_permissions > 0 && (
            <Link to="/school/permissions" className="card flex items-center gap-3 p-4 hover:bg-brand-50/40">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600">
                <ShieldQuestion className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-navy-900">
                  {counts.pending_permissions} permission {counts.pending_permissions === 1 ? 'request' : 'requests'} awaiting a decision
                </span>
                <span className="text-[13px] text-slate-500">Review and approve or reject them.</span>
              </span>
            </Link>
          )}
          {counts.pending_invitations > 0 && (
            <Link to="/school/staff" className="card flex items-center gap-3 p-4 hover:bg-brand-50/40">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <MailPlus className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-navy-900">
                  {counts.pending_invitations} staff {counts.pending_invitations === 1 ? 'invitation' : 'invitations'} pending
                </span>
                <span className="text-[13px] text-slate-500">Follow up or revoke outstanding invitations.</span>
              </span>
            </Link>
          )}
        </div>
      )}

      {school && (
        <p className={cn('mt-6 text-center text-xs text-slate-400')}>
          <AlertTriangle className="mr-1 inline h-3 w-3" />
          School profile · status <span className="font-semibold">{titleCase(school.status)}</span> · created{' '}
          {formatDate(school.created_at)}
        </p>
      )}
    </div>
  );
}
