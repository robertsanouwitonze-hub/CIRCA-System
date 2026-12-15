import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Link2, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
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
  StatusBadge,
  Textarea,
  useToast,
} from '../../components/ui';

export default function Invitations() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [expiresInDays, setExpiresInDays] = useState('14');
  const [maxUses, setMaxUses] = useState('1');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.invitations();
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

  const invitations = useMemo(
    () => (Array.isArray(data?.invitations) ? data.invitations : []),
    [data]
  );

  const copyLink = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      toast('Invitation link copied to clipboard.');
    } catch {
      toast('Copy failed. Select the link text and copy it manually.', 'error');
    }
  };

  const openCreate = () => {
    setExpiresInDays('14');
    setMaxUses('1');
    setNote('');
    setCreated(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    const days = Number(expiresInDays);
    const uses = Number(maxUses);
    if (!Number.isFinite(days) || days < 1 || days > 90) {
      toast('Expiry must be between 1 and 90 days.', 'error');
      return;
    }
    if (!Number.isFinite(uses) || uses < 1 || uses > 50) {
      toast('Maximum uses must be between 1 and 50.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await api.academy.createInvitation({
        expires_in_days: days,
        max_uses: uses,
        note: note.trim() || undefined,
      });
      setCreated(result || {});
      await load();
    } catch (err) {
      toast(err.message || 'The invitation could not be created.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await api.academy.revokeInvitation(revokeTarget.id);
      toast('Invitation revoked.');
      setRevokeTarget(null);
      await load();
    } catch (err) {
      toast(err.message || 'The invitation could not be revoked.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="School invitation links"
        subtitle="Share secure invitation links with schools so they can submit their registration application."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New invitation
          </Button>
        }
      />

      {error && (
        <Alert tone="error" title="Could not load invitations." className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {loading && !data ? (
        <Loading label="Loading invitations…" />
      ) : (
        <Card padded={false}>
          {invitations.length === 0 ? (
            <EmptyState
              icon={Link2}
              title="No invitations yet"
              description="Create an invitation link to let a school register on the platform."
              action={
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" /> New invitation
                </Button>
              }
            />
          ) : (
            <div className="table-wrap border-0 shadow-none">
              <table className="table min-w-[900px]">
                <thead>
                  <tr>
                    <th>Invitation</th>
                    <th>Note</th>
                    <th>Uses</th>
                    <th>Created</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th>Used by</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((invitation) => {
                    const revocable = !invitation.revoked_at && invitation.status !== 'expired';
                    return (
                      <tr key={invitation.id}>
                        <td>
                          <span className="font-mono text-[13px] font-semibold text-navy-900">
                            {invitation.token_hint ? `${invitation.token_hint}…` : '—'}
                          </span>
                        </td>
                        <td className="max-w-[220px] truncate text-slate-600">{invitation.note || '—'}</td>
                        <td className="whitespace-nowrap text-slate-600">
                          {invitation.uses ?? 0} / {invitation.max_uses ?? 0}
                        </td>
                        <td className="whitespace-nowrap text-slate-600">{formatDate(invitation.created_at)}</td>
                        <td className="whitespace-nowrap text-slate-600">{formatDate(invitation.expires_at)}</td>
                        <td>
                          <StatusBadge value={invitation.status} />
                        </td>
                        <td>
                          {invitation.school_id ? (
                            <Link to={`/academy/schools/${invitation.school_id}`} className="link">
                              {invitation.school_name || 'View school'}
                            </Link>
                          ) : invitation.application_id ? (
                            <Link to="/academy/applications" className="link">
                              {invitation.school_name || 'View application'}
                            </Link>
                          ) : (
                            <span className="text-slate-400">Not used yet</span>
                          )}
                        </td>
                        <td>
                          {revocable && (
                            <Button variant="ghost" size="sm" onClick={() => setRevokeTarget(invitation)}>
                              Revoke
                            </Button>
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
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New invitation link"
        description="The link lets a school submit a registration application without public sign-up."
        footer={
          created ? (
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={submitCreate} loading={busy}>
                Create invitation
              </Button>
            </>
          )
        }
      >
        {created ? (
          <div className="space-y-4">
            <Alert tone="warning" title="This link is shown only once.">
              Copy it now and store it safely — for security reasons the full link cannot be retrieved later.
            </Alert>
            {created.link && (
              <Field label="Invitation link" hint={`Expires ${formatDateTime(created.invitation?.expires_at)}`}>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input readOnly value={created.link} onFocus={(event) => event.target.select()} />
                  <Button variant="secondary" onClick={() => copyLink(created.link)} className="shrink-0">
                    <Copy className="h-4 w-4" /> Copy
                  </Button>
                </div>
              </Field>
            )}
            <p className="text-[13px] text-slate-500">
              Maximum uses: {created.invitation?.max_uses ?? maxUses} · Share this link only with the intended school.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Expires in (days)" required hint="Between 1 and 90 days.">
                <Input
                  type="number"
                  min="1"
                  max="90"
                  value={expiresInDays}
                  onChange={(event) => setExpiresInDays(event.target.value)}
                />
              </Field>
              <Field label="Maximum uses" required hint="How many schools may use this link (1–50).">
                <Input
                  type="number"
                  min="1"
                  max="50"
                  value={maxUses}
                  onChange={(event) => setMaxUses(event.target.value)}
                />
              </Field>
            </div>
            <Field label="Note" hint="Optional reminder of who this invitation is for.">
              <Textarea
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="e.g. Shared with Green Hills Academy admissions office"
              />
            </Field>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={revoke}
        busy={busy}
        title="Revoke invitation"
        description={
          revokeTarget
            ? `The link ending in “${revokeTarget.token_hint || '…'}” will stop working immediately. Applications already submitted are not affected.`
            : ''
        }
        confirmLabel="Revoke invitation"
        tone="danger"
      />
    </>
  );
}
