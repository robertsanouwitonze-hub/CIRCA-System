import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, GraduationCap, KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Button, Field, Input, Loading, Spinner } from '../components/ui';

function passwordProblem(password, confirm) {
  if (password.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Include both letters and numbers.';
  if (password !== confirm) return 'Passwords do not match.';
  return null;
}

function loginPathFor(role) {
  if (role === 'academy_owner' || role === 'academy_staff') return '/login/academy';
  if (role === 'parent') return '/login/parent';
  return '/login/school';
}

export default function Activate() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, info: null, error: null });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (!token) {
      setState({ loading: false, info: null, error: { message: 'This activation link is missing its token.' } });
      return;
    }
    api.auth
      .invitation(token)
      .then((info) => setState({ loading: false, info, error: null }))
      .catch((error) => setState({ loading: false, info: null, error }));
  }, [token]);

  const submit = async (event) => {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setFormError(problem);
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const result = await api.auth.activate({ token, password, confirm_password: confirm });
      setDone(result);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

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
          {state.loading ? (
            <Loading label="Checking your invitation…" />
          ) : state.error ? (
            <>
              <h1 className="text-[22px] font-extrabold text-navy-900">This link cannot be used</h1>
              <Alert tone="error" className="mt-4">
                {state.error.message}
              </Alert>
              <p className="mt-4 text-[13px] leading-relaxed text-slate-500">
                Activation links expire and can only be used once. Ask your school administrator or CIRCA Academy to send
                a new invitation.
              </p>
              <Link to="/login" className="mt-5 inline-block">
                <Button variant="secondary">Go to sign in</Button>
              </Link>
            </>
          ) : done ? (
            <>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">Your account is active</h1>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                {done.email} has been activated{done.role === 'school_owner' ? ' and your school workspace is ready' : ''}.
                Sign in with your new password to continue.
              </p>
              <Button className="mt-5 w-full" onClick={() => navigate(loginPathFor(done.role))}>
                Continue to sign in <ArrowRight className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <KeyRound className="h-5 w-5" />
              </span>
              <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">Activate your CIRCA account</h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
                {state.info.school_name ? (
                  <>
                    <strong className="font-semibold text-navy-800">{state.info.full_name}</strong> · {state.info.school_name}
                  </>
                ) : (
                  state.info.full_name
                )}{' '}
                · {state.info.email}
              </p>
              {formError && (
                <Alert tone="error" className="mt-4">
                  {formError}
                </Alert>
              )}
              <form onSubmit={submit} className="mt-5 space-y-4">
                <Field label="Create a password" hint="At least 10 characters, including letters and numbers." required>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </Field>
                <Field label="Confirm password" required>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" className="w-full" loading={busy}>
                  Activate account
                </Button>
              </form>
              <p className="mt-4 text-center text-[11px] text-slate-400">
                This link expires {new Date(state.info.expires_at).toLocaleDateString()} and can be used once.
              </p>
            </>
          )}
        </div>
        <p className="mt-5 text-center text-[12px] text-slate-500">
          <Link to="/" className="font-semibold text-brand-700 hover:underline">
            Return to CIRCA
          </Link>
        </p>
      </div>
    </div>
  );
}
