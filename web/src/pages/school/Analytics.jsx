import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Building2, ShieldQuestion, TrendingUp, UserCog, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { titleCase } from '../../lib/format';
import {
  Alert,
  Card,
  EmptyState,
  Loading,
  PageHeader,
  StatCard,
  StatusBadge,
  cn,
} from '../../components/ui';

const PIE_COLORS = ['#10b981', '#ef4444', '#f59e0b', '#3b9df6', '#8b5cf6', '#94a3b8', '#06b6d4'];

export default function Analytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const result = await api.school.analytics();
        if (alive) {
          setData(result);
          setError('');
        }
      } catch (err) {
        if (alive) setError(err.message || 'Failed to load analytics.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const totals = data?.totals || {};

  const attendanceData = useMemo(
    () =>
      (data?.attendance_last_30_days || [])
        .filter((row) => row && row.c)
        .map((row) => ({ name: titleCase(row.status) || 'Unknown', value: row.c })),
    [data]
  );

  const classroomData = useMemo(
    () =>
      (data?.by_classroom || []).map((row) => ({
        name: row?.name || '—',
        students: row?.students || 0,
      })),
    [data]
  );

  const growthData = useMemo(
    () =>
      (data?.student_growth || []).map((row) => ({
        month: row?.month || '—',
        students: row?.c || 0,
      })),
    [data]
  );

  const staffRoleData = useMemo(
    () =>
      (data?.staff_by_role || []).map((row) => ({
        role: titleCase(row?.role) || 'Unknown',
        staff: row?.c || 0,
      })),
    [data]
  );

  const permissions = data?.permissions || [];
  const permissionTotal = permissions.reduce((sum, row) => sum + (row?.c || 0), 0);

  if (loading) return <Loading label="Loading analytics…" />;

  if (error) {
    return (
      <Alert tone="error" title="Could not load analytics">
        {error}
      </Alert>
    );
  }

  const hasAnyChart =
    attendanceData.length > 0 || classroomData.length > 0 || growthData.length > 0 || staffRoleData.length > 0;

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="Analytics"
        subtitle="Enrolment trends, attendance patterns and permission activity across your school."
      />

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Students" value={totals.students} icon={Users} tone="brand" />
        <StatCard label="Classrooms" value={totals.classrooms} icon={Building2} tone="navy" />
        <StatCard label="Departments" value={totals.departments} icon={Activity} tone="brand" />
        <StatCard
          label="Permissions recorded"
          value={permissionTotal}
          icon={ShieldQuestion}
          hint="All statuses, latest period"
          tone="amber"
        />
      </div>

      {!hasAnyChart && permissionTotal === 0 && (
        <Alert tone="info" title="Not enough data yet" className="mb-6">
          Charts will appear once your school starts recording attendance, enrolments and permissions.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Attendance breakdown" subtitle="Recorded attendance by status over the last 30 days">
          {attendanceData.length === 0 ? (
            <EmptyState icon={Activity} title="No attendance data" description="No attendance has been recorded recently." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={attendanceData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={95}
                    paddingAngle={2}
                  >
                    {attendanceData.map((entry, index) => (
                      <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Students per classroom" subtitle="Current enrolment distribution">
          {classroomData.length === 0 ? (
            <EmptyState icon={Building2} title="No classrooms" description="Create classrooms to see enrolment here." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classroomData} margin={{ top: 4, right: 8, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={52}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip cursor={{ fill: 'rgba(59,157,246,0.08)' }} />
                  <Bar dataKey="students" name="Students" fill="#1f7fe0" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Student growth" subtitle="New students per month">
          {growthData.length === 0 ? (
            <EmptyState icon={TrendingUp} title="No growth data" description="Enrolment history will appear here." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={growthData} margin={{ top: 4, right: 12, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="students"
                    name="New students"
                    stroke="#1f7fe0"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#1f7fe0' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Staff by role" subtitle="Distribution of staff members across roles">
          {staffRoleData.length === 0 ? (
            <EmptyState icon={UserCog} title="No staff data" description="Invite staff to see the role distribution." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={staffRoleData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    type="category"
                    dataKey="role"
                    width={110}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <Tooltip cursor={{ fill: 'rgba(59,157,246,0.08)' }} />
                  <Bar dataKey="staff" name="Staff" fill="#1a68b8" radius={[0, 4, 4, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card title="Permission status summary" subtitle="Permission requests grouped by status" className="mt-6">
        {permissions.length === 0 ? (
          <EmptyState
            icon={ShieldQuestion}
            title="No permission data"
            description="Permission requests and their outcomes will be summarised here."
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {permissions.map((row, index) => (
              <div key={row.status || index} className="card p-4">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge value={row.status} />
                  <span className={cn('text-2xl font-extrabold text-navy-900')}>{row.c ?? 0}</span>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  {permissionTotal > 0 ? `${Math.round(((row.c || 0) / permissionTotal) * 100)}% of all requests` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
