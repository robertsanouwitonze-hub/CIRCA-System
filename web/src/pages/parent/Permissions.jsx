import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Plus, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
  useToast,
} from '../../components/ui';
import { formatDate, formatDateTime, titleCase } from '../../lib/format';

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
];

const emptyForm = { student_id: '', type: '', reason: '', start_date: '', end_date: '' };

export default function ParentPermissions() {
  const toast = useToast();
  const [permissions, setPermissions] = useState([]);
  const [types, setTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formErrors, setFormErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [children, setChildren] = useState([]);
  const [childrenLoading, setChildrenLoading] = useState(false);
  const [childrenError, setChildrenError] = useState('');

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.parent.permissions();
      setPermissions(Array.isArray(data?.permissions) ? data.permissions : []);
      setTypes(Array.isArray(data?.types) ? data.types : []);
    } catch (err) {
      setPermissions([]);
      setError(err.message || 'Your permission requests could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadChildren = useCallback(async () => {
    setChildrenLoading(true);
    setChildrenError('');
    try {
      const data = await api.parent.children();
      const list = Array.isArray(data?.children) ? data.children : [];
      setChildren(list);
      setForm((current) => ({
        ...current,
        student_id: current.student_id || (list[0] ? list[0].id : ''),
      }));
    } catch (err) {
      setChildren([]);
      setChildrenError(err.message || 'Your children could not be loaded.');
    } finally {
      setChildrenLoading(false);
    }
  }, []);

  const openModal = () => {
    setForm(emptyForm);
    setFormErrors({});
    setFormError('');
    setModalOpen(true);
    loadChildren();
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
  };

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setFormErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const validate = () => {
    const errors = {};
    if (!form.student_id) errors.student_id = 'Select a child.';
    if (!form.type) errors.type = 'Select a permission type.';
    if (!form.reason.trim()) errors.reason = 'Give a short reason for the request.';
    if (!form.start_date) errors.start_date = 'Choose a start date.';
    if (!form.end_date) errors.end_date = 'Choose an end date.';
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      errors.end_date = 'The end date cannot be before the start date.';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;
    setSubmitting(true);
    try {
      await api.parent.createPermission({
        student_id: form.student_id,
        type: form.type,
        reason: form.reason.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
      });
      toast('Permission request submitted for review.');
      setModalOpen(false);
      setForm(emptyForm);
      load();
    } catch (err) {
      setFormError(err.message || 'Your request could not be submitted. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.parent.cancelPermission(cancelTarget.id);
      toast('Permission request cancelled.');
      setCancelTarget(null);
      load();
    } catch (err) {
      toast(err.message || 'This request could not be cancelled.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const counts = useMemo(() => {
    const tally = { all: permissions.length, pending: 0, approved: 0, rejected: 0, cancelled: 0 };
    permissions.forEach((request) => {
      if (tally[request.status] !== undefined) tally[request.status] += 1;
    });
    return tally;
  }, [permissions]);

  const visible = useMemo(
    () => (filter === 'all' ? permissions : permissions.filter((request) => request.status === filter)),
    [permissions, filter]
  );

  return (
    <>
      <PageHeader
        eyebrow="Parent portal"
        title="Permissions"
        subtitle="Request an absence, early leave or medical permission and follow the school's decision."
        actions={
          <>
            <Button onClick={openModal}>
              <Plus className="h-4 w-4" /> New request
            </Button>
            <Button variant="secondary" onClick={load} disabled={loading}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Requests could not be loaded">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      ) : loading ? (
        <Loading label="Loading your permission requests…" />
      ) : (
        <>
          <Tabs
            tabs={STATUS_FILTERS.map((tab) => ({ ...tab, count: counts[tab.key] ?? 0 }))}
            active={filter}
            onChange={setFilter}
          />

          <Card bodyClassName="p-0">
            {visible.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title={permissions.length === 0 ? 'No permission requests yet' : 'Nothing in this filter'}
                description={
                  permissions.length === 0
                    ? 'Submit a request for an absence, early leave or medical appointment and it will be listed here.'
                    : 'Try another status filter to see your other requests.'
                }
                action={
                  permissions.length === 0 ? (
                    <Button onClick={openModal}>
                      <Plus className="h-4 w-4" /> Request permission
                    </Button>
                  ) : (
                    <Button variant="secondary" onClick={() => setFilter('all')}>
                      Show all requests
                    </Button>
                  )
                }
              />
            ) : (
              <div className="table-wrap rounded-none border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Child</th>
                      <th>Type &amp; reason</th>
                      <th>Dates</th>
                      <th>Status</th>
                      <th>Decision</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((request) => (
                      <tr key={request.id}>
                        <td>
                          <p className="font-semibold text-navy-900">
                            {request.first_name} {request.last_name}
                          </p>
                          {request.student_code && <p className="text-[12px] text-slate-500">{request.student_code}</p>}
                        </td>
                        <td className="max-w-[280px]">
                          <Badge tone="blue">{titleCase(request.type)}</Badge>
                          {request.reason && <p className="mt-1 line-clamp-2 text-[12px] text-slate-600">{request.reason}</p>}
                        </td>
                        <td className="whitespace-nowrap text-slate-600">
                          {formatDate(request.start_date)} → {formatDate(request.end_date)}
                        </td>
                        <td>
                          <StatusBadge value={request.status} />
                        </td>
                        <td className="max-w-[220px] text-[12px] text-slate-600">
                          {request.decision_note && <p className="line-clamp-2">{request.decision_note}</p>}
                          {request.decided_by_name && <p className="mt-0.5 text-slate-500">By {request.decided_by_name}</p>}
                          {!request.decision_note && !request.decided_by_name && (
                            <span className="text-slate-400">{request.status === 'pending' ? 'Awaiting review' : '—'}</span>
                          )}
                          <p className="mt-0.5 text-[11px] text-slate-400">Sent {formatDateTime(request.created_at)}</p>
                        </td>
                        <td className="text-right">
                          {request.status === 'pending' ? (
                            <Button variant="secondary" size="sm" onClick={() => setCancelTarget(request)}>
                              <XCircle className="h-4 w-4" /> Cancel
                            </Button>
                          ) : (
                            <span className="text-[12px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <p className="mt-3 text-[12px] text-slate-500">
            Only pending requests can be cancelled. Decisions are made by your school; you will be notified in{' '}
            <Link to="/messages" className="font-semibold text-brand-700 hover:underline">
              messages
            </Link>
            .
          </p>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title="Request a permission"
        description="The school reviews every request. You can cancel it while it is still pending."
        footer={
          <>
            <Button variant="secondary" onClick={closeModal} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={submit} loading={submitting} disabled={childrenLoading || children.length === 0}>
              Submit request
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          {childrenError && (
            <Alert tone="error" title="Children could not be loaded">
              <p>{childrenError}</p>
              <Button variant="secondary" size="sm" className="mt-2" onClick={loadChildren}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            </Alert>
          )}
          {!childrenError && !childrenLoading && children.length === 0 && (
            <Alert tone="warning" title="No children linked">
              Your account has no verified child records, so a request cannot be submitted. Contact your school office.
            </Alert>
          )}

          <Field label="Child" htmlFor="permission-child" required error={formErrors.student_id}>
            <Select
              id="permission-child"
              value={form.student_id}
              onChange={(event) => updateField('student_id', event.target.value)}
              disabled={childrenLoading || children.length === 0}
            >
              {children.length === 0 && <option value="">{childrenLoading ? 'Loading children…' : 'No children linked'}</option>}
              {children.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.first_name} {child.last_name}
                  {child.classroom_name ? ` · ${child.classroom_name}` : ''}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Permission type" htmlFor="permission-type" required error={formErrors.type}>
            <Select
              id="permission-type"
              value={form.type}
              onChange={(event) => updateField('type', event.target.value)}
            >
              <option value="">Select a type</option>
              {(types.length ? types : ['absence', 'early_leave', 'medical', 'family', 'other']).map((type) => (
                <option key={type} value={type}>
                  {titleCase(type)}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Reason"
            htmlFor="permission-reason"
            required
            error={formErrors.reason}
            hint="Include anything the school should know, for example a clinic appointment."
          >
            <Textarea
              id="permission-reason"
              value={form.reason}
              onChange={(event) => updateField('reason', event.target.value)}
              maxLength={2000}
              placeholder="Explain why your child needs this permission"
              rows={4}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start date" htmlFor="permission-start" required error={formErrors.start_date}>
              <Input
                id="permission-start"
                type="date"
                value={form.start_date}
                onChange={(event) => updateField('start_date', event.target.value)}
              />
            </Field>
            <Field label="End date" htmlFor="permission-end" required error={formErrors.end_date}>
              <Input
                id="permission-end"
                type="date"
                value={form.end_date}
                min={form.start_date || undefined}
                onChange={(event) => updateField('end_date', event.target.value)}
              />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => (cancelling ? null : setCancelTarget(null))}
        title="Cancel this request?"
        description="The school will no longer review this permission request."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)} disabled={cancelling}>
              Keep request
            </Button>
            <Button variant="danger" onClick={confirmCancel} loading={cancelling}>
              Cancel request
            </Button>
          </>
        }
      >
        {cancelTarget && (
          <div className="space-y-1 text-sm text-slate-600">
            <p className="font-semibold text-navy-900">
              {titleCase(cancelTarget.type)} · {cancelTarget.first_name} {cancelTarget.last_name}
            </p>
            <p>
              {formatDate(cancelTarget.start_date)} → {formatDate(cancelTarget.end_date)}
            </p>
            {cancelTarget.reason && <p className="line-clamp-3 text-[13px]">{cancelTarget.reason}</p>}
          </div>
        )}
      </Modal>
    </>
  );
}
