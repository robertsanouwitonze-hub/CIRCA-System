import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Settings as SettingsIcon } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Loading,
  PageHeader,
  StatusBadge,
  useToast,
} from '../../components/ui';

function formatUptime(seconds) {
  const total = Number(seconds) || 0;
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function ToggleRow({ label, hint, checked, onChange, disabled }) {
  return (
    <label
      className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 ${
        disabled ? 'border-slate-200 bg-slate-50 opacity-70' : 'cursor-pointer border-slate-200 hover:bg-slate-50'
      }`}
    >
      <span>
        <span className="block text-sm font-semibold text-navy-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="h-5 w-5 accent-brand-600"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

export default function Settings() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.settings();
      setData(result);
      setForm(result?.settings || {});
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await api.academy.health();
        if (active) setHealth(result);
      } catch (err) {
        if (active) setHealthError(err);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const original = data?.settings || {};
  const emailConfigured = Boolean(data?.email_service_configured);

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const changedKeys = useMemo(
    () => Object.keys(form).filter((key) => String(form[key] ?? '') !== String(original[key] ?? '')),
    [form, original]
  );

  const save = async () => {
    if (changedKeys.length === 0) {
      toast('No changes to save.', 'info');
      return;
    }
    setSaving(true);
    try {
      const payload = {};
      for (const key of changedKeys) {
        if (['public_registration_enabled', 'academy_2fa_required', 'email_notifications_enabled'].includes(key)) {
          payload[key] = form[key] === true || form[key] === '1' || form[key] === 1 ? true : false;
        } else if (
          ['invitation_expiry_days', 'invitation_default_uses', 'session_hours', 'password_min_length'].includes(key)
        ) {
          payload[key] = Number(form[key]);
        } else {
          payload[key] = form[key];
        }
      }
      const result = await api.academy.updateSettings(payload);
      if (result?.settings) setForm(result.settings);
      setData((current) => (current ? { ...current, settings: result?.settings || current.settings } : current));
      toast('Platform settings saved.');
    } catch (err) {
      toast(err.message || 'Settings could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <Loading label="Loading platform settings…" />;

  if (error && !data) {
    return (
      <>
        <PageHeader eyebrow="Academy" title="Platform settings" />
        <Alert tone="error" title="Could not load platform settings.">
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

  const asBool = (value) => value === true || value === '1' || value === 1;
  const checks = health?.checks || {};
  const events = Array.isArray(health?.events) ? health.events : [];
  const delivery = Array.isArray(health?.notification_delivery) ? health.notification_delivery : [];

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Platform settings"
        subtitle="Control how schools register, how invitations behave and how the platform notifies its users."
        actions={
          <Button onClick={save} loading={saving} disabled={changedKeys.length === 0}>
            <Save className="h-4 w-4" />
            {changedKeys.length > 0 ? `Save changes (${changedKeys.length})` : 'Save changes'}
          </Button>
        }
      />

      {error && (
        <Alert tone="error" className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {!emailConfigured && (
        <Alert tone="warning" title="Email delivery is unavailable." className="mb-5">
          No mail server is configured, so verification, activation and invitation emails cannot be sent.{' '}
          <Link to="/academy/email" className="font-semibold underline">
            Configure email delivery
          </Link>
          .
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card title="Platform information" subtitle="Shown to schools and parents across CIRCA">
            <div className="space-y-4">
              <Field label="Platform name" htmlFor="platform_name">
                <Input
                  id="platform_name"
                  type="text"
                  value={form.platform_name ?? ''}
                  onChange={(event) => setField('platform_name', event.target.value)}
                />
              </Field>
              <Field label="Platform tagline" htmlFor="platform_tagline">
                <Input
                  id="platform_tagline"
                  type="text"
                  value={form.platform_tagline ?? ''}
                  onChange={(event) => setField('platform_tagline', event.target.value)}
                />
              </Field>
              <Field label="Support email" htmlFor="support_email" hint="Address where schools and parents can reach you.">
                <Input
                  id="support_email"
                  type="email"
                  value={form.support_email ?? ''}
                  onChange={(event) => setField('support_email', event.target.value)}
                />
              </Field>
            </div>
          </Card>

          <Card title="Registration & invitations" subtitle="How schools join the platform">
            <div className="space-y-3">
              <ToggleRow
                label="Public school registration"
                hint="Allow schools to submit applications through the public registration form."
                checked={asBool(form.public_registration_enabled)}
                onChange={(value) => setField('public_registration_enabled', value ? '1' : '0')}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Invitation expiry (days)" htmlFor="invitation_expiry_days" hint="Default validity of new invitation links (1–90).">
                  <Input
                    id="invitation_expiry_days"
                    type="number"
                    min="1"
                    max="90"
                    value={form.invitation_expiry_days ?? ''}
                    onChange={(event) => setField('invitation_expiry_days', event.target.value)}
                  />
                </Field>
                <Field label="Default maximum uses" htmlFor="invitation_default_uses" hint="How many schools may use a new link (1–50).">
                  <Input
                    id="invitation_default_uses"
                    type="number"
                    min="1"
                    max="50"
                    value={form.invitation_default_uses ?? ''}
                    onChange={(event) => setField('invitation_default_uses', event.target.value)}
                  />
                </Field>
              </div>
            </div>
          </Card>

          <Card title="Security" subtitle="Sessions and account protection">
            <div className="space-y-3">
              <ToggleRow
                label="Require two-factor authentication for academy staff"
                hint="Force platform staff to verify a code at every sign-in."
                checked={asBool(form.academy_2fa_required)}
                onChange={(value) => setField('academy_2fa_required', value ? '1' : '0')}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Session duration (hours)" htmlFor="session_hours" hint="How long a sign-in stays valid (1–72).">
                  <Input
                    id="session_hours"
                    type="number"
                    min="1"
                    max="72"
                    value={form.session_hours ?? ''}
                    onChange={(event) => setField('session_hours', event.target.value)}
                  />
                </Field>
                <Field label="Minimum password length" htmlFor="password_min_length" hint="Applies to new accounts and password changes (8–32).">
                  <Input
                    id="password_min_length"
                    type="number"
                    min="8"
                    max="32"
                    value={form.password_min_length ?? ''}
                    onChange={(event) => setField('password_min_length', event.target.value)}
                  />
                </Field>
              </div>
            </div>
          </Card>

          <Card title="Notifications" subtitle="Outbound email notifications">
            <div className="space-y-3">
              <ToggleRow
                label="Email notifications"
                hint="Send platform notifications by email in addition to in-app alerts."
                checked={asBool(form.email_notifications_enabled)}
                disabled={!emailConfigured}
                onChange={(value) => setField('email_notifications_enabled', value ? '1' : '0')}
              />
              {!emailConfigured && (
                <p className="text-xs text-slate-500">
                  The email service is not configured, so email notifications cannot currently be delivered.
                </p>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Owner" subtitle="The academy owner account">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <span className="text-[13px] font-semibold text-slate-500">Owner email</span>
              <span className="text-sm font-semibold text-navy-900">{data?.academy_owner_email || '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-3">
              <span className="text-[13px] font-semibold text-slate-500">Email service</span>
              <StatusBadge value={emailConfigured ? 'operational' : 'not_configured'} />
            </div>
          </Card>

          <Card title="Platform health" subtitle="Live service checks and recent incidents">
            {healthError ? (
              <Alert tone="info">
                {healthError.status === 403
                  ? 'You do not have permission to view platform health details.'
                  : healthError.message}
              </Alert>
            ) : !health ? (
              <p className="text-sm text-slate-500">Loading health checks…</p>
            ) : (
              <div className="space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-slate-500">Database</span>
                    <StatusBadge value={checks.database} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-slate-500">Email service</span>
                    <StatusBadge value={checks.email_service} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-slate-500">API uptime</span>
                    <span className="text-sm font-semibold text-navy-900">{formatUptime(checks.api_uptime_seconds)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-slate-500">Node version</span>
                    <span className="font-mono text-sm text-navy-900">{checks.node_version || '—'}</span>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Notification delivery
                  </p>
                  {delivery.length === 0 ? (
                    <p className="text-sm text-slate-500">No notifications sent yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {delivery.map((row) => (
                        <li key={row.delivery_status || 'unknown'} className="flex items-center justify-between gap-3">
                          <StatusBadge value={row.delivery_status || 'unknown'} />
                          <span className="text-sm font-semibold text-navy-900">{row.c}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Recent incidents
                  </p>
                  {events.length === 0 ? (
                    <p className="text-sm text-slate-500">No incidents recorded.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {events.slice(0, 8).map((event) => (
                        <li key={event.id} className="text-[13px]">
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge value={event.status} />
                            <span className="text-[12px] text-slate-500">{formatDateTime(event.created_at)}</span>
                          </div>
                          <p className="mt-1 text-slate-600">
                            {titleCase(event.service)}
                            {event.message ? ` — ${event.message}` : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-start gap-3">
              <SettingsIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <p className="text-[13px] text-slate-500">
                Only fields you have changed are sent to the server. Every settings change is written to the audit log
                with your account.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
