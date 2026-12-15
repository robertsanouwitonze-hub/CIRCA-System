import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  HeartPulse,
  Lock,
  Mail,
  Menu,
  MessageSquare,
  School,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { homeFor } from '../lib/format';
import { Alert, Button, Field, Input, Modal, Textarea, useToast } from '../components/ui';

const PORTALS = [
  {
    to: '/login/academy',
    icon: Sparkles,
    title: 'CIRCA Academy',
    text: 'Platform administration for school registration, approvals, invitations and platform health.',
    tone: 'bg-navy-900 text-white',
    label: 'Academy sign-in',
  },
  {
    to: '/login/school',
    icon: School,
    title: 'School portal',
    text: 'For school owners, headteachers and administrators managing staff, students and classrooms.',
    tone: 'bg-brand-600 text-white',
    label: 'School sign-in',
  },
  {
    to: '/login/teacher',
    icon: Users,
    title: 'Teachers & staff',
    text: 'Attendance, classroom rosters, student lookup and authorized school responsibilities.',
    tone: 'bg-brand-500 text-white',
    label: 'Staff sign-in',
  },
  {
    to: '/login/parent',
    icon: HeartPulse,
    title: 'Parent portal',
    text: 'Follow your children’s attendance, academic progress, announcements and permissions.',
    tone: 'bg-white text-navy-900 border border-brand-200',
    label: 'Parent sign-in',
  },
];

const FEATURES = [
  { icon: GraduationCap, title: 'Student records', text: 'One structured record per student, connected to the right school and classroom.' },
  { icon: ClipboardCheck, title: 'Attendance & permissions', text: 'Daily attendance and approved absence requests visible to the right people.' },
  { icon: HeartPulse, title: 'Health & wellbeing', text: 'Confidential health visits restricted to authorized health staff.' },
  { icon: ShieldCheck, title: 'Discipline records', text: 'Documented incidents, actions and follow-up with strict access control.' },
  { icon: MessageSquare, title: 'School communication', text: 'Announcements, notifications and direct messages in one place.' },
  { icon: BarChart3, title: 'Real analytics', text: 'Live counts and trends from your own school records — never sample data.' },
];

