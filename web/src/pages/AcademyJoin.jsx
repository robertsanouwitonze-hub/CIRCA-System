import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, GraduationCap, MailCheck, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { homeFor } from '../lib/format';
import { Button, Loading } from '../components/ui';

// Landing page for the single-use link emailed by the Academy sign-in form.
export default function AcademyJoin() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [error, setError] = useState(null);
  const [state, setState] = useState(token ? 'working' : 'missing');
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api.auth
      .consumeAcademyLink({ token })
      .then((result) => {
        setUser(result.user);
        navigate(homeFor(result.user), { replace: true });
      })
      .catch((err) => {
        setError(err.message);
        setState('failed');
      });
  }, [token, navigate, setUser]);

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-[460px] rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <Link to="/" className="mb-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to CIRCA
        </Link>

        {state === 'working' && (
          <>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <MailCheck className="h-5 w-5" />
            </span>
            <h1 className="mt-4 text-[24px] font-extrabold tracking-tight text-navy-900">Signing you in</h1>
            <p className="mt-1.5 text-[13px] text-slate-500">Checking your CIRCA Academy link…</p>
            <div className="mt-6">
              <Loading label="Opening your workspace…" />
            </div>
          </>
        )}

        {state === 'failed' && (
          <>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <h1 className="mt-4 text-[24px] font-extrabold tracking-tight text-navy-900">This link cannot be used</h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">{error}</p>
            <Link to="/login/academy" className="mt-5 inline-block">
              <Button>Request a new link</Button>
            </Link>
          </>
        )}

        {state === 'missing' && (
          <>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <GraduationCap className="h-5 w-5" />
            </span>
            <h1 className="mt-4 text-[24px] font-extrabold tracking-tight text-navy-900">Sign-in link required</h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
              Open the full link from your CIRCA Academy email, or request a new one.
            </p>
            <Link to="/login/academy" className="mt-5 inline-block">
              <Button>Request a sign-in link</Button>
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
