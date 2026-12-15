import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime, initials, titleCase } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  StatusBadge,
  useToast,
} from '../../components/ui';

const EMPTY_FORM = { current_password: '', new_password: '', confirm_password: '' };

function passwordProblem(value) {
  if (!value) return 'Enter your new password.';
  if (value.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Include both letters and numbers.';
  return null;
}

function ProfileRow({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-3 border-b border-slate-100 py-3 last:border-b-0">
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <div className="mt-0.5 text-[14px] font-semibold text-navy-900">{children}</div>
      </div>
    </div>
  );
}

export default function Account() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkSent, setLinkSent] = useState('');

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.current_password) nextErrors.current_password = 'Enter your current password.';
    const problem = passwordProblem(form.new_password);
    if (problem) nextErrors.new_password = problem;
    if (!form.confirm_password) nextErrors.confirm_password = 'Repeat your new password.';
    else if (form.confirm_password !== form.new_password) nextErrors.confirm_password = 'Passwords do not match.';
    else if (form.current_password && form.new_password === form.current_password) {
      nextErrors.new_password = 'Choose a password different from your current one.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    try {
      await api.auth.changePassword({
        current_password: form.current_password,
        new_password: form.new_password,
        confirm_password: form.confirm_password,
      });
      setForm(EMPTY_FORM);
      setErrors({});
      toast('Your password has been changed.');
    } catch (err) {
      const message = err.message || 'Your password could not be changed.';
      if (err.status === 401) setErrors({ current_password: message });
      else if (err.code === 'WEAK_PASSWORD') setErrors({ new_password: message });
      else toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const requestDetailLink = async () => {
    setLinkBusy(true);
    try {
      const result = await api.auth.requestProfileLink({ email: user?.email || '' });
      setLinkSent(result.message || 'A secure link is on its way to your email address.');
    } catch (err) {
      toast(err.message || 'The link could not be sent.', 'error');
    } finally {
      setLinkBusy(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  const displayName = user?.full_name || 'CIRCA user';

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="My account"
        subtitle="Your profile, password and session security."
        actions={
          <Button variant="secondary" onClick={handleSignOut} loading={signingOut}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        }
      />

      {user?.must_change_password && (
        <Alert tone="warning" title="Password change required" className="mb-5">
          Your account was created with a temporary password. Choose a new password below to secure your account.
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card title="Profile" subtitle="Your CIRCA identity and access level.">
          <div className="mb-4 flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-100 text-lg font-bold text-brand-800">
              {initials(displayName)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[16px] font-bold text-navy-900">{displayName}</p>
              <p className="truncate text-[13px] text-slate-500">{user?.role_label || titleCase(user?.role)}</p>
            </div>
          </div>

          <div>
            <ProfileRow icon={Mail} label="Email">
              <span className="break-all">{user?.email || '—'}</span>
            </ProfileRow>
            <ProfileRow icon={ShieldCheck} label="Role">
              {user?.role_label || titleCase(user?.role) || '—'}
            </ProfileRow>
            <ProfileRow icon={Building2} label="School">
              {user?.school_name || (user?.portal === 'academy' ? 'CIRCA Academy (platform)' : '—')}
            </ProfileRow>
            <ProfileRow icon={UserRound} label="Account status">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={user?.status} />
                {user?.portal && <Badge tone="slate">{titleCase(user.portal)} portal</Badge>}
              </div>
            </ProfileRow>
            <ProfileRow icon={CalendarClock} label="Last sign in">
              {user?.last_login_at ? formatDateTime(user.last_login_at) : 'This may be your first sign in.'}
            </ProfileRow>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-[13px] font-semibold text-navy-900">Finished on this device?</p>
              <p className="text-[12px] text-slate-500">Signing out ends this session only.</p>
            </div>
            <Button variant="secondary" size="sm" onClick={handleSignOut} loading={signingOut}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </Card>

        <Card title="Change password" subtitle="Use a strong password you do not use anywhere else.">
          <Alert tone="info" title="Other devices will be signed out" className="mb-4">
            <p className="text-[13px] leading-relaxed">
              When you change your password, CIRCA immediately invalidates your sessions on every other device and
              browser. You will stay signed in here, and anyone using your old password will be locked out.
            </p>
          </Alert>

          <form onSubmit={submit} className="space-y-4">
            <Field label="Current password" htmlFor="current_password" required error={errors.current_password}>
              <Input
                id="current_password"
                type="password"
                autoComplete="current-password"
                value={form.current_password}
                onChange={(event) => update('current_password', event.target.value)}
                placeholder="Your current password"
              />
            </Field>

            <Field
              label="New password"
              htmlFor="new_password"
              required
              error={errors.new_password}
              hint="At least 10 characters, including letters and numbers."
            >
              <Input
                id="new_password"
                type="password"
                autoComplete="new-password"
                value={form.new_password}
                onChange={(event) => update('new_password', event.target.value)}
                placeholder="Choose a new password"
              />
            </Field>

            <Field label="Confirm new password" htmlFor="confirm_password" required error={errors.confirm_password}>
              <Input
                id="confirm_password"
                type="password"
                autoComplete="new-password"
                value={form.confirm_password}
                onChange={(event) => update('confirm_password', event.target.value)}
                placeholder="Repeat the new password"
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-[12px] text-slate-500">You will receive no email confirmation for this change.</p>
              <Button type="submit" loading={saving}>
                <KeyRound className="h-4 w-4" /> Update password
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card
        className="mt-5"
        title="Change your details"
        subtitle="Your name, phone number and sign-in email address."
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="max-w-xl text-[13px] leading-relaxed text-slate-600">
            For your protection, changes to your personal details are confirmed from your own inbox. CIRCA emails a
            single-use link to <span className="font-semibold text-navy-900">{user?.email || 'your address'}</span>.
            Open it within 60 minutes to correct your name, phone number or email address.
          </p>
          <Button variant="secondary" onClick={requestDetailLink} loading={linkBusy} disabled={Boolean(linkSent)}>
            <Mail className="h-4 w-4" /> {linkSent ? 'Link sent' : 'Email me a link'}
          </Button>
        </div>
        {linkSent && (
          <Alert tone="success" className="mt-4">
            {linkSent}
          </Alert>
        )}
      </Card>
    </div>
  );
}
