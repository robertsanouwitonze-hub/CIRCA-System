import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  ShieldAlert,
  User,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime, relativeTime, titleCase } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Loading,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Textarea,
  useToast,
} from '../../components/ui';

function prettyMetadata(metadata) {
  if (metadata === null || metadata === undefined || metadata === '') return null;
  if (typeof metadata === 'object') {
    try {
      return JSON.stringify(metadata, null, 2);
    } catch {
      return null;
    }
  }
  try {
    return JSON.stringify(JSON.parse(metadata), null, 2);
  } catch {
    return String(metadata);
  }
}

function DetailRow({ label, value }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2.5 last:border-0">
      <span className="text-[13px] font-semibold text-slate-500">{label}</span>
      <span className="text-right text-sm text-navy-900">{value ?? '—'}</span>
    </div>
  );
}

export default function SchoolDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [action, setAction] = useState(null); // 'suspend' | 'restore' | 'archive'
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.school(id);
      setData(result);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <Loading label="Loading school…" />;

  if (error && !data) {
    return (
      <>
        <PageHeader eyebrow="Academy · Schools" title="School" />
        <Alert tone="error" title="Could not load this school.">
          {error.message}
        </Alert>
        <div className="mt-4">
          <Link to="/academy/schools" className="link">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" /> Back to schools
            </Button>
          </Link>
        </div>
      </>
    );
  }

  const school = data?.school || {};
  const application = data?.application || null;
  const counts = data?.counts || {};
  const history = Array.isArray(data?.history) ? data.history : [];
  const status = school.status;

  const openAction = (name) => {
    setReason('');
    setAction(name);
  };

  const runAction = async () => {
    if (!action) return;
    if ((action === 'suspend' || action === 'archive') && !reason.trim()) {
      toast('A reason is required for this action.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (action === 'suspend') await api.academy.suspendSchool(id, { reason: reason.trim() });
      else if (action === 'restore') await api.academy.restoreSchool(id);
      else if (action === 'archive') await api.academy.archiveSchool(id, { reason: reason.trim() });
      toast(
        action === 'suspend'
          ? 'School suspended. Its sessions have been revoked.'
          : action === 'restore'
            ? 'School restored to active status.'
            : 'School archived.'
      );
      setAction(null);
      setReason('');
      await load();
    } catch (err) {
      toast(err.message || 'The action could not be completed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const canSuspend = status === 'active' || status === 'approved';
  const canRestore = status === 'suspended';
  const canArchive = ['active', 'approved', 'suspended', 'pending'].includes(status);

  return (
    <>
      <PageHeader
        eyebrow="Academy · Schools"
        title={school.name || 'School'}
        subtitle={`${titleCase(school.type) || 'School'} · ${school.district || 'District not set'}`}
        actions={
          <>
            <Link to="/academy/schools">
              <Button variant="secondary">
                <ArrowLeft className="h-4 w-4" /> All schools
              </Button>
            </Link>
            {canSuspend && (
              <Button variant="danger" onClick={() => openAction('suspend')}>
                <ShieldAlert className="h-4 w-4" /> Suspend
              </Button>
            )}
            {canRestore && (
              <Button variant="primary" onClick={() => openAction('restore')}>
                <CheckCircle2 className="h-4 w-4" /> Restore
              </Button>
            )}
            {canArchive && (
              <Button variant="secondary" onClick={() => openAction('archive')}>
                <Archive className="h-4 w-4" /> Archive
              </Button>
            )}
          </>
        }
      />

      {error && (
        <Alert tone="error" className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <StatusBadge value={status} />
        {school.status_reason && (
          <span className="text-[13px] text-slate-600">
            Reason: <span className="font-medium text-navy-900">{school.status_reason}</span>
          </span>
        )}
        {status === 'archived' && !school.status_reason && (
          <span className="text-[13px] text-slate-500">This school is archived and read-only.</span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Active students" value={counts.students ?? 0} icon={Building2} />
        <StatCard label="Staff accounts" value={counts.staff ?? 0} tone="green" icon={User} />
        <StatCard label="Parent accounts" value={counts.parents ?? 0} tone="navy" icon={User} />
        <StatCard label="Classrooms" value={counts.classrooms ?? 0} tone="brand" icon={MapPin} />
        <StatCard label="Departments" value={counts.departments ?? 0} tone="amber" icon={Building2} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="School profile" subtitle="Registration details">
          <DetailRow label="Type" value={titleCase(school.type)} />
          <DetailRow label="Sector" value={titleCase(school.sector)} />
          <DetailRow label="District" value={school.district} />
          <DetailRow label="Address" value={school.address} />
          <DetailRow
            label="Email"
            value={
              school.email ? (
                <a className="link" href={`mailto:${school.email}`}>
                  {school.email}
                </a>
              ) : null
            }
          />
          <DetailRow
            label="Phone"
            value={
              school.phone ? (
                <a className="link" href={`tel:${school.phone}`}>
                  {school.phone}
                </a>
              ) : null
            }
          />
          <DetailRow label="Registered" value={formatDateTime(school.created_at)} />
          {school.approved_at && <DetailRow label="Approved" value={formatDateTime(school.approved_at)} />}
          {school.suspended_at && <DetailRow label="Suspended" value={formatDateTime(school.suspended_at)} />}
          {school.archived_at && <DetailRow label="Archived" value={formatDateTime(school.archived_at)} />}
        </Card>

        <Card title="School owner" subtitle="Account that manages this school workspace">
          <DetailRow
            label="Name"
            value={
              <span className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-700">
                  {(school.owner_name || '?').slice(0, 1).toUpperCase()}
                </span>
                {school.owner_name || 'Not activated yet'}
              </span>
            }
          />
          <DetailRow
            label="Email"
            value={
              school.owner_email ? (
                <a className="link" href={`mailto:${school.owner_email}`}>
                  {school.owner_email}
                </a>
              ) : null
            }
          />
          <DetailRow label="Account status" value={<StatusBadge value={school.owner_status || 'invited'} />} />
          <DetailRow label="Last sign-in" value={school.owner_last_login ? relativeTime(school.owner_last_login) : 'Never'} />
        </Card>

        <Card title="Application" subtitle="The registration application behind this school">
          {!application ? (
            <EmptyState
              icon={Building2}
              title="No application on file"
              description="This school was not created through a public application, or the application is unavailable."
            />
          ) : (
            <>
              <DetailRow label="Applying school" value={application.school_name} />
              <DetailRow label="Contact" value={application.contact_name} />
              <DetailRow
                label="Contact email"
                value={
                  application.contact_email ? (
                    <a className="link" href={`mailto:${application.contact_email}`}>
                      {application.contact_email}
                    </a>
                  ) : null
                }
              />
              <DetailRow label="Contact phone" value={application.contact_phone} />
              <DetailRow label="Status" value={<StatusBadge value={application.status} />} />
              <DetailRow label="Submitted" value={formatDateTime(application.created_at)} />
              {application.decision_reason && (
                <DetailRow label="Decision note" value={application.decision_reason} />
              )}
            </>
          )}
        </Card>
      </div>

      <Card
        title="Audit history"
        subtitle="Append-only record of every action taken on this school"
        className="mt-6"
        padded={false}
      >
        {history.length === 0 ? (
          <EmptyState title="No history recorded" description="Actions taken on this school will appear here." />
        ) : (
          <div className="table-wrap border-0 shadow-none">
            <table className="table min-w-[760px]">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {history.map((row) => {
                  const metadata = prettyMetadata(row.metadata);
                  const expanded = expandedRow === row.id;
                  return (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap text-slate-600">{formatDateTime(row.created_at)}</td>
                      <td>
                        <span className="block font-medium text-navy-900">{row.actor_email || 'System'}</span>
                        {row.actor_role && (
                          <Badge tone="slate" className="mt-0.5">
                            {titleCase(row.actor_role)}
                          </Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap font-medium text-navy-900">{titleCase(row.action)}</td>
                      <td className="whitespace-nowrap text-slate-600">{titleCase(row.entity)}</td>
                      <td>
                        {metadata ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setExpandedRow(expanded ? null : row.id)}
                              className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:text-brand-800"
                            >
                              {expanded ? 'Hide' : 'View'} metadata{' '}
                              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                            {expanded && (
                              <pre className="mt-2 max-w-lg overflow-x-auto rounded-lg bg-slate-50 p-3 text-[12px] leading-relaxed text-slate-700">
                                {metadata}
                              </pre>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={action === 'suspend'}
        onClose={() => setAction(null)}
        title="Suspend school"
        description="Suspending immediately revokes all sessions for this school. A reason is recorded in the audit log and sent to the school."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAction(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={runAction} loading={busy}>
              Suspend school
            </Button>
          </>
        }
      >
        <Field label="Reason" required error={reason && !reason.trim() ? 'A reason is required.' : undefined}>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this school is being suspended…"
          />
        </Field>
      </Modal>

      <Modal
        open={action === 'archive'}
        onClose={() => setAction(null)}
        title="Archive school"
        description="Archiving removes the school from active use. A reason is required and recorded in the audit log."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAction(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={runAction} loading={busy}>
              Archive school
            </Button>
          </>
        }
      >
        <Field label="Reason" required error={reason && !reason.trim() ? 'A reason is required.' : undefined}>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this school is being archived…"
          />
        </Field>
      </Modal>

      <ConfirmDialog
        open={action === 'restore'}
        onClose={() => setAction(null)}
        onConfirm={runAction}
        busy={busy}
        title="Restore school"
        description="This will return the school to active status and allow its users to sign in again."
        confirmLabel="Restore school"
        tone="primary"
      />
    </>
  );
}
