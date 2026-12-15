import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, GraduationCap, Mail } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Button, Field, Input } from '../components/ui';
import DevMailHint from '../components/DevMailHint';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.auth.forgotPassword({ email });
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-brand-100 px-4 py-10">
      <div className="w-full max-w-[440px]">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span className="text-[22px] font-black tracking-[0.16em] text-brand-600">CIRCA</span>
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Mail className="h-5 w-5" />
          </span>
          <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">Reset your password</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
            Enter the email address on your CIRCA account. If it matches an account, we will send a reset link valid for
            60 minutes.
          </p>
          {sent ? (
            <>
              <Alert tone="success" className="mt-5" title="Check your email">
                If an account matches that address, a password reset link has been sent. Email delivery depends on the
                platform’s configured mail service.
              </Alert>
              <DevMailHint />
            </>
          ) : (
            <form onSubmit={submit} className="mt-5 space-y-4">
              {error && <Alert tone="error">{error}</Alert>}
              <Field label="Email address" required>
                <Input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </Field>
              <Button type="submit" className="w-full" loading={busy}>
                Send reset link
              </Button>
            </form>
          )}
          <Link to="/login" className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
