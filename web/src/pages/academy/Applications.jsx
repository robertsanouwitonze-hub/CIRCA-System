import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, FileText, Info, Search, ThumbsDown, ThumbsUp } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
  Tabs,
  Textarea,
  useToast,
} from '../../components/ui';

const LIMIT = 20;

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'info_requested', label: 'Info requested' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

function DetailRow({ label, value }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2.5 last:border-0">
      <span className="text-[13px] font-semibold text-slate-500">{label}</span>
      <span className="text-right text-sm text-navy-900">{value ?? '—'}</span>
    </div>
  );
}

export default function Applications() {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [approvalResult, setApprovalResult] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.applications({ status, search, page });
      setData(result);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const applications = useMemo(
    () => (Array.isArray(data?.applications) ? data.applications : []),
    [data]
  );
  const total = data?.total ?? 0;
  const counts = useMemo(() => {
    const map = {};
    if (Array.isArray(data?.counts)) {
      for (const row of data.counts) map[row.status] = row.c;
    }
    return map;
  }, [data]);

  const tabsWithCounts = STATUS_TABS.map((tab) => ({ ...tab, count: tab.key ? counts[tab.key] : undefined }));

  const closeDetail = () => setSelected(null);

  const copyLink = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      toast('Activation link copied to clipboard.');
    } catch {
      toast('Copy failed. Select the link text and copy it manually.', 'error');
    }
  };

  const approve = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const result = await api.academy.approveApplication(selected.id);
      setApprovalResult(result || {});
      setConfirmApprove(false);
      closeDetail();
      setReason('');
      await load();
    } catch (err) {
      toast(err.message || 'The application could not be approved.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (kind) => {
    if (!selected) return;
    if (!reason.trim()) {
      toast(kind === 'reject' ? 'A rejection reason is required.' : 'Describe the information you need.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (kind === 'reject') await api.academy.rejectApplication(selected.id, { reason: reason.trim() });
      else await api.academy.requestInfo(selected.id, { reason: reason.trim() });
      toast(
        kind === 'reject'
          ? 'Application rejected and the applicant has been notified.'
          : 'Information requested from the applicant.'
      );
      setRejectOpen(false);
      setInfoOpen(false);
      setReason('');
      closeDetail();
      await load();
    } catch (err) {
      toast(err.message || 'The action could not be completed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openDetail = (application) => setSelected(application);
  const openDecision = (kind) => {
    setReason('');
    if (kind === 'reject') setRejectOpen(true);
    else setInfoOpen(true);
  };

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="School applications"
        subtitle="Review new school applications, approve them to create the school workspace, or ask for more information."
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          tabs={tabsWithCounts}
          active={status}
          onChange={(key) => {
            setStatus(key);
            setPage(1);
          }}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search school, contact or district…"
            className="pl-9"
            aria-label="Search applications"
          />
        </div>
      </div>

      {error && (
        <Alert tone="error" title="Could not load applications." className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {loading && !data ? (
        <Loading label="Loading applications…" />
      ) : (
        <Card padded={false}>
          {loading && (
            <p className="border-b border-slate-100 bg-brand-50/60 px-5 py-2 text-[13px] font-medium text-brand-800">
              Updating…
            </p>
          )}
          {applications.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No applications found"
              description={
                search
                  ? 'No applications match your search. Try different keywords.'
                  : 'There are no applications with this status right now.'
              }
            />
          ) : (
            <div className="table-wrap border-0 shadow-none">
              <table className="table min-w-[860px]">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>District</th>
                    <th>Contact</th>
                    <th>Status</th>
                    <th>Submitted</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {applications.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <button type="button" onClick={() => openDetail(application)} className="link text-left">
                          {application.school_name || 'Unnamed application'}
                        </button>
                        <span className="block text-[12px] text-slate-500">
                          {titleCase(application.school_type) || '—'}
                        </span>
                      </td>
                      <td className="text-slate-600">{application.district || '—'}</td>
                      <td>
                        <span className="block font-medium text-navy-900">{application.contact_name || '—'}</span>
                        <span className="block text-[12px] text-slate-500">{application.contact_email || ''}</span>
                      </td>
                      <td>
                        <StatusBadge value={application.status} />
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{formatDate(application.created_at)}</td>
                      <td>
                        <Button variant="ghost" size="sm" onClick={() => openDetail(application)}>
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-slate-100 px-5 py-3">
            <Pagination page={page} limit={data?.limit || LIMIT} total={total} onChange={setPage} />
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={closeDetail}
        title={selected?.school_name || 'Application'}
        description="Full details submitted with this school application"
        size="lg"
        footer={
          selected && ['pending', 'info_requested'].includes(selected.status) ? (
            <>
              <Button variant="secondary" onClick={() => openDecision('request_info')}>
                <Info className="h-4 w-4" /> Request info
              </Button>
              <Button variant="danger" onClick={() => openDecision('reject')}>
                <ThumbsDown className="h-4 w-4" /> Reject
              </Button>
              <Button variant="primary" onClick={() => setConfirmApprove(true)}>
                <ThumbsUp className="h-4 w-4" /> Approve
              </Button>
            </>
          ) : null
        }
      >
        {selected && (
          <div>
            <DetailRow label="School name" value={selected.school_name} />
            <DetailRow label="School type" value={titleCase(selected.school_type)} />
            <DetailRow label="District" value={selected.district} />
            <DetailRow label="Sector" value={titleCase(selected.sector)} />
            <DetailRow label="Address" value={selected.address} />
            <DetailRow label="Contact name" value={selected.contact_name} />
            <DetailRow label="Position" value={selected.contact_position} />
            <DetailRow
              label="Contact email"
              value={
                selected.contact_email ? (
                  <a className="link" href={`mailto:${selected.contact_email}`}>
                    {selected.contact_email}
                  </a>
                ) : null
              }
            />
            <DetailRow label="Contact phone" value={selected.contact_phone} />
            <DetailRow label="Status" value={<StatusBadge value={selected.status} />} />
            <DetailRow label="Submitted" value={formatDateTime(selected.created_at)} />
            {selected.additional_info && <DetailRow label="Additional info" value={selected.additional_info} />}
            {selected.decision_reason && <DetailRow label="Decision note" value={selected.decision_reason} />}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmApprove}
        onClose={() => setConfirmApprove(false)}
        onConfirm={approve}
        busy={busy}
        title="Approve application"
        description={`This creates the school workspace for ${selected?.school_name || 'this school'} and an owner account for ${selected?.contact_email || 'the contact'}.`}
        confirmLabel="Approve application"
        tone="primary"
      />

      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Reject application"
        description="The applicant will be notified by email. A reason is required."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => decide('reject')} loading={busy}>
              Reject application
            </Button>
          </>
        }
      >
        <Field label="Rejection reason" required error={reason && !reason.trim() ? 'A reason is required.' : undefined}>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this application is being rejected…"
          />
        </Field>
      </Modal>

      <Modal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title="Request information"
        description="The applicant will be asked to provide the missing information. A description is required."
        footer={
          <>
            <Button variant="secondary" onClick={() => setInfoOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => decide('info')} loading={busy}>
              Send request
            </Button>
          </>
        }
      >
        <Field label="What do you need?" required error={reason && !reason.trim() ? 'Describe the information you need.' : undefined}>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Describe the missing information, documents or clarifications…"
          />
        </Field>
      </Modal>

      <Modal
        open={Boolean(approvalResult)}
        onClose={() => setApprovalResult(null)}
        title="Application approved"
        description="The school workspace and owner account have been created."
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setApprovalResult(null)}>
            Done
          </Button>
        }
      >
        {approvalResult && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">{approvalResult.message || 'School approved.'}</p>
            {approvalResult.email_delivery && approvalResult.email_delivery !== 'delivered' && (
              <Alert tone="warning" title="Email delivery is unavailable.">
                The activation email could not be sent (status: {String(approvalResult.email_delivery)}). Share the
                activation link below with the school owner through a secure channel — it expires in 7 days.
              </Alert>
            )}
            {approvalResult.activation_link && (
              <Field label="Owner activation link" hint="This link is shown only once and expires in 7 days.">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input readOnly value={approvalResult.activation_link} onFocus={(event) => event.target.select()} />
                  <Button variant="secondary" onClick={() => copyLink(approvalResult.activation_link)} className="shrink-0">
                    <Copy className="h-4 w-4" /> Copy
                  </Button>
                </div>
              </Field>
            )}
            {approvalResult.owner_email && (
              <p className="text-[13px] text-slate-500">Owner account: {approvalResult.owner_email}</p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
