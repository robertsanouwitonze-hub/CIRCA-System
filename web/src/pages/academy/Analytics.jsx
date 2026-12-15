import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Percent, TrendingUp } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api';
import { todayISO, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../../components/ui';

const BRAND = '#3b9df6';
const BRAND_DARK = '#1f7fe0';
const NAVY = '#081c31';
const PIE_COLORS = ['#3b9df6', '#1f7fe0', '#081c31', '#93d1fd', '#60b8fa', '#1b5794', '#8bb4de'];

function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function monthLabel(month) {
  if (!month) return '';
  const date = new Date(`${month}-01T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

const tooltipStyle = { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 };

export default function Analytics() {
  const [from, setFrom] = useState(isoDaysAgo(180));
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.analytics({ from, to });
      setData(result);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    if (!from || !to || new Date(from) > new Date(to)) return;
    load();
  }, [load, from, to]);

  const series = useMemo(() => (Array.isArray(data?.series) ? data.series : []), [data]);
  const schoolsByStatus = useMemo(() => {
    const map = data?.schools_by_status || {};
    return Object.entries(map).map(([status, count]) => ({ status, count }));
  }, [data]);
  const accountsByPortal = useMemo(() => {
    const list = Array.isArray(data?.accounts_by_portal) ? data.accounts_by_portal : [];
    return list.map((row) => ({ name: titleCase(row.portal) || 'Unknown', value: row.c ?? 0 }));
  }, [data]);
  const applicationsByStatus = useMemo(() => {
    const list = Array.isArray(data?.applications?.by_status) ? data.applications.by_status : [];
    return list.map((row) => ({ status: row.status, count: row.c ?? 0 }));
  }, [data]);
  const attendance = useMemo(() => {
    const list = Array.isArray(data?.attendance_last_30_days) ? data.attendance_last_30_days : [];
    return list.map((row) => ({ status: row.status, count: row.c ?? 0 }));
  }, [data]);
  const emailDelivery = useMemo(() => {
    const list = Array.isArray(data?.availability?.email_delivery) ? data.availability.email_delivery : [];
    return list.map((row) => ({ status: row.delivery_status, count: row.c ?? 0 }));
  }, [data]);

  const metricsAvailable = data?.metrics_available || {};
  const emailMetricsAvailable = metricsAvailable.email_delivery !== false;
  const approvalRate = data?.applications?.approval_rate;
  const conversionRate = data?.invitations?.conversion_rate;
  const rangeInvalid = !from || !to || new Date(from) > new Date(to);

  const reloadDisabled = rangeInvalid;

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Platform analytics"
        subtitle="Registrations, approvals, accounts and invitation performance across the platform."
        actions={
          <Button variant="secondary" onClick={load} loading={loading} disabled={reloadDisabled}>
            Refresh
          </Button>
        }
      />

      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="From" htmlFor="analytics-from" className="w-full sm:w-44">
            <Input
              id="analytics-from"
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="To" htmlFor="analytics-to" className="w-full sm:w-44">
            <Input id="analytics-to" type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} />
          </Field>
          {rangeInvalid && (
            <p className="text-xs font-medium text-red-600">The start date must be on or before the end date.</p>
          )}
        </div>
      </Card>

      {error && (
        <Alert tone="error" title="Could not load analytics." className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {!emailMetricsAvailable && (
        <Alert tone="warning" title="Email metrics are unavailable." className="mb-5">
          The email service is not configured, so delivery metrics below are marked as unavailable.
        </Alert>
      )}

      {loading && !data ? (
        <Loading label="Loading analytics…" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Approval rate"
              value={approvalRate === null || approvalRate === undefined ? 'Not available yet' : `${approvalRate}%`}
              hint="Of decided applications"
              icon={Percent}
              tone="green"
            />
            <StatCard
              label="Invitation conversion"
              value={
                conversionRate === null || conversionRate === undefined ? 'Not available yet' : `${conversionRate}%`
              }
              hint={`${data?.invitations?.used ?? 0} of ${data?.invitations?.total ?? 0} invitations used`}
              icon={TrendingUp}
              tone="brand"
            />
            <StatCard
              label="Service availability"
              value={<StatusBadge value={data?.availability?.status} />}
              hint={`${data?.availability?.incidents ?? 0} incidents in range`}
              icon={BarChart3}
              tone="navy"
            />
            <StatCard
              label="Email service"
              value={<StatusBadge value={data?.availability?.email_service} />}
              hint={emailMetricsAvailable ? 'Delivery metrics available' : 'Delivery metrics unavailable'}
              icon={AlertTriangle}
              tone="amber"
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Card title="Registrations vs approvals" subtitle="New schools and approved schools per month">
              {series.length === 0 ? (
                <EmptyState title="No data in this range" description="Adjust the date range to see registrations." />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="month"
                        tickFormatter={monthLabel}
                        tick={{ fill: '#64748b', fontSize: 12 }}
                        tickLine={false}
                        axisLine={{ stroke: '#e2e8f0' }}
                      />
                      <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} tickLine={false} axisLine={false} />
                      <Tooltip labelFormatter={monthLabel} contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 13 }} />
                      <Bar dataKey="schools" name="Registered" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Line
                        type="monotone"
                        dataKey="approved"
                        name="Approved"
                        stroke={NAVY}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card title="Accounts by portal" subtitle="New accounts created in the selected range, by portal">
              {accountsByPortal.length === 0 ? (
                <EmptyState title="No accounts in this range" description="New accounts will appear here as they register." />
              ) : (
                <div className="flex h-72 w-full flex-col">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={accountsByPortal}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="52%"
                        outerRadius="80%"
                        paddingAngle={2}
                      >
                        {accountsByPortal.map((entry, index) => (
                          <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 13 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Card title="Schools by status" subtitle="Current status of every school on the platform">
              {schoolsByStatus.length === 0 ? (
                <EmptyState title="No schools yet" />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={schoolsByStatus} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} tickLine={false} axisLine={false} />
                      <YAxis
                        type="category"
                        dataKey="status"
                        width={82}
                        tickFormatter={titleCase}
                        tick={{ fill: '#64748b', fontSize: 12 }}
                        tickLine={false}
                        axisLine={{ stroke: '#e2e8f0' }}
                      />
                      <Tooltip
                        formatter={(value, name) => [value, titleCase(name)]}
                        labelFormatter={titleCase}
                        contentStyle={tooltipStyle}
                      />
                      <Bar dataKey="count" name="Schools" fill={BRAND_DARK} radius={[0, 4, 4, 0]} maxBarSize={18} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card title="Applications by status" subtitle="Application outcomes in the selected range">
              {applicationsByStatus.length === 0 ? (
                <EmptyState title="No applications in this range" />
              ) : (
                <ul className="space-y-3">
                  {applicationsByStatus.map((row) => (
                    <li key={row.status} className="flex items-center justify-between gap-3">
                      <StatusBadge value={row.status} />
                      <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <span
                          className="rounded-full bg-brand-500"
                          style={{
                            width: `${Math.min(100, (row.count / Math.max(1, applicationsByStatus[0].count)) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="w-8 text-right text-sm font-bold text-navy-900">{row.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title={emailMetricsAvailable ? 'Email delivery' : 'Email delivery (unavailable)'}
              subtitle={
                emailMetricsAvailable
                  ? 'Notification delivery outcomes in the selected range'
                  : 'The email service is not configured'
              }
            >
              {!emailMetricsAvailable ? (
                <Alert tone="warning">
                  Email delivery metrics are unavailable because the email service is not configured.
                </Alert>
              ) : emailDelivery.length === 0 ? (
                <EmptyState title="No notifications in this range" />
              ) : (
                <ul className="space-y-3">
                  {emailDelivery.map((row) => (
                    <li key={row.status} className="flex items-center justify-between gap-3">
                      <StatusBadge value={row.status || 'unknown'} />
                      <span className="text-sm font-bold text-navy-900">{row.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card
            title="Attendance (last 30 days)"
            subtitle="Attendance records by status across all schools"
            className="mt-6"
          >
            {attendance.length === 0 ? (
              <EmptyState title="No attendance recorded yet" description="Attendance appears here once schools start recording it." />
            ) : (
              <div className="flex flex-wrap gap-3">
                {attendance.map((row) => (
                  <div key={row.status} className="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5">
                    <StatusBadge value={row.status} />
                    <span className="text-sm font-bold text-navy-900">{row.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
