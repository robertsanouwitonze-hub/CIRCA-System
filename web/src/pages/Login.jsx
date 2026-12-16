import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, GraduationCap, HeartPulse, KeyRound, Lock, Mail, School, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { homeFor } from '../lib/format';
import { Alert, Button, Field, Input, Spinner } from '../components/ui';
import DevMailHint from '../components/DevMailHint';

const PORTALS = {
  academy: {
    label: 'CIRCA Academy',
    icon: Sparkles,
    title: 'Platform administration',
    text: 'Authorized CIRCA Academy owners and platform staff only. Sign in with your email address — we send a single-use link to it.',
    accent: 'from-navy-900 to-navy-700',
  },
  school: {
    label: 'School portal',
    icon: School,
    title: 'School workspace',
    text: 'For school owners, headteachers and administrators. Your account is linked to one approved school.',
    accent: 'from-brand-700 to-brand-500',
  },
  teacher: {
    label: 'Teachers & staff',
    icon: Users,
    title: 'Staff workspace',
    text: 'For teachers and authorized school staff. You only see the classrooms and records your role permits.',
    accent: 'from-brand-600 to-brand-400',
  },
  parent: {
    label: 'Parent portal',
    icon: HeartPulse,
    title: 'Family access',
    text: 'For verified parents and guardians. You only see the children linked to your account.',
    accent: 'from-brand-500 to-brand-300',
  },
};

