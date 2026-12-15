import { Link } from 'react-router-dom';
import { ArrowLeft, GraduationCap, SearchX } from 'lucide-react';
import { Button } from '../components/ui';
import { useAuth } from '../lib/auth';
import { homeFor } from '../lib/format';

export default function NotFound() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-brand-100 px-4">
      <div className="w-full max-w-md text-center">
        <Link to="/" className="mb-8 inline-flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span className="text-[22px] font-black tracking-[0.16em] text-brand-600">CIRCA</span>
        </Link>
        <div className="card p-8">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-700">
            <SearchX className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-[24px] font-extrabold text-navy-900">Page not found</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
            The page you are looking for does not exist, or you do not have access to it.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Link to={user ? homeFor(user) : '/'}>
              <Button>{user ? 'Go to dashboard' : 'Return home'}</Button>
            </Link>
            {!user && (
              <Link to="/login">
                <Button variant="secondary">Sign in</Button>
              </Link>
            )}
          </div>
          <Link to="/" className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to CIRCA
          </Link>
        </div>
      </div>
    </div>
  );
}
