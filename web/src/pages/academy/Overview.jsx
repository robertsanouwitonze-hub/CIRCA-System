import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Building2,
  Clock,
  FileText,
  Link2,
  MailX,
  Server,
  Users,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api';
import { formatDate, relativeTime, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Loading,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../../components/ui';

const BRAND = '#3b9df6';

function formatUptime(seconds) {
  const total = Number(seconds) || 0;
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function monthLabel(month) {
  if (!month) return '';
  const date = new Date(`${month}-01T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' });
}

export default function Overview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.overview();
      setData(result);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <Loading label="Loading platform overview…" />;

  if (error && !data) {
    return (
      <>
        <PageHeader eyebrow="Academy" title="Platform overview" />
        <Alert tone="error" title="Could not load the platform overview.">
          {error.message}
        </Alert>
        <div className="mt-4">
          <Button variant="secondary" onClick={load}>
            Try again
          </Button>
        </div>
      </>
    );
  }

  const schools = data?.schools || {};
  const applications = data?.applications || {};
  const accounts = data?.accounts || {};
  const invitations = data?.invitations || {};
  const health = data?.health || {};
  const growth = Array.isArray(data?.growth) ? data.growth : [];
  const recentSchools = Array.isArray(data?.recent_schools) ? data.recent_schools : [];
  const recentApplications = Array.isArray(data?.recent_applications) ? data.recent_applications : [];
  const recentActivity = Array.isArray(data?.recent_activity) ? data.recent_activity : [];
  const emailDown = health.email && health.email !== 'operational';

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Platform overview"
        subtitle="A live snapshot of schools, applications, accounts and platform health across CIRCA."
        actions={
          <Button variant="secondary" onClick={load} loading={loading}>
            Refresh
          </Button>
        }
      />

      {error && (
        <Alert tone="error" className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {emailDown && (
        <Alert tone="warning" title="Email delivery is unavailable." className="mb-5">
          The email service is not configured. Invitation and activation links must be shared with schools securely by
          other means.
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total schools"
          value={schools.total}
          hint={`${schools.active ?? 0} active · ${schools.pending ?? 0} pending`}
          icon={Building2}
        />
        <StatCard
          label="Pending applications"
          value={applications.pending}
          hint="Awaiting a decision"
          icon={FileText}
          tone="amber"
        />
        <StatCard
          label="Platform accounts"
          value={accounts.total}
          hint={`${accounts.active ?? 0} active · ${accounts.active_last_7_days ?? 0} signed in this week`}
          icon={Users}
          tone="green"
        />
        <StatCard
          label="Active invitations"
          value={invitations.active}
          hint="Usable school invitation links"
          icon={Link2}
          tone="navy"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card
          title="School registrations"
          subtitle="New schools per month over the last 6 months"
          className="xl:col-span-2"
        >
          {growth.length === 0 ? (
            <EmptyState title="No registration data yet" description="School growth will appear here once schools register." />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={growth} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={BRAND} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={BRAND} stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickFormatter={monthLabel}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    labelFormatter={(month) => monthLabel(month)}
                    formatter={(value) => [value, 'Schools']}
                    contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke={BRAND}
                    strokeWidth={2}
                    fill="url(#growthFill)"
                    name="Schools"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Platform health" subtitle="Service status over the last 7 days">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm text-slate-600">
                <Server className="h-4 w-4 text-slate-400" /> Database
              </span>
              <StatusBadge value={health.database || 'operational'} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm text-slate-600">
                {emailDown ? <MailX className="h-4 w-4 text-slate-400" /> : <Activity className="h-4 w-4 text-slate-400" />}
                Email service
              </span>
              <StatusBadge value={health.email || 'not_configured'} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm text-slate-600">
                <AlertTriangle className="h-4 w-4 text-slate-400" /> Incidents (7 days)
              </span>
              <span className="text-sm font-bold text-navy-900">{health.incidents_last_7_days ?? 0}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm text-slate-600">
                <Clock className="h-4 w-4 text-slate-400" /> API uptime
              </span>
              <span className="text-sm font-bold text-navy-900">{formatUptime(health.uptime_seconds)}</span>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-[12px] text-slate-500">
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">
                {schools.approved ?? 0} approved
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">
                {schools.suspended ?? 0} suspended
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">
                {schools.archived ?? 0} archived
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">
                {schools.rejected ?? 0} rejected
              </span>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card
          title="Recent schools"
          subtitle="The newest schools on the platform"
          actions={
            <Link to="/academy/schools" className="link text-[13px]">
              View all
            </Link>
          }
          padded={false}
        >
          {recentSchools.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No schools yet"
              description="Schools appear here as soon as they register or their application is approved."
            />
          ) : (
            <div className="table-wrap border-0 shadow-none">
              <table className="table min-w-[560px]">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>District</th>
                    <th>Students</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSchools.map((school) => (
                    <tr key={school.id}>
                      <td>
                        <Link to={`/academy/schools/${school.id}`} className="link">
                          {school.name || 'Unnamed school'}
                        </Link>
                        <span className="block text-[12px] text-slate-500">{titleCase(school.type)}</span>
                      </td>
                      <td>{school.district || '—'}</td>
                      <td>{school.students ?? 0}</td>
                      <td>
                        <StatusBadge value={school.status} />
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{formatDate(school.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Recent applications"
          subtitle="Latest school applications submitted"
          actions={
            <Link to="/academy/applications" className="link text-[13px]">
              Review
            </Link>
          }
          padded={false}
        >
          {recentApplications.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No applications yet"
              description="Applications submitted through the public registration form will appear here."
            />
          ) : (
            <div className="table-wrap border-0 shadow-none">
              <table className="table min-w-[560px]">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>Contact</th>
                    <th>Status</th>
                    <th>Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {recentApplications.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <Link to="/academy/applications" className="link">
                          {application.school_name || 'Unnamed application'}
                        </Link>
                        <span className="block text-[12px] text-slate-500">{application.district || '—'}</span>
                      </td>
                      <td className="text-slate-600">{application.contact_email || '—'}</td>
                      <td>
                        <StatusBadge value={application.status} />
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{formatDate(application.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Recent platform activity"
        subtitle="The latest actions recorded in the platform audit log"
        className="mt-6"
      >
        {recentActivity.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No activity visible"
            description="Recent activity is only shown to platform staff with audit access. You may not have permission to read the audit log."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {recentActivity.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-900">{titleCase(item.action) || '—'}</p>
                  <p className="truncate text-[12px] text-slate-500">
                    {item.actor_email || 'System'} · {titleCase(item.entity) || 'platform'}
                  </p>
                </div>
                <span className="text-[12px] text-slate-500">{relativeTime(item.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