export default function Login() {
  const params = useParams();
  const portalKey = PORTALS[params.portal] ? params.portal : 'school';
  const portal = PORTALS[portalKey];
  const navigate = useNavigate();
  const { user, login, verify } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [linkSent, setLinkSent] = useState(false);

  const requestLink = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.auth.academyLink({ email: email.trim() });
      setNotice(result.message);
      setLinkSent(true);
    } catch (err) {
      setError({ message: err.message, code: err.code });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (user) navigate(homeFor(user), { replace: true });
  }, [user, navigate]);

  const submitCredentials = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await login({ portal: portalKey, email: email.trim(), password });
      if (result.requires_verification) {
        setChallenge(result.challenge_id);
        setMaskedEmail(result.email_masked);
        setCode('');
      } else if (result.user) {
        navigate(homeFor(result.user), { replace: true });
      }
    } catch (err) {
      setError({ message: err.message, code: err.code });
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await verify({ challenge_id: challenge, code });
      navigate(homeFor(result.user), { replace: true });
    } catch (err) {
      setError({ message: err.message, code: err.code });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    try {
      const result = await api.auth.resendCode({ challenge_id: challenge });
      setChallenge(result.challenge_id);
      setMaskedEmail(result.email_masked);
      setNotice('A new verification code has been sent.');
    } catch (err) {
      setError({ message: err.message, code: err.code });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[1.05fr_0.95fr]">
      <aside className={`relative hidden flex-col justify-between bg-gradient-to-br ${portal.accent} p-10 text-white lg:flex`}>
        <div>
          <Link to="/" className="inline-flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <GraduationCap className="h-6 w-6" />
            </span>
            <span>
              <span className="block text-[24px] font-black tracking-[0.16em]">CIRCA</span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.2em] text-white/70">
                School management system
              </span>
            </span>
          </Link>
          <div className="mt-16 max-w-md">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]">
              <portal.icon className="h-3.5 w-3.5" /> {portal.label}
            </span>
            <h1 className="mt-5 text-[34px] font-extrabold leading-tight">{portal.title}</h1>
            <p className="mt-3 text-[14px] leading-relaxed text-white/80">{portal.text}</p>
          </div>
        </div>
        <div className="space-y-3">
          {[
            'Sessions are verified on the server for every request.',
            'Suspended schools lose access immediately.',
            'Sensitive records require explicit permissions.',
          ].map((item) => (
            <p key={item} className="flex items-start gap-2 text-[12px] text-white/75">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-white/60" />
              {item}
            </p>
          ))}
        </div>
      </aside>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[440px]">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <Link to="/" className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white">
                <GraduationCap className="h-5 w-5" />
              </span>
              <span className="text-[19px] font-black tracking-[0.16em] text-brand-600">CIRCA</span>
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
            <Link to="/" className="mb-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to CIRCA
            </Link>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
              {challenge ? <KeyRound className="h-5 w-5" /> : <portal.icon className="h-5 w-5" />}
            </span>
            <h2 className="mt-4 text-[24px] font-extrabold tracking-tight text-navy-900">
              {challenge ? 'Verify your identity' : `Sign in to ${portal.label}`}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
              {challenge
                ? `Enter the 6-digit verification code sent to ${maskedEmail}. The code expires in 10 minutes and can be used once.`
                : portal.text}
            </p>

            {error && (
              <Alert tone="error" className="mt-4" onClose={() => setError(null)}>
                {error.message}
                {error.code === 'ACCOUNT_INVITED' && (
                  <p className="mt-1.5 text-[12px]">
                    Open the activation link from your invitation email, or ask your administrator to resend it.
                  </p>
                )}
                {error.code === 'EMAIL_UNAVAILABLE' && (
                  <p className="mt-1.5 text-[12px]">
                    Email delivery is unavailable, so the Academy verification step cannot complete. Platform
                    administration must configure the email service.
                  </p>
                )}
              </Alert>
            )}
            {notice && (
              <Alert tone="success" className="mt-4" onClose={() => setNotice('')}>
                {notice}
              </Alert>
            )}

            {portalKey === 'academy' ? (
              linkSent ? (
                <div className="mt-5 space-y-4">
                  <p className="text-[13px] leading-relaxed text-slate-600">
                    Open the link in that email to sign in. It can be used once and expires in 30 minutes.
                  </p>
                  <Button variant="secondary" className="w-full" onClick={() => setLinkSent(false)}>
                    Use a different email
                  </Button>
                  <DevMailHint />
                </div>
              ) : (
                <form onSubmit={requestLink} className="mt-5 space-y-4">
                  <Field label="Email address" htmlFor="email" required>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        className="pl-9"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                      />
                    </div>
                  </Field>
                  <Button type="submit" className="w-full" loading={busy}>
                    Email me a sign-in link <ArrowRight className="h-4 w-4" />
                  </Button>
                  <p className="text-[12px] leading-relaxed text-slate-500">
                    No password needed — we email a single-use link to your CIRCA Academy address.
                  </p>
                </form>
              )
            ) : challenge ? (
              <form onSubmit={submitCode} className="mt-5 space-y-4">
                <Field label="Verification code" htmlFor="code" required>
                  <Input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    className="text-center text-[22px] font-bold tracking-[0.4em]"
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                  />
                </Field>
                <Button type="submit" className="w-full" loading={busy} disabled={code.length !== 6}>
                  Verify and continue <ArrowRight className="h-4 w-4" />
                </Button>
                <div className="flex items-center justify-between text-[12px]">
                  <button
                    type="button"
                    className="font-semibold text-brand-700 hover:underline disabled:opacity-50"
                    onClick={resend}
                    disabled={resending}
                  >
                    {resending ? 'Sending…' : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    className="font-semibold text-slate-500 hover:text-navy-900"
                    onClick={() => {
                      setChallenge(null);
                      setError(null);
                      setCode('');
                    }}
                  >
                    Use a different account
                  </button>
                </div>
                <DevMailHint />
              </form>
            ) : (
              <form onSubmit={submitCredentials} className="mt-5 space-y-4">
                <Field label="Email address" htmlFor="email" required>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      className="pl-9"
                      placeholder="you@school.rw"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                    />
                  </div>
                </Field>
                <Field label="Password" htmlFor="password" required>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="password"
                      type="password"
                      autoComplete="current-password"
                      className="pl-9"
                      placeholder="Your password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                  </div>
                </Field>
                <div className="flex items-center justify-between gap-2">
                  <Link to="/update-details" className="text-[12px] font-semibold text-slate-500 hover:text-brand-700">
                    Change my details
                  </Link>
                  <Link to="/forgot-password" className="text-[12px] font-semibold text-brand-700 hover:underline">
                    Forgot your password?
                  </Link>
                </div>
                <Button type="submit" className="w-full" loading={busy}>
                  Sign in <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}

            {portalKey !== 'academy' && (
              <p className="mt-5 border-t border-slate-100 pt-4 text-center text-[12px] text-slate-500">
                {portalKey === 'parent' ? (
                  <>
                    Parent accounts are created by your school. Need access? Contact your school office.
                  </>
                ) : (
                  <>
                    New school?{' '}
                    <Link to="/register" className="font-semibold text-brand-700 hover:underline">
                      Register your school
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2">
            {Object.entries(PORTALS)
              .filter(([key]) => key !== portalKey)
              .map(([key, item]) => (
                <Link
                  key={key}
                  to={`/login/${key}`}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[12px] font-semibold text-navy-800 transition hover:border-brand-200 hover:bg-brand-50/40"
                >
                  <item.icon className="h-4 w-4 text-brand-600" />
                  {item.label}
                </Link>
              ))}
          </div>
          {busy && (
            <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-slate-500">
              <Spinner className="h-4 w-4" /> Verifying with CIRCA…
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
