import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Crown, ShieldOff, UserPlus, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { relativeTime, titleCase } from '../../lib/format';
import {
  Alert,
  Badge,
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
  StatusBadge,
  useToast,
} from '../../components/ui';

function PermissionCheckboxes({ available, selected, onToggle, error }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {available.map((permission) => {
          const checked = selected.includes(permission.key);
          return (
            <label
              key={permission.key}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition ${
                checked ? 'border-brand-300 bg-brand-50 text-navy-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-600"
                checked={checked}
                onChange={() => onToggle(permission.key)}
              />
              <span className="font-medium">{permission.label || titleCase(permission.key)}</span>
            </label>
          );
        })}
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </>
  );
}

export default function Staff() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invitePermissions, setInvitePermissions] = useState([]);
  const [inviteResult, setInviteResult] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editPermissions, setEditPermissions] = useState([]);
  const [editStatus, setEditStatus] = useState('active');
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.staff();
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

  const staff = useMemo(() => (Array.isArray(data?.staff) ? data.staff : []), [data]);
  const availablePermissions = useMemo(
    () => (Array.isArray(data?.available_permissions) ? data.available_permissions : []),
    [data]
  );
  const permissionLabels = useMemo(() => {
    const map = {};
    for (const permission of availablePermissions) map[permission.key] = permission.label;
    return map;
  }, [availablePermissions]);

  const copyLink = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      toast('Activation link copied to clipboard.');
    } catch {
      toast('Copy failed. Select the link text and copy it manually.', 'error');
    }
  };

  const openInvite = () => {
    setInviteEmail('');
    setInviteName('');
    setInvitePermissions([]);
    setInviteResult(null);
    setInviteOpen(true);
  };

  const togglePermission = (key, list, setList) => {
    setList(list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);
  };

  const submitInvite = async () => {
    if (!inviteEmail.trim() || !inviteName.trim()) {
      toast('Enter the staff member’s full name and email address.', 'error');
      return;
    }
    if (invitePermissions.length === 0) {
      toast('Assign at least one permission.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await api.academy.createStaff({
        email: inviteEmail.trim(),
        full_name: inviteName.trim(),
        permissions: invitePermissions,
      });
      setInviteResult(result || {});
      setInviteEmail('');
      setInviteName('');
      setInvitePermissions([]);
      await load();
    } catch (err) {
      toast(err.message || 'The staff member could not be invited.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (member) => {
    setEditTarget(member);
    setEditPermissions(Array.isArray(member.permissions) ? [...member.permissions] : []);
    setEditStatus(member.status || 'active');
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    if (editPermissions.length === 0) {
      toast('Assign at least one permission.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.academy.updateStaff(editTarget.id, { permissions: editPermissions, status: editStatus });
      toast('Staff member updated.');
      setEditTarget(null);
      await load();
    } catch (err) {
      toast(err.message || 'The staff member could not be updated.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async () => {
    if (!deactivateTarget) return;
    setBusy(true);
    try {
      await api.academy.updateStaff(deactivateTarget.id, { status: 'deactivated' });
      toast('Staff member deactivated. Their sessions were revoked.');
      setDeactivateTarget(null);
      await load();
    } catch (err) {
      toast(err.message || 'The staff member could not be deactivated.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Platform staff"
        subtitle="Manage the academy staff accounts that help administer the platform. Platform staff never receive access to student health or discipline records."
        actions={
          <Button onClick={openInvite}>
            <UserPlus className="h-4 w-4" /> Invite staff
          </Button>
        }
      />

      {error && (
        <Alert tone="error" title="Could not load platform staff." className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {loading && !data ? (
        <Loading label="Loading platform staff…" />
      ) : (
        <>
          <Card className="mb-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-700">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-navy-900">{data?.owner?.full_name || 'Academy owner'}</p>
                  <p className="text-[13px] text-slate-500">{data?.owner?.email || '—'}</p>
                </div>
              </div>
              <div className="text-right text-[13px] text-slate-500">
                <p className="font-semibold text-navy-900">Platform owner</p>
                <p>
                  Last sign-in:{' '}
                  {data?.owner?.last_login_at ? relativeTime(data.owner.last_login_at) : 'Never'}
                </p>
              </div>
            </div>
            <Alert tone="info" className="mt-4">
              The owner account has full platform access and can only be managed through the database. Staff accounts
              below can be invited, edited and deactivated.
            </Alert>
          </Card>

          <Card title="Staff accounts" subtitle="Invited and active academy staff" padded={false}>
            {staff.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No platform staff yet"
                description="Invite trusted colleagues to help administer the platform."
                action={
                  <Button onClick={openInvite}>
                    <UserPlus className="h-4 w-4" /> Invite staff
                  </Button>
                }
              />
            ) : (
              <div className="table-wrap border-0 shadow-none">
                <table className="table min-w-[820px]">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Status</th>
                      <th>Permissions</th>
                      <th>Last sign-in</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {staff.map((member) => (
                      <tr key={member.id}>
                        <td>
                          <span className="block font-semibold text-navy-900">{member.full_name || '—'}</span>
                          <span className="block text-[12px] text-slate-500">{member.email}</span>
                        </td>
                        <td>
                          <StatusBadge value={member.status} />
                        </td>
                        <td>
                          <div className="flex max-w-[320px] flex-wrap gap-1.5">
                            {(member.permissions || []).length === 0 ? (
                              <span className="text-slate-400">No permissions</span>
                            ) : (
                              member.permissions.map((permission) => (
                                <Badge key={permission} tone="blue">
                                  {permissionLabels[permission] || titleCase(permission)}
                                </Badge>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap text-slate-600">
                          {member.last_login_at ? relativeTime(member.last_login_at) : 'Never'}
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-2">
                            <Button variant="ghost" size="sm" onClick={() => openEdit(member)}>
                              Edit
                            </Button>
                            {member.status === 'active' && (
                              <Button variant="ghost" size="sm" onClick={() => setDeactivateTarget(member)}>
                                <ShieldOff className="h-3.5 w-3.5" /> Deactivate
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Alert tone="info" className="mt-5">
            Platform staff permissions only cover administration tasks (schools, applications, invitations, analytics,
            audit, settings). Student health and discipline records are never accessible to platform staff.
          </Alert>
        </>
      )}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={inviteResult ? 'Staff member invited' : 'Invite platform staff'}
        description={
          inviteResult
            ? 'Share the activation link below with the new staff member.'
            : 'The staff member will receive an activation link valid for 7 days.'
        }
        footer={
          inviteResult ? (
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setInviteOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={submitInvite} loading={busy}>
                Send invitation
              </Button>
            </>
          )
        }
      >
        {inviteResult ? (
          <div className="space-y-4">
            {inviteResult.email_delivery && inviteResult.email_delivery !== 'delivered' && (
              <Alert tone="warning" title="Email delivery is unavailable.">
                The invitation email could not be sent (status: {String(inviteResult.email_delivery)}). Share the
                activation link below with the staff member through a secure channel — it expires in 7 days.
              </Alert>
            )}
            {inviteResult.activation_link && (
              <Field label="Activation link" hint="Shown only once and expires in 7 days.">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input readOnly value={inviteResult.activation_link} onFocus={(event) => event.target.select()} />
                  <Button
                    variant="secondary"
                    onClick={() => copyLink(inviteResult.activation_link)}
                    className="shrink-0"
                  >
                    <Copy className="h-4 w-4" /> Copy
                  </Button>
                </div>
              </Field>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Full name" required>
              <Input
                type="text"
                value={inviteName}
                onChange={(event) => setInviteName(event.target.value)}
                placeholder="e.g. Aline Mukamana"
              />
            </Field>
            <Field label="Email address" required>
              <Input
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="name@example.com"
              />
            </Field>
            <Field label="Permissions" required hint="Assign at least one permission.">
              <PermissionCheckboxes
                available={availablePermissions}
                selected={invitePermissions}
                onToggle={(key) => togglePermission(key, invitePermissions, setInvitePermissions)}
                error={invitePermissions.length === 0 ? 'Select at least one permission.' : undefined}
              />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit staff member"
        description={editTarget ? `${editTarget.full_name || editTarget.email}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitEdit} loading={busy}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Status">
            <Select value={editStatus} onChange={(event) => setEditStatus(event.target.value)}>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
            </Select>
          </Field>
          <Field label="Permissions" required hint="Assign at least one permission.">
            <PermissionCheckboxes
              available={availablePermissions}
              selected={editPermissions}
              onToggle={(key) => togglePermission(key, editPermissions, setEditPermissions)}
              error={editPermissions.length === 0 ? 'Select at least one permission.' : undefined}
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={deactivate}
        busy={busy}
        title="Deactivate staff member"
        description={
          deactivateTarget
            ? `${deactivateTarget.full_name || deactivateTarget.email} will immediately lose access and all their sessions will be revoked. They can be reactivated later by setting their status back to active.`
            : ''
        }
        confirmLabel="Deactivate"
        tone="danger"
      />
    </>
  );
}
