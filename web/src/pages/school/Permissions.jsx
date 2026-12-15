import { useCallback, useEffect, useState } from 'react';
import { Check, ShieldQuestion, X } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Loading,
  Modal,
  Pagination,
  PageHeader,
  Select,
  StatCard,
  StatusBadge,
  Tabs,
  Textarea,
  useToast,
} from '../../components/ui';

const PAGE_SIZE = 20;
const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'All' },
];

export default function Permissions() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);

  const [decideFor, setDecideFor] = useState(null);
  const [decision, setDecision] = useState('approved');
  const [note, setNote] = useState('');
  const [decideBusy, setDecideBusy] = useState(false);

  const [cancelling, setCancelling] = useState(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const result = await api.permissions.list({
        status: tab === 'all' ? undefined : tab,
        page,
      });
      setData(result);
    } catch (err) {
      setError(err.message || 'Failed to load permissions.');
    } finally {
      setLoading(false);
    }
  }, [tab, page]);

  useEffect(() => {
    load();
  }, [load]);

  const permissions = data?.permissions || [];
  const total = data?.total || 0;
  const canDecide = Boolean(data?.can_decide);

  const openDecide = (permission, action) => {
    setDecideFor(permission);
    setDecision(action);
    setNote('');
  };

  const submitDecision = async (event) => {
    event.preventDefault();
    if (!decideFor) return;
    try {
      setDecideBusy(true);
      await api.permissions.decide(decideFor.id, {
        decision,
        note: note.trim() || undefined,
      });
      toast(`Permission ${decision}.`);
      setDecideFor(null);
      await load();
    } catch (err) {
      toast(err.message || 'Could not record the decision.', 'error');
    } finally {
      setDecideBusy(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    try {
      setCancelBusy(true);
      await api.permissions.cancel(cancelling.id);
      toast('Permission request cancelled.');
      setCancelling(null);
      await load();
    } catch (err) {
      toast(err.message || 'Could not cancel the request.', 'error');
    } finally {
      setCancelBusy(false);
    }
  };

  const studentName = (permission) =>
    `${permission.first_name || ''} ${permission.last_name || ''}`.trim() || 'Unknown student';

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="Permissions"
        subtitle="Review permission requests from parents — approve, reject or cancel them."
      />

      {error && (
        <Alert tone="error" title="Could not load permissions" className="mb-6" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Total requests" value={total} icon={ShieldQuestion} tone="brand" hint="Matching the current filter" />
        <StatCard
          label="Pending"
          value={permissions.filter((p) => p.status === 'pending').length}
          hint="On the current page"
          tone="amber"
        />
        <StatCard
          label="Awaiting your decision"
          value={canDecide ? permissions.filter((p) => p.status === 'pending').length : 0}
          hint={canDecide ? 'You can approve or reject these' : 'You do not have decision rights'}
          tone="navy"
        />
      </div>

      <Tabs
        tabs={TABS}
        active={tab}
        onChange={(key) => {
          setTab(key);
          setPage(1);
        }}
      />

      <Card padded={false}>
        {loading ? (
          <Loading label="Loading permissions…" />
        ) : permissions.length === 0 ? (
          <EmptyState
            icon={ShieldQuestion}
            title={tab === 'pending' ? 'No pending requests' : 'No permissions found'}
            description={
              tab === 'pending'
                ? 'You are all caught up — there are no permission requests waiting for a decision.'
                : 'Try another tab to see requests with a different status.'
            }
          />
        ) : (
          <div className="table-wrap border-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Type</th>
                  <th>Reason</th>
                  <th>Dates</th>
                  <th>Requested by</th>
                  <th>Decision</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {permissions.map((permission) => (
                  <tr key={permission.id}>
                    <td>
                      <span className="font-semibold">{studentName(permission)}</span>
                      {permission.student_code && (
                        <span className="block font-mono text-[11px] text-slate-400">{permission.student_code}</span>
                      )}
                      {permission.classroom_name && (
                        <span className="block text-[11px] text-slate-400">{permission.classroom_name}</span>
                      )}
                    </td>
                    <td className="text-slate-600">{titleCase(permission.type)}</td>
                    <td className="max-w-[220px] text-slate-600">
                      <span className="line-clamp-2">{permission.reason || '—'}</span>
                    </td>
                    <td className="whitespace-nowrap text-slate-600">
                      {formatDate(permission.start_date)}
                      {permission.end_date ? ` – ${formatDate(permission.end_date)}` : ''}
                    </td>
                    <td className="text-slate-600">{permission.requested_by_name || '—'}</td>
                    <td className="max-w-[200px]">
                      {permission.decided_by_name ? (
                        <span className="text-slate-600">
                          {permission.decided_by_name}
                          {permission.decision_note && (
                            <span className="block text-[11px] text-slate-400">“{permission.decision_note}”</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-400">Not decided</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge value={permission.status} />
                    </td>
                    <td className="text-right">
                      {permission.status === 'pending' ? (
                        <div className="flex justify-end gap-2">
                          {canDecide ? (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => openDecide(permission, 'approved')}
                              >
                                <Check className="h-3.5 w-3.5 text-emerald-600" /> Approve
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => openDecide(permission, 'rejected')}
                              >
                                <X className="h-3.5 w-3.5 text-red-600" /> Reject
                              </Button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">Awaiting decision</span>
                          )}
                          <Button variant="ghost" size="sm" onClick={() => setCancelling(permission)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && permissions.length > 0 && (
          <div className="p-4 pt-0">
            <Pagination page={page} limit={PAGE_SIZE} total={total} onChange={setPage} />
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(decideFor)}
        onClose={() => setDecideFor(null)}
        title={decision === 'approved' ? 'Approve permission' : 'Reject permission'}
        description={
          decideFor
            ? `${studentName(decideFor)} · ${titleCase(decideFor.type)} · ${formatDate(decideFor.start_date)}${
                decideFor.end_date ? ` – ${formatDate(decideFor.end_date)}` : ''
              }`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecideFor(null)} disabled={decideBusy}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="decide-form"
              variant={decision === 'approved' ? 'primary' : 'danger'}
              loading={decideBusy}
            >
              {decision === 'approved' ? 'Approve' : 'Reject'}
            </Button>
          </>
        }
      >
        <form id="decide-form" onSubmit={submitDecision} className="space-y-4">
          <Field label="Decision">
            <Select value={decision} onChange={(e) => setDecision(e.target.value)}>
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
            </Select>
          </Field>
          <Field label="Note (optional)" htmlFor="decision-note" hint="This note will be visible to the requester.">
            <Textarea
              id="decision-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional explanation for this decision…"
            />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        onConfirm={confirmCancel}
        title="Cancel permission request"
        description={
          cancelling
            ? `This will cancel the ${titleCase(cancelling.type)} request for ${studentName(cancelling)}. This cannot be undone.`
            : undefined
        }
        confirmLabel="Cancel request"
        tone="danger"
        busy={cancelBusy}
      />
    </div>
  );
}
