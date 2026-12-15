import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, GraduationCap, Mail, UserRound } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Button, Field, Input, Loading } from '../components/ui';
import DevMailHint from '../components/DevMailHint';

function Shell({ icon: Icon, title, children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-brand-100 px-4 py-10">
      <div className="w-full max-w-[460px]">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span className="text-[22px] font-black tracking-[0.16em] text-brand-600">CIRCA</span>
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Icon className="h-5 w-5" />
          </span>
          <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">{title}</h1>
          {children}
        </div>
        <Link
          to="/login"
          className="mt-6 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
        </Link>
      </div>
    </div>
  );
}

function RequestLink() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api.auth.requestProfileLink({ email });
      setSent(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell icon={Mail} title="Update your details">
      <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
        Enter the email address on your CIRCA account. If it matches an account, we will email a single-use link valid
        for 60 minutes so you can correct your name, phone number or email address.
      </p>
      {sent ? (
        <>
          <Alert tone="success" className="mt-5" title="Check your email">
            {sent}
          </Alert>
          <DevMailHint />
        </>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Email address" htmlFor="profile-email" required>
            <Input
              id="profile-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@school.rw"
            />
          </Field>
          <Button type="submit" className="w-full" loading={busy}>
            Email me a link
          </Button>
        </form>
      )}
    </Shell>
  );
}

function EditDetails({ token }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ full_name: '', email: '', phone: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    let active = true;
    api.auth
      .profileLink(token)
      .then((result) => {
        if (!active) return;
        setProfile(result);
        setForm({ full_name: result.full_name || '', email: result.email || '', phone: result.phone || '' });
      })
      .catch((err) => active && setLoadError(err.message));
    return () => {
      active = false;
    };
  }, [token]);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (form.full_name.trim().length < 2) nextErrors.full_name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) nextErrors.email = 'Enter a valid email address.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    try {
      const result = await api.auth.updateProfileDetails({
        token,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
      });
      setSaved(result);
    } catch (err) {
      if (err.code === 'EMAIL_TAKEN') setErrors({ email: err.message });
      else if (err.code === 'INVALID_EMAIL') setErrors({ email: err.message });
      else if (err.code === 'INVALID_NAME') setErrors({ full_name: err.message });
      else setLoadError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <Shell icon={UserRound} title="This link cannot be used">
        <Alert tone="error" className="mt-4">
          {loadError}
        </Alert>
        <Button className="mt-5 w-full" onClick={() => navigate('/update-details', { replace: true })}>
          Request a new link
        </Button>
      </Shell>
    );
  }

  if (!profile) {
    return (
      <Shell icon={UserRound} title="Update your details">
        <div className="mt-6">
          <Loading label="Checking your link…" />
        </div>
      </Shell>
    );
  }

  if (saved) {
    return (
      <Shell icon={CheckCircle2} title="Details updated">
        <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
          Your CIRCA record now shows {saved.email}.
          {saved.email_changed
            ? ' Because your sign-in address changed, every existing session has been signed out. Sign in again with the new address.'
            : ' Sign in again to see the change in your workspace.'}
        </p>
        <Button className="mt-5 w-full" onClick={() => navigate('/login')}>
          Go to sign in
        </Button>
      </Shell>
    );
  }

  return (
    <Shell icon={UserRound} title="Update your details">
      <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
        {profile.role_label}
        {profile.school_name ? ` · ${profile.school_name}` : ' · CIRCA Academy'}
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Field label="Full name" htmlFor="full_name" required error={errors.full_name}>
          <Input
            id="full_name"
            value={form.full_name}
            onChange={(event) => update('full_name', event.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field
          label="Email address"
          htmlFor="email"
          required
          error={errors.email}
          hint="This is also your sign-in address."
        >
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(event) => update('email', event.target.value)}
            autoComplete="email"
          />
        </Field>
        <Field label="Phone number" htmlFor="phone" hint="Optional. Used by your school to reach you.">
          <Input
            id="phone"
            value={form.phone}
            onChange={(event) => update('phone', event.target.value)}
            autoComplete="tel"
          />
        </Field>
        <Button type="submit" className="w-full" loading={busy}>
          Save my details
        </Button>
      </form>
    </Shell>
  );
}

export default function UpdateDetails() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  return token ? <EditDetails token={token} /> : <RequestLink />;
}
