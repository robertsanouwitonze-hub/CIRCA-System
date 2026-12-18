import { useCallback, useEffect, useState } from 'react';
import { Mail, RotateCcw, Save, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { Alert, Button, Card, Field, Input, Loading, PageHeader, StatusBadge, useToast } from '../../components/ui';

const EMPTY_FORM = { host: '', port: '587', secure: false, user: '', password: '', from: '' };

export default function EmailDelivery() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const applyConfig = (config) => {
    setForm({
      host: config?.host || '',
      port: String(config?.port ?? 587),
      secure: Boolean(config?.secure),
      user: config?.user || '',
      password: '',
      from: config?.from || '',
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.emailSettings();
      setData(result);
      applyConfig(result?.config);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      const result = await api.academy.updateEmailSettings({
        host: form.host,
        port: Number(form.port),
        secure: form.secure,
        user: form.user,
        password: form.password,
        from: form.from,
      });
      setData((current) => (current ? { ...current, config: result.config } : current));
      applyConfig(result.config);
      toast('Mail server settings saved.');
    } catch (err) {
      toast(err.message || 'The mail server settings could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setResetting(true);
    setTestResult(null);
    try {
      const result = await api.academy.updateEmailSettings({ reset: true });
      setData((current) => (current ? { ...current, config: result.config } : current));
      applyConfig(result.config);
      toast('Saved mail settings cleared. The host environment applies again.');
    } catch (err) {
      toast(err.message || 'The settings could not be reset.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api.academy.testEmailSettings({ to: testTo.trim() || undefined });
      setTestResult({ ok: true, message: `Test message accepted for ${result.to}.` });
      toast('Test email sent.');
      await load();
    } catch (err) {
      setTestResult({
        ok: false,
        message: err.message,
        detail: err.payload && err.payload.detail ? err.payload.detail : null,
      });
      await load();
    } finally {
      setTesting(false);
    }
  };

  if (loading && !data) return <Loading label="Loading email delivery settings…" />;

  if (error && !data) {
    return (
      <>
        <PageHeader eyebrow="Academy" title="Email delivery" />
        <Alert tone="error" title="Could not load email delivery settings.">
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

  const config = data?.config || {};
  const deliveries = Array.isArray(data?.deliveries) ? data.deliveries : [];
  const summary = Array.isArray(data?.summary) ? data.summary : [];
  const sourceLabel =
    config.source === 'settings'
      ? 'Saved in CIRCA'
      : config.source === 'environment'
        ? 'Host environment'
        : 'Not configured';

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Email delivery"
        subtitle="Point CIRCA at a mail server, send a test message and inspect what the platform has sent."
      />

      {config.source === 'environment' && config.host === 'mailpit' && (
        <Alert tone="warning" title="Email is being captured by the development mail catcher" className="mb-5">
          Messages are not delivered to real inboxes. Save a real mail server below to send real email when CIRCA is
          hosted.
        </Alert>
      )}

      {testResult && (
        <Alert tone={testResult.ok ? 'success' : 'error'} className="mb-5" onClose={() => setTestResult(null)}>
          {testResult.message}
          {testResult.detail && <p className="mt-1.5 text-[12px] opacity-90">{testResult.detail}</p>}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card
            title="Mail server"
            subtitle="Settings saved here override the host environment until you reset them."
            actions={
              <span className="flex items-center gap-2">
                <StatusBadge value={config.configured ? 'operational' : 'not_configured'} />
                <span className="text-[12px] text-slate-500">{sourceLabel}</span>
              </span>
            }
          >
            <form onSubmit={save} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
                <Field label="SMTP host" htmlFor="mail_host" required hint="For Gmail use smtp.gmail.com.">
                  <Input
                    id="mail_host"
                    value={form.host}
                    onChange={(event) => setField('host', event.target.value)}
                    placeholder="smtp.example.com"
                    required
                  />
                </Field>
                <Field label="Port" htmlFor="mail_port" required hint="587 for STARTTLS, 465 for TLS.">
                  <Input
                    id="mail_port"
                    type="number"
                    min="1"
                    max="65535"
                    value={form.port}
                    onChange={(event) => setField('port', event.target.value)}
                    required
                  />
                </Field>
              </div>

              <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-4 py-3">
                <span>
                  <span className="block text-sm font-semibold text-navy-900">Implicit TLS</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    Turn on only for port 465. Leave off for 587/STARTTLS.
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-brand-600"
                  checked={form.secure}
                  onChange={(event) => setField('secure', event.target.checked)}
                />
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Username" htmlFor="mail_user" hint="Usually the full email address of the mailbox.">
                  <Input
                    id="mail_user"
                    value={form.user}
                    onChange={(event) => setField('user', event.target.value)}
                    autoComplete="off"
                  />
                </Field>
                <Field
                  label="Password"
                  htmlFor="mail_password"
                  hint={config.password_set ? 'A password is saved. Leave blank to keep it.' : 'App password or provider API key.'}
                >
                  <Input
                    id="mail_password"
                    type="password"
                    value={form.password}
                    onChange={(event) => setField('password', event.target.value)}
                    autoComplete="new-password"
                    placeholder={config.password_set ? '••••••••' : ''}
                  />
                </Field>
              </div>

              <Field
                label="From address"
                htmlFor="mail_from"
                hint="What recipients see as the sender. Most providers require the same address as the mailbox above."
              >
                <Input
                  id="mail_from"
                  value={form.from}
                  onChange={(event) => setField('from', event.target.value)}
                  placeholder="CIRCA <no-reply@yourdomain.com>"
                />
              </Field>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" /> Save mail server
                </Button>
                {config.source === 'settings' && (
                  <Button type="button" variant="secondary" onClick={reset} loading={resetting}>
                    <RotateCcw className="h-4 w-4" /> Use host environment
                  </Button>
                )}
              </div>
            </form>
          </Card>

          <Card title="Send a test message" subtitle="Confirms the saved server accepts mail from CIRCA">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Field label="Send to" htmlFor="test_to" className="flex-1" hint="Leave blank to send to the academy owner.">
                <Input
                  id="test_to"
                  type="email"
                  value={testTo}
                  onChange={(event) => setTestTo(event.target.value)}
                  placeholder="you@example.com"
                />
              </Field>
              <Button type="button" onClick={sendTest} loading={testing} disabled={!config.configured}>
                <Send className="h-4 w-4" /> Send test email
              </Button>
            </div>
            {!config.configured && (
              <p className="mt-3 text-xs text-slate-500">Save a mail server first — nothing can be sent yet.</p>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Delivery summary" subtitle="Every send attempt is recorded">
            {summary.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing sent yet.</p>
            ) : (
              <ul className="space-y-2">
                {summary.map((row) => (
                  <li key={row.status} className="flex items-center justify-between gap-3">
                    <StatusBadge value={row.status} />
                    <span className="text-sm font-semibold text-navy-900">{row.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Recent sends" subtitle="Newest first">
            {deliveries.length === 0 ? (
              <p className="text-sm text-slate-500">No email has been sent from this platform yet.</p>
            ) : (
              <ul className="space-y-3">
                {deliveries.map((row) => (
                  <li key={row.id} className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge value={row.status} />
                      <span className="text-[12px] text-slate-500">{formatDateTime(row.created_at)}</span>
                    </div>
                    <p className="mt-1 truncate text-[13px] font-semibold text-navy-900">{row.subject || '(no subject)'}</p>
                    <p className="truncate text-[12px] text-slate-500">{row.to_email}</p>
                    {row.detail && row.status !== 'delivered' && (
                      <p className="mt-0.5 truncate text-[12px] text-red-600">{row.detail}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <p className="text-[13px] text-slate-500">
                The password is stored encrypted and is never shown again. Every change and test send is written to the
                audit log with your account.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
