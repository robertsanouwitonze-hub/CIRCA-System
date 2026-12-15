import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  GraduationCap,
  Lock,
  Megaphone,
  RefreshCw,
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

export default function ParentChildDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);

  const load = useCallback(async () => {
    if (!id) {
      setDenied(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setDenied(false);
    try {
      const result = await api.parent.child(id);
      setData(result || null);
    } catch (err) {
      setData(null);
      if (err.status === 404 || err.status === 403) {
        setDenied(true);
        setError(err.message || 'This student is not linked to your account.');
      } else {
        setError(err.message || 'This child’s record could not be loaded.');
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const student = data?.student || null;
  const summary = useMemo(
    () => (Array.isArray(data?.attendance_last_30_days) ? data.attendance_last_30_days : []),
    [data]
  );
  const recent = useMemo(() => (Array.isArray(data?.recent_attendance) ? data.recent_attendance : []), [data]);
  const academics = useMemo(() => (Array.isArray(data?.academics) ? data.academics : []), [data]);
  const permissions = useMemo(() => (Array.isArray(data?.permissions) ? data.permissions : []), [data]);
  const announcements = useMemo(() => (Array.isArray(data?.announcements) ? data.announcements : []), [data]);
  const summaryTotal = summary.reduce((sum, row) => sum + Number(row?.c || 0), 0);

  const backLink = (
    <Link to="/parent" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline">
      <ArrowLeft className="h-3.5 w-3.5" /> Family overview
    </Link>
  );

  if (loading) return <Loading label="Loading your child’s record…" />;

  if (denied) {
    return (
      <>
        <PageHeader eyebrow="Parent portal" title="Child record" />
        <Card>
          <EmptyState
            icon={Lock}
            title="Access denied"
            description={
              error ||
              'This student is not linked to your account. If this looks wrong, ask your school office to verify your guardian link.'
            }
            action={
              <Link
                to="/parent"
                className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
              >
                <ArrowLeft className="h-4 w-4" /> Back to family overview
              </Link>
            }
          />
        </Card>
      </>
    );
  }

  if (error || !student) {
    return (
      <>
        <PageHeader eyebrow="Parent portal" title="Child record" />
        <Alert tone="error" title="This record could not be loaded">
          <p>{error || 'The student record was not returned by the server.'}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      </>
    );
  }

  return (
    <>
      <div className="mb-4">{backLink}</div>
      <PageHeader
        eyebrow="Parent portal"
        title={`${student.first_name || ''} ${student.last_name || ''}`.trim() || 'Child record'}
        subtitle="Attendance, academic results and permission history."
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

      <Card className="mb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-100 text-lg font-black text-brand-800">
              {initials(`${student.first_name || ''} ${student.last_name || ''}`)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-lg font-extrabold text-navy-900">
                  {student.first_name} {student.last_name}
                </p>
                <StatusBadge value={student.status} />
                {student.relationship && <Badge tone="blue">{titleCase(student.relationship)}</Badge>}
              </div>
              <p className="mt-1 text-[13px] text-slate-600">
                Student ID {student.student_code || '—'} · SDMS {student.sdms_id || '—'}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:text-right">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Classroom</dt>
              <dd className="font-semibold text-navy-900">{student.classroom_name || 'Unassigned'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Date of birth</dt>
              <dd className="font-semibold text-navy-900">{formatDate(student.date_of_birth)}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Gender</dt>
              <dd className="font-semibold text-navy-900">{student.gender ? titleCase(student.gender) : '—'}</dd>
            </div>
          </dl>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card
            title="Recent attendance"
            subtitle="The last recorded school days."
            bodyClassName="p-0"
            actions={<span className="text-[12px] text-slate-500">{recent.length} record{recent.length === 1 ? '' : 's'}</span>}
          >
            {recent.length === 0 ? (
              <EmptyState
                icon={CalendarCheck}
                title="No attendance recorded yet"
                description="Attendance appears once your child's teacher marks the register."
              />
            ) : (
              <div className="table-wrap rounded-none border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((row) => (
                      <tr key={`${row.date}-${row.status}`}>
                        <td className="whitespace-nowrap font-semibold text-navy-900">{formatDate(row.date)}</td>
                        <td>
                          <StatusBadge value={row.status} />
                        </td>
                        <td className="text-slate-600">{row.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Academics" subtitle="Results recorded by the school." bodyClassName="p-0">
            {academics.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="No results recorded yet"
                description="Subject scores and remarks will appear here as teachers publish them."
              />
            ) : (
              <div className="table-wrap rounded-none border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Term</th>
                      <th>Score</th>
                      <th>Grade</th>
                      <th>Remarks</th>
                      <th>Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {academics.map((record, index) => (
                      <tr key={`${record.subject_name}-${record.term}-${index}`}>
                        <td className="font-semibold text-navy-900">{record.subject_name || '—'}</td>
                        <td className="whitespace-nowrap text-slate-600">{record.term || '—'}</td>
                        <td className="whitespace-nowrap font-semibold text-navy-900">
                          {record.score === null || record.score === undefined ? '—' : record.score}
                        </td>
                        <td>
                          {record.grade ? <Badge tone="blue">{record.grade}</Badge> : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="text-slate-600">{record.remarks || '—'}</td>
                        <td className="whitespace-nowrap text-[12px] text-slate-500">{formatDate(record.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Permission history" subtitle="Requests submitted for this child." bodyClassName="p-0">
            {permissions.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No permission requests"
                description="Submit a request from the Permissions page to track it here."
                action={
                  <Link
                    to="/parent/permissions"
                    className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
                  >
                    Request permission
                  </Link>
                }
              />
            ) : (
              <div className="table-wrap rounded-none border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Dates</th>
                      <th>Status</th>
                      <th>Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {permissions.map((request) => (
                      <tr key={request.id}>
                        <td>
                          <p className="font-semibold text-navy-900">{titleCase(request.type)}</p>
                          {request.reason && (
                            <p className="mt-0.5 line-clamp-2 text-[12px] text-slate-500">{request.reason}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-slate-600">
                          {formatDate(request.start_date)} → {formatDate(request.end_date)}
                        </td>
                        <td>
                          <StatusBadge value={request.status} />
                        </td>
                        <td className="text-slate-600">
                          {request.decision_note ? (
                            <span className="line-clamp-2">{request.decision_note}</span>
                          ) : request.status === 'pending' ? (
                            <span className="text-[12px] text-slate-400">Awaiting review</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Attendance · last 30 days" subtitle={`${summaryTotal} recorded day${summaryTotal === 1 ? '' : 's'}`}>
            {summaryTotal === 0 ? (
              <EmptyState icon={CalendarCheck} title="Nothing recorded" description="No attendance in the last 30 days." />
            ) : (
              <div className="space-y-3">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  {summary.map((row) => (
                    <span
                      key={row.status}
                      className={ATTENDANCE_TONE[row.status] || 'bg-slate-300'}
                      style={{ width: `${Math.round((Number(row.c || 0) / summaryTotal) * 100)}%` }}
                      title={`${titleCase(row.status)}: ${row.c}`}
                    />
                  ))}
                </div>
                <ul className="space-y-2">
                  {summary.map((row) => (
                    <li key={row.status} className="flex items-center justify-between">
                      <Badge tone={ATTENDANCE_BADGE[row.status] || 'slate'}>{titleCase(row.status)}</Badge>
                      <span className="text-sm font-bold text-navy-900">
                        {row.c} <span className="text-[12px] font-medium text-slate-500">day{Number(row.c) === 1 ? '' : 's'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card title="School announcements" bodyClassName="p-0">
            {announcements.length === 0 ? (
              <EmptyState icon={Megaphone} title="No announcements" description="School notices will appear here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {announcements.slice(0, 4).map((item) => (
                  <li key={item.id} className="px-5 py-3.5">
                    <p className="text-[13px] font-semibold text-navy-900">{item.title || 'Untitled announcement'}</p>
                    {item.body && <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-[12px] text-slate-600">{item.body}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">
                      {item.author_name || 'School office'} · {relativeTime(item.created_at) || formatDate(item.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Record details">
            <dl className="space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Student ID</dt>
                <dd className="font-semibold text-navy-900">{student.student_code || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">SDMS ID</dt>
                <dd className="font-semibold text-navy-900">{student.sdms_id || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Classroom</dt>
                <dd className="flex items-center gap-1.5 font-semibold text-navy-900">
                  <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                  {student.classroom_name || 'Unassigned'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Guardian relationship</dt>
                <dd className="font-semibold text-navy-900">{student.relationship ? titleCase(student.relationship) : '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Enrolment status</dt>
                <dd>
                  <StatusBadge value={student.status} />
                </dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
              Viewing a child record is recorded in the school audit log for safeguarding.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
