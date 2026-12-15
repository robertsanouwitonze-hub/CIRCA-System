import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, GraduationCap, KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Button, Field, Input } from '../components/ui';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.auth.resetPassword({ token, password, confirm_password: confirm });
      setDone(true);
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
          {done ? (
            <>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">Password updated</h1>
              <p className="mt-1.5 text-[13px] text-slate-500">
                Other sessions have been signed out. Sign in with your new password.
              </p>
              <Button className="mt-5 w-full" onClick={() => navigate('/login')}>
                Go to sign in
              </Button>
            </>
          ) : (
            <>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <KeyRound className="h-5 w-5" />
              </span>
              <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">Choose a new password</h1>
              {!token && (
                <Alert tone="error" className="mt-4">
                  This reset link is missing its token. Request a new link from the sign-in page.
                </Alert>
              )}
              {error && (
                <Alert tone="error" className="mt-4">
                  {error}
                </Alert>
              )}
              <form onSubmit={submit} className="mt-5 space-y-4">
                <Field label="New password" hint="At least 10 characters, including letters and numbers." required>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </Field>
                <Field label="Confirm new password" required>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" className="w-full" loading={busy} disabled={!token}>
                  Update password
                </Button>
              </form>
              <Link to="/login" className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
