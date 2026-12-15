import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, MailPlus, UserCog, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime, titleCase } from '../../lib/format';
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
  Select,
  StatCard,
  StatusBadge,
  useToast,
} from '../../components/ui';

const STAFF_STATUSES = ['active', 'deactivated'];

function invitationStatus(inv) {
  if (!inv) return 'invited';
  if (inv.revoked_at) return 'revoked';
  if (inv.accepted_at) return 'used';
  if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) return 'expired';
  return 'invited';
}

export default function Staff() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ full_name: '', email: '', role: '' });
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteResult, setInviteResult] = useState(null);

  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ role: '', status: '' });
  const [editBusy, setEditBusy] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const [revoking, setRevoking] = useState(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const result = await api.school.staff();
      setData(result);
    } catch (err) {
      setError(err.message || 'Failed to load staff.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const staff = data?.staff || [];
  const invitations = data?.invitations || [];
  const roles = data?.roles || [];

  const pendingInvitations = useMemo(() => invitations.filter((i) => invitationStatus(i) === 'invited'), [invitations]);

  const openInvite = () => {
    setInviteForm({ full_name: '', email: '', role: '' });
    setInviteResult(null);
    setInviteOpen(true);
  };

  const submitInvite = async (event) => {
    event.preventDefault();
    if (!inviteForm.full_name.trim() || !inviteForm.email.trim() || !inviteForm.role) {
      toast('Full name, email and role are required.', 'error');
      return;
    }
    try {
      setInviteBusy(true);
      const result = await api.school.inviteStaff({
        full_name: inviteForm.full_name.trim(),
        email: inviteForm.email.trim(),
        role: inviteForm.role,
      });
      setInviteResult(result || {});
      toast('Invitation created.');
      await load();
    } catch (err) {
      toast(err.message || 'Could not create the invitation.', 'error');
    } finally {
      setInviteBusy(false);
    }
  };

  const deliveryStatus = (delivery) => {
    if (!delivery) return '';
    if (typeof delivery === 'string') return delivery;
    return delivery.status || '';
  };

  const copyLink = async (link) => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast('Activation link copied to clipboard.');
    } catch {
      toast('Could not copy the link. Select and copy it manually.', 'error');
    }
  };

  const openEdit = (member) => {
    setEditing(member);
    setEditForm({ role: member?.role || '', status: member?.status || 'active' });
  };

  const persistEdit = async () => {
    if (!editing) return;
    try {
      setEditBusy(true);
      await api.school.updateStaff(editing.id, { role: editForm.role, status: editForm.status });
      toast('Staff member updated.');
      setEditing(null);
      await load();
    } catch (err) {
      toast(err.message || 'Could not update the staff member.', 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const submitEdit = async (event) => {
    event.preventDefault();
    if (!editForm.role) {
      toast('A role is required.', 'error');
      return;
    }
    if (editForm.status === 'deactivated' && editing?.status !== 'deactivated') {
      setConfirmDeactivate(true);
      return;
    }
    await persistEdit();
  };

  const confirmRevoke = async () => {
    if (!revoking) return;
    try {
      setRevokeBusy(true);
      await api.school.revokeStaffInvitation(revoking.id);
      toast('Invitation revoked.');
      setRevoking(null);
      await load();
    } catch (err) {
      toast(err.message || 'Could not revoke the invitation.', 'error');
    } finally {
      setRevokeBusy(false);
    }
  };

  if (loading) return <Loading label="Loading staff…" />;

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="Staff"
        subtitle="Invite and manage teachers, administrators and support staff for your school."
        actions={
          <Button onClick={openInvite} size="sm">
            <MailPlus className="h-4 w-4" /> Invite staff
          </Button>
        }
      />

      {error && (
        <Alert tone="error" title="Could not load staff" className="mb-6" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Staff members" value={staff.length} icon={UserCog} tone="brand" />
        <StatCard label="Active" value={staff.filter((m) => m.status === 'active').length} icon={Users} tone="green" />
        <StatCard label="Pending invitations" value={pendingInvitations.length} icon={MailPlus} tone="amber" />
      </div>

      <Card
        title="Staff members"
        subtitle="People with access to your school workspace"
        className="mb-6"
        padded={false}
      >
        {staff.length === 0 ? (
          <EmptyState
            icon={UserCog}
            title="No staff yet"
            description="Invite staff members so they can help you run the school."
            action={
              <Button size="sm" onClick={openInvite}>
                <MailPlus className="h-4 w-4" /> Invite staff
              </Button>
            }
          />
        ) : (
          <div className="table-wrap border-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last login</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.id}>
                    <td className="font-semibold">{member.full_name || '—'}</td>
                    <td className="text-slate-600">{member.email}</td>
                    <td>
                      <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 ring-1 ring-inset ring-brand-200">
                        {roles.find((r) => r.value === member.role)?.label || titleCase(member.role)}
                      </span>
                    </td>
                    <td>
                      <StatusBadge value={member.status} />
                    </td>
                    <td className="text-slate-500">{member.last_login_at ? formatDateTime(member.last_login_at) : 'Never'}</td>
                    <td className="text-right">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(member)}>
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Staff invitations" subtitle="Outstanding and recent invitations" padded={false}>
        {invitations.length === 0 ? (
          <EmptyState
            icon={MailPlus}
            title="No invitations"
            description="Invitations you send to new staff members will be listed here."
          />
        ) : (
          <div className="table-wrap border-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Expires</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invitations.map((inv) => {
                  const status = invitationStatus(inv);
                  return (
                    <tr key={inv.id}>
                      <td className="font-semibold">{inv.full_name || '—'}</td>
                      <td className="text-slate-600">{inv.email}</td>
                      <td className="text-slate-600">
                        {roles.find((r) => r.value === inv.role)?.label || titleCase(inv.role)}
                      </td>
                      <td>
                        <StatusBadge value={status} />
                      </td>
                      <td className="text-slate-500">{inv.expires_at ? formatDateTime(inv.expires_at) : '—'}</td>
                      <td className="text-right">
                        {status === 'invited' ? (
                          <Button variant="secondary" size="sm" onClick={() => setRevoking(inv)}>
                            Revoke
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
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
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={inviteResult ? 'Invitation created' : 'Invite a staff member'}
        description={
          inviteResult
            ? 'Share the activation link below with the invitee.'
            : 'They will receive an email with a link to activate their account.'
        }
        footer={
          inviteResult ? (
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setInviteOpen(false)} disabled={inviteBusy}>
                Cancel
              </Button>
              <Button type="submit" form="invite-staff-form" loading={inviteBusy}>
                Send invitation
              </Button>
            </>
          )
        }
      >
        {inviteResult ? (
          <div className="space-y-4">
            {deliveryStatus(inviteResult.email_delivery) && deliveryStatus(inviteResult.email_delivery) !== 'delivered' && (
              <Alert tone="warning" title="Email not delivered">
                The invitation email could not be delivered
                {inviteResult.email_delivery?.reason ? ` (${inviteResult.email_delivery.reason})` : ''}. Please share the
                activation link below with the invitee directly.
              </Alert>
            )}
            <Field label="Email delivery">
              <StatusBadge
                value={deliveryStatus(inviteResult.email_delivery) || inviteResult.email_delivery || 'unknown'}
              />
            </Field>
            <Field label="Activation link" hint="The invitee must open this link to set their password.">
              <div className="flex items-start gap-2">
                <code className="flex-1 break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] text-navy-800">
                  {inviteResult.activation_link || 'No link was returned.'}
                </code>
                {inviteResult.activation_link && (
                  <Button variant="secondary" size="sm" type="button" onClick={() => copyLink(inviteResult.activation_link)}>
                    <Copy className="h-4 w-4" /> Copy
                  </Button>
                )}
              </div>
            </Field>
          </div>
        ) : (
          <form id="invite-staff-form" onSubmit={submitInvite} className="space-y-4">
            <Field label="Full name" required htmlFor="invite-name">
              <Input
                id="invite-name"
                value={inviteForm.full_name}
                onChange={(e) => setInviteForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="e.g. Aline Uwase"
                required
              />
            </Field>
            <Field label="Email" required htmlFor="invite-email">
              <Input
                id="invite-email"
                type="email"
                value={inviteForm.email}
                onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="name@example.com"
                required
              />
            </Field>
            <Field label="Role" required htmlFor="invite-role">
              <Select
                id="invite-role"
                value={inviteForm.role}
                onChange={(e) => setInviteForm((f) => ({ ...f, role: e.target.value }))}
                required
              >
                <option value="">Select a role…</option>
                {roles.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </Select>
            </Field>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit staff member"
        description={editing ? `${editing.full_name} · ${editing.email}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={editBusy}>
              Cancel
            </Button>
            <Button type="submit" form="edit-staff-form" loading={editBusy}>
              Save changes
            </Button>
          </>
        }
      >
        {editing && (
          <form id="edit-staff-form" onSubmit={submitEdit} className="space-y-4">
            <Field label="Role" required htmlFor="edit-role">
              <Select
                id="edit-role"
                value={editForm.role}
                onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
              >
                <option value="">Select a role…</option>
                {roles.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status" required htmlFor="edit-status" hint="Deactivated staff can no longer sign in.">
              <Select
                id="edit-status"
                value={editForm.status}
                onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
              >
                {STAFF_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status)}
                  </option>
                ))}
              </Select>
            </Field>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmDeactivate}
        onClose={() => setConfirmDeactivate(false)}
        onConfirm={async () => {
          setConfirmDeactivate(false);
          await persistEdit();
        }}
        title="Deactivate staff member"
        description={editing ? `This will deactivate ${editing.full_name}. They will immediately lose access to the workspace.` : undefined}
        confirmLabel="Deactivate"
        tone="danger"
      />

      <ConfirmDialog
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        onConfirm={confirmRevoke}
        title="Revoke invitation"
        description={revoking ? `The invitation for ${revoking.email} will become invalid immediately.` : undefined}
        confirmLabel="Revoke invitation"
        tone="danger"
        busy={revokeBusy}
      />
    </div>
  );
}