export default function Landing() {
  const { user } = useAuth();
  const toast = useToast();
  const [config, setConfig] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contact, setContact] = useState({ name: '', email: '', message: '' });
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactSent, setContactSent] = useState(false);

  useEffect(() => {
    api.public
      .config()
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  const submitContact = async (event) => {
    event.preventDefault();
    setContactBusy(true);
    setContactError('');
    try {
      await api.public.contact(contact);
      setContactSent(true);
      toast('Your message has been sent to CIRCA Academy.');
    } catch (error) {
      setContactError(error.message);
    } finally {
      setContactBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="leading-none">
              <span className="block text-[22px] font-black tracking-[0.16em] text-brand-600">CIRCA</span>
              <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                School management system
              </span>
            </span>
          </Link>
          <nav className="ml-auto hidden items-center gap-7 text-[13px] font-semibold text-navy-800 md:flex">
            <a href="#portals" className="hover:text-brand-700">
              Portals
            </a>
            <a href="#features" className="hover:text-brand-700">
              Features
            </a>
            <a href="#security" className="hover:text-brand-700">
              Security
            </a>
            <button onClick={() => setContactOpen(true)} className="hover:text-brand-700">
              Contact
            </button>
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            {user ? (
              <Link to={homeFor(user)}>
                <Button size="sm">Open dashboard</Button>
              </Link>
            ) : (
              <Link to="/login" className="hidden sm:block">
                <Button variant="secondary" size="sm">
                  Sign in
                </Button>
              </Link>
            )}
            <Link to="/register" className="hidden sm:block">
              <Button size="sm">Register your school</Button>
            </Link>
            <button className="rounded-md p-2 text-navy-800 hover:bg-slate-100 md:hidden" onClick={() => setMenuOpen((open) => !open)} aria-label="Menu">
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-slate-100 bg-white px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1 text-sm font-semibold text-navy-800">
              <a href="#portals" className="rounded-md px-2 py-2 hover:bg-slate-50" onClick={() => setMenuOpen(false)}>
                Portals
              </a>
              <a href="#features" className="rounded-md px-2 py-2 hover:bg-slate-50" onClick={() => setMenuOpen(false)}>
                Features
              </a>
              <a href="#security" className="rounded-md px-2 py-2 hover:bg-slate-50" onClick={() => setMenuOpen(false)}>
                Security
              </a>
              <Link to="/login" className="rounded-md px-2 py-2 hover:bg-slate-50">
                Sign in
              </Link>
              <Link to="/register" className="rounded-md px-2 py-2 hover:bg-slate-50">
                Register your school
              </Link>
            </div>
          </div>
        )}
      </header>

      <main>
        <section className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-white to-brand-100/70">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:py-24">
            <div className="max-w-2xl">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700 ring-1 ring-brand-200">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                Safe · Supportive · Connected
              </p>
              <h1 className="text-[40px] font-extrabold leading-[1.08] tracking-tight text-navy-900 sm:text-[52px]">
                One secure platform for every part of school life.
              </h1>
              <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-slate-600">
                CIRCA — Centralized Integrated Record and Campus Administration — connects CIRCA Academy, school
                leaders, teachers and families with real records, clear responsibilities and school-level isolation.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/login">
                  <Button size="lg">
                    Sign in to your portal <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/register">
                  <Button variant="secondary" size="lg">
                    Register your school
                  </Button>
                </Link>
              </div>
              <div className="mt-8 grid gap-3 text-[13px] text-slate-600 sm:grid-cols-2">
                {[
                  'Every school isolated on the server',
                  'Role-based access for every record',
                  'Audit history for administrative actions',
                  'No student accounts — adults manage records',
                ].map((item) => (
                  <p key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                    {item}
                  </p>
                ))}
              </div>
            </div>
            <div className="relative">
              <div className="absolute -inset-4 rounded-[28px] bg-brand-200/40 blur-2xl" aria-hidden="true" />
              <div className="relative rounded-2xl border border-white bg-white/90 p-5 shadow-pop backdrop-blur">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600">Your entry points</p>
                    <p className="mt-1 text-[15px] font-bold text-navy-900">Choose the right portal</p>
                  </div>
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-700">
                    <Lock className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-4 grid gap-3">
                  {PORTALS.map((portal) => (
                    <Link
                      key={portal.to}
                      to={portal.to}
                      className="group flex items-start gap-3 rounded-xl border border-slate-100 p-3.5 transition hover:border-brand-200 hover:bg-brand-50/40"
                    >
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${portal.tone}`}>
                        <portal.icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-bold text-navy-900">{portal.title}</span>
                          <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-relaxed text-slate-500">{portal.text}</span>
                      </span>
                    </Link>
                  ))}
                </div>
                <div className="mt-4 rounded-lg bg-slate-50 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
                  Access is verified on the server. Suspended schools and deactivated accounts cannot reach protected
                  records, even with a saved link.
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="portals" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Two connected levels</p>
            <h2 className="mt-2 text-[30px] font-extrabold tracking-tight text-navy-900">
              CIRCA Academy oversees the platform. Each school runs its own workspace.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
              Platform administration never mixes with school records. Academy accounts cannot browse student health or
              discipline information, and no school can see another school’s data.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Sparkles, title: 'Academy owner', text: 'Reviews applications, issues invitation links, suspends or restores schools and monitors platform health.' },
              { icon: School, title: 'School owner', text: 'Manages staff invitations, departments, classrooms, students and school-level analytics.' },
              { icon: BookOpen, title: 'Teachers & staff', text: 'See assigned classrooms, record attendance and look up authorized student information.' },
              { icon: Users, title: 'Parents', text: 'Follow verified children, attendance, academics, announcements and permission requests.' },
            ].map((item) => (
              <div key={item.title} className="card p-5">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-50 text-brand-700">
                  <item.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-3 text-[15px] font-bold text-navy-900">{item.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="border-y border-slate-100 bg-slate-50/70 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Built for real operations</p>
                <h2 className="mt-2 text-[30px] font-extrabold tracking-tight text-navy-900">
                  Records, responsibilities and communication in one system.
                </h2>
              </div>
              <Link to="/login" className="link inline-flex items-center gap-1 text-sm">
                Sign in to explore <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="card p-5">
                  <span className="grid h-10 w-10 place-items-center rounded-lg bg-white text-brand-700 ring-1 ring-brand-100">
                    <feature.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-3 text-[15px] font-bold text-navy-900">{feature.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{feature.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="security" className="bg-navy-900 py-16 text-white">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-300">Security by design</p>
              <h2 className="mt-2 text-[30px] font-extrabold tracking-tight">
                Sensitive school records stay protected — on the server, not just the screen.
              </h2>
              <p className="mt-3 max-w-lg text-[14px] leading-relaxed text-slate-300">
                Every protected request is authenticated and authorized. Roles are checked against the record’s school,
                sensitive modules require explicit permission, and administrative actions are written to an append-only
                audit log.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { icon: Lock, title: 'Verified sessions', text: 'HttpOnly session cookies with expiry, revocation and server-side checks.' },
                { icon: ShieldCheck, title: 'School isolation', text: 'Every query is scoped to the signed-in user’s school.' },
                { icon: Users, title: 'Least privilege', text: 'Teachers, health officers and discipline officers see only what their role allows.' },
                { icon: CheckCircle2, title: 'Audit history', text: 'Approvals, suspensions, invitations and record access are logged.' },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-white/10 bg-white/5 p-4">
                  <item.icon className="h-5 w-5 text-brand-300" />
                  <h3 className="mt-2.5 text-[14px] font-bold">{item.title}</h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-slate-300">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-gradient-to-r from-brand-600 to-brand-500 px-6 py-10 text-white sm:px-10">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <div className="max-w-xl">
                <h2 className="text-[26px] font-extrabold tracking-tight">Bring your school onto CIRCA</h2>
                <p className="mt-2 text-[14px] leading-relaxed text-brand-50">
                  Registration is reviewed by CIRCA Academy. Once approved, the school owner activates the workspace and
                  invites staff. Invitation links never approve a school automatically.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/register">
                  <Button variant="secondary" size="lg">
                    Start registration
                  </Button>
                </Link>
                <Button
                  size="lg"
                  className="bg-navy-900 hover:bg-navy-800"
                  onClick={() => setContactOpen(true)}
                >
                  <Mail className="h-4 w-4" /> Contact CIRCA
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-[12px] text-slate-500 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </span>
            <div>
              <p className="font-bold tracking-[0.16em] text-brand-600">CIRCA</p>
              <p className="text-[10px] uppercase tracking-[0.14em]">© {new Date().getFullYear()} CIRCA</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#portals" className="hover:text-brand-700">
              Portals
            </a>
            <a href="#security" className="hover:text-brand-700">
              Security
            </a>
            <button className="hover:text-brand-700" onClick={() => setContactOpen(true)}>
              Contact
            </button>
            {config?.support_email && (
              <a href={`mailto:${config.support_email}`} className="hover:text-brand-700">
                {config.support_email}
              </a>
            )}
          </div>
        </div>
      </footer>

      <Modal
        open={contactOpen}
        onClose={() => {
          setContactOpen(false);
          setContactSent(false);
          setContactError('');
        }}
        title="Contact CIRCA Academy"
        description="Send a message to platform administration. Your message is stored securely and reviewed by the Academy team."
      >
        {contactSent ? (
          <Alert tone="success" title="Message received">
            Thank you. CIRCA Academy will respond using the email address you provided.
          </Alert>
        ) : (
          <form onSubmit={submitContact} className="space-y-4">
            {contactError && <Alert tone="error">{contactError}</Alert>}
            <Field label="Your name" required>
              <Input required value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
            </Field>
            <Field label="Email address" required>
              <Input
                type="email"
                required
                value={contact.email}
                onChange={(e) => setContact({ ...contact, email: e.target.value })}
              />
            </Field>
            <Field label="Message" required>
              <Textarea
                required
                rows={5}
                value={contact.message}
                onChange={(e) => setContact({ ...contact, message: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setContactOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={contactBusy}>
                Send message
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
