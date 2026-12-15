import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MessageSquare, Save, ShieldCheck, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, useToast } from '../../components/ui';
import { formatDateTime, initials } from '../../lib/format';

const PHONE_PATTERN = /^[+0-9()\-\s]{7,20}$/;

export default function ParentProfile() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
  }, [user?.full_name, user?.phone]);

  const dirty = fullName.trim() !== (user?.full_name || '') || phone.trim() !== (user?.phone || '');

  const save = async (event) => {
    event.preventDefault();
    setError('');
    const errors = {};
    if (!fullName.trim()) errors.full_name = 'Enter your full name.';
    if (phone.trim() && !PHONE_PATTERN.test(phone.trim())) {
      errors.phone = 'Enter a valid phone number, for example +254 712 345 678.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      await api.parent.updateProfile({ full_name: fullName.trim(), phone: phone.trim() });
      toast('Your profile has been updated.');
      if (refresh) await refresh();
    } catch (err) {
      setError(err.message || 'Your profile could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
    setFieldErrors({});
    setError('');
  };

  return (
    <>
      <PageHeader
        eyebrow="Parent portal"
        title="My profile"
        subtitle="Keep your contact details up to date so the school can reach you."
        actions={
          <Link
            to="/messages"
            className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-navy-900 transition hover:bg-slate-50"
          >
            <MessageSquare className="h-4 w-4" /> Go to messages
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Contact details" subtitle="Your name and phone number are used for school communication.">
            <form onSubmit={save} className="space-y-4">
              {error && <Alert tone="error">{error}</Alert>}

              <Field label="Full name" htmlFor="profile-name" required error={fieldErrors.full_name}>
                <Input
                  id="profile-name"
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    if (fieldErrors.full_name) setFieldErrors((current) => ({ ...current, full_name: '' }));
                  }}
                  maxLength={120}
                  placeholder="e.g. Grace Wanjiku"
                  autoComplete="name"
                />
              </Field>

              <Field
                label="Phone number"
                htmlFor="profile-phone"
                error={fieldErrors.phone}
                hint="Include the country code so the school can call or send SMS alerts."
              >
                <Input
                  id="profile-phone"
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    if (fieldErrors.phone) setFieldErrors((current) => ({ ...current, phone: '' }));
                  }}
                  maxLength={20}
                  placeholder="+254 712 345 678"
                  autoComplete="tel"
                  inputMode="tel"
                />
              </Field>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <Button type="submit" loading={saving} disabled={!dirty}>
                  <Save className="h-4 w-4" /> Save changes
                </Button>
                <Button type="button" variant="secondary" onClick={reset} disabled={!dirty || saving}>
                  Discard changes
                </Button>
                {!dirty && !saving && <span className="text-[12px] text-slate-400">No unsaved changes.</span>}
              </div>
            </form>
          </Card>

          <Card title="Account information" subtitle="Managed by your school — contact the office to change these.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email address" htmlFor="profile-email">
                <Input id="profile-email" value={user?.email || ''} readOnly disabled />
              </Field>
              <Field label="School" htmlFor="profile-school">
                <Input id="profile-school" value={user?.school_name || '—'} readOnly disabled />
              </Field>
              <Field label="Role" htmlFor="profile-role">
                <Input id="profile-role" value={user?.role_label || 'Parent / Guardian'} readOnly disabled />
              </Field>
              <Field label="Last sign-in" htmlFor="profile-last-login">
                <Input
                  id="profile-last-login"
                  value={user?.last_login_at ? formatDateTime(user.last_login_at) : '—'}
                  readOnly
                  disabled
                />
              </Field>
            </div>
            <div className="mt-4 flex items-start gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-[13px] text-brand-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Your email address identifies your account and cannot be changed here. Ask the school office if it needs
                updating.
              </p>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <div className="flex flex-col items-center text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-lg font-black text-brand-800">
                {initials(user?.full_name)}
              </span>
              <p className="mt-3 text-base font-bold text-navy-900">{user?.full_name || 'Parent / Guardian'}</p>
              <p className="text-[12px] text-slate-500">{user?.email || '—'}</p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <Badge tone="blue">{user?.role_label || 'Parent / Guardian'}</Badge>
                {user?.status && <Badge tone={user.status === 'active' ? 'green' : 'amber'}>{user.status}</Badge>}
              </div>
              {user?.school_name && <p className="mt-2 text-[12px] text-slate-500">{user.school_name}</p>}
            </div>
          </Card>

          <Card title="Need to reach the school?">
            <div className="space-y-3 text-[13px] text-slate-600">
              <p className="flex items-start gap-2">
                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                Send a message to the school office from the messages area.
              </p>
              <p className="flex items-start gap-2">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                Permission decisions and announcements are delivered to your account.
              </p>
              <p className="flex items-start gap-2">
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                Ask the office to link another child to your account if someone is missing.
              </p>
              <Link
                to="/messages"
                className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
              >
                Open messages
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
