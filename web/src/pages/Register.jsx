import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, GraduationCap, Info, Link2, School } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Button, Field, Input, Loading, Select, Textarea } from '../components/ui';

const EMPTY = {
  school_name: '',
  school_type: 'primary',
  district: '',
  sector: '',
  address: '',
  contact_name: '',
  contact_position: 'headteacher',
  contact_email: '',
  contact_phone: '',
  additional_info: '',
};

export default function Register() {
  const [params] = useSearchParams();
  const invite = params.get('invite') || '';
  const [config, setConfig] = useState(null);
  const [invitation, setInvitation] = useState(null);
  const [inviteError, setInviteError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const cfg = await api.public.config();
        if (!active) return;
        setConfig(cfg);
        if (invite) {
          try {
            const info = await api.public.schoolInvitation(invite);
            if (active) setInvitation(info);
          } catch (err) {
            if (active) setInviteError(err.message);
          }
        }
      } catch {
        if (active) setConfig({ public_registration_enabled: false });
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [invite]);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api.public.submitApplication({ ...form, invitation_token: invite || undefined });
      setSubmitted(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const closed = !loading && !invite && config && !config.public_registration_enabled;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[68px] max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="text-[19px] font-black tracking-[0.16em] text-brand-600">CIRCA</span>
          </Link>
          <Link to="/login" className="text-[12px] font-semibold text-brand-700 hover:underline">
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <Link to="/" className="mb-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-brand-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to CIRCA
        </Link>

        {loading ? (
          <Loading label="Preparing registration…" />
        ) : inviteError ? (
          <div className="card mx-auto max-w-xl p-6">
            <h1 className="text-[22px] font-extrabold text-navy-900">This registration link is not available</h1>
            <Alert tone="error" className="mt-4">
              {inviteError}
            </Alert>
            <p className="mt-4 text-[13px] leading-relaxed text-slate-500">
              Registration links expire, can be revoked and may be limited to a set number of uses. Contact CIRCA Academy
              if you need a new invitation.
            </p>
            <Link to="/" className="mt-5 inline-block">
              <Button variant="secondary">Return to CIRCA</Button>
            </Link>
          </div>
        ) : submitted ? (
          <div className="card mx-auto max-w-xl p-6 sm:p-8">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <h1 className="mt-4 text-[24px] font-extrabold text-navy-900">Application received</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-slate-600">{submitted.message}</p>
            <div className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-[12px] text-slate-600">
              <p>
                Reference: <span className="font-mono font-semibold text-navy-900">{submitted.id.slice(0, 8).toUpperCase()}</span>
              </p>
              <p className="mt-1">Status: pending review by CIRCA Academy</p>
            </div>
            <p className="mt-4 text-[12px] leading-relaxed text-slate-500">
              Submitting an application does not grant access. If approved, the school owner receives an activation link
              to set a password and open the school workspace.
            </p>
          </div>
        ) : closed ? (
          <div className="card mx-auto max-w-xl p-6 sm:p-8">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <Info className="h-5 w-5" />
            </span>
            <h1 className="mt-4 text-[22px] font-extrabold text-navy-900">Public registration is currently closed</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
              CIRCA Academy is not accepting open school applications at the moment. Schools can register using a secure
              invitation link issued by CIRCA Academy.
            </p>
            <Link to="/" className="mt-5 inline-block">
              <Button variant="secondary">Return to CIRCA</Button>
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="card p-6 sm:p-8">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <School className="h-5 w-5" />
              </span>
              <h1 className="mt-4 text-[26px] font-extrabold tracking-tight text-navy-900">Register your school</h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
                Tell CIRCA Academy about your school. Every field marked with * is required. CIRCA Academy reviews each
                application before a school workspace is created.
              </p>

              {invitation && (
                <Alert tone="info" className="mt-4">
                  You are registering with a valid CIRCA invitation. This link expires{' '}
                  {new Date(invitation.expires_at).toLocaleDateString()} and does not approve your school automatically.
                </Alert>
              )}
              {error && (
                <Alert tone="error" className="mt-4">
                  {error}
                </Alert>
              )}

              <form onSubmit={submit} className="mt-5 space-y-4">
                <Field label="Official school name" required>
                  <Input required value={form.school_name} onChange={update('school_name')} placeholder="e.g. Groupe Scolaire Kigali" />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="School type" required>
                    <Select value={form.school_type} onChange={update('school_type')}>
                      <option value="primary">Primary</option>
                      <option value="secondary">Secondary</option>
                      <option value="combined">Combined</option>
                      <option value="other">Other</option>
                    </Select>
                  </Field>
                  <Field label="District" required>
                    <Input required value={form.district} onChange={update('district')} placeholder="District" />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Sector / location">
                    <Input value={form.sector} onChange={update('sector')} placeholder="Sector or location" />
                  </Field>
                  <Field label="Contact phone">
                    <Input value={form.contact_phone} onChange={update('contact_phone')} placeholder="+250 …" />
                  </Field>
                </div>
                <Field label="School address">
                  <Input value={form.address} onChange={update('address')} placeholder="Street, village or PO box" />
                </Field>
                <div className="border-t border-slate-100 pt-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600">School representative</p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <Field label="Full name" required>
                      <Input required value={form.contact_name} onChange={update('contact_name')} />
                    </Field>
                    <Field label="Position" required>
                      <Select value={form.contact_position} onChange={update('contact_position')}>
                        <option value="headteacher">Headteacher</option>
                        <option value="director">School Director</option>
                        <option value="representative">Authorized Representative</option>
                      </Select>
                    </Field>
                  </div>
                  <div className="mt-4">
                    <Field label="Official email" hint="The school owner account will be linked to this address." required>
                      <Input type="email" required value={form.contact_email} onChange={update('contact_email')} />
                    </Field>
                  </div>
                </div>
                <Field label="Additional information">
                  <Textarea
                    rows={4}
                    value={form.additional_info}
                    onChange={update('additional_info')}
                    placeholder="Number of students, levels served, or anything CIRCA Academy should know."
                  />
                </Field>
                <Button type="submit" className="w-full" loading={busy}>
                  Submit application
                </Button>
              </form>
            </div>

            <aside className="space-y-4">
              <div className="card p-5">
                <h2 className="text-[15px] font-bold text-navy-900">What happens next</h2>
                <ol className="mt-3 space-y-3 text-[13px] text-slate-600">
                  {[
                    'Your application is recorded with a pending status.',
                    'CIRCA Academy reviews the registration details.',
                    'You may be asked for additional information.',
                    'If approved, the school owner activates the workspace securely.',
                  ].map((step, index) => (
                    <li key={step} className="flex gap-3">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">
                        {index + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
              <div className="card p-5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-navy-800">
                  <Link2 className="h-4 w-4" />
                </span>
                <h2 className="mt-3 text-[15px] font-bold text-navy-900">Have an invitation link?</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
                  Open the full link CIRCA Academy sent you. It includes a secure token that is validated when you submit.
                </p>
              </div>
              {config?.support_email && (
                <div className="rounded-xl bg-navy-900 p-5 text-white">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-300">Need help?</p>
                  <p className="mt-2 text-[13px] text-slate-200">Contact CIRCA Academy platform administration.</p>
                  <a href={`mailto:${config.support_email}`} className="mt-2 inline-block text-[13px] font-semibold text-brand-200 hover:underline">
                    {config.support_email}
                  </a>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
