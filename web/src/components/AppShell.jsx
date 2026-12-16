import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  FileText,
  GraduationCap,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  School,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { homeFor, initials, relativeTime } from '../lib/format';
import { cn } from './ui';

function navFor(user) {
  if (!user) return [];
  const can = (permission) => user.role === 'school_owner' || (user.permissions || []).includes(permission);
  if (user.portal === 'academy') {
    return [
      { to: '/academy', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/academy/schools', label: 'Schools', icon: School },
      { to: '/academy/applications', label: 'Applications', icon: FileText },
      { to: '/academy/invitations', label: 'Invitation links', icon: Link2 },
      { to: '/academy/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/academy/staff', label: 'Platform staff', icon: Users, show: user.is_academy_owner || can('staff.manage') },
      { to: '/academy/audit', label: 'Audit logs', icon: ScrollText, show: user.is_academy_owner || can('audit.read') },
      { to: '/academy/settings', label: 'Platform settings', icon: Settings, show: user.is_academy_owner || can('settings.manage') },
      { to: '/academy/email', label: 'Email delivery', icon: Mail, show: user.is_academy_owner || can('settings.manage') },
      { to: '/messages', label: 'Messages', icon: MessageSquare },
    ];
  }
  if (user.portal === 'parent') {
    return [
      { to: '/parent', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/parent/announcements', label: 'Announcements', icon: Megaphone },
      { to: '/parent/permissions', label: 'Permissions', icon: ClipboardCheck },
      { to: '/messages', label: 'Messages', icon: MessageSquare },
      { to: '/parent/profile', label: 'My profile', icon: User },
    ];
  }
  if (user.role === 'health_officer') {
    return [
      { to: '/health', label: 'Health records', icon: HeartPulse },
      { to: '/announcements', label: 'Announcements', icon: Megaphone },
      { to: '/messages', label: 'Messages', icon: MessageSquare },
      { to: '/account', label: 'My account', icon: User },
    ];
  }
  if (user.role === 'discipline_officer') {
    return [
      { to: '/discipline', label: 'Discipline records', icon: ShieldAlert },
      { to: '/announcements', label: 'Announcements', icon: Megaphone },
      { to: '/messages', label: 'Messages', icon: MessageSquare },
      { to: '/account', label: 'My account', icon: User },
    ];
  }
  if (user.role === 'teacher') {
    return [
      { to: '/teaching', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/teaching/attendance', label: 'Attendance', icon: CalendarCheck },
      { to: '/teaching/lookup', label: 'Student lookup', icon: Search },
      { to: '/announcements', label: 'Announcements', icon: Megaphone },
      { to: '/messages', label: 'Messages', icon: MessageSquare },
      { to: '/account', label: 'My account', icon: User },
    ];
  }
  const base = [
    { to: '/school', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/school/students', label: 'Students', icon: GraduationCap },
  ];
  if (can('staff.manage')) base.push({ to: '/school/staff', label: 'Staff', icon: Users });
  if (can('classrooms.manage') || can('attendance.read')) base.push({ to: '/school/classrooms', label: 'Classrooms', icon: BookOpen });
  if (can('departments.manage')) base.push({ to: '/school/departments', label: 'Departments', icon: Building2 });
  if (can('permissions.read')) base.push({ to: '/school/permissions', label: 'Permissions', icon: ClipboardCheck });
  if (can('analytics.read')) base.push({ to: '/school/analytics', label: 'Analytics', icon: BarChart3 });
  base.push({ to: '/announcements', label: 'Announcements', icon: Megaphone });
  base.push({ to: '/messages', label: 'Messages', icon: MessageSquare });
  if (can('school.manage')) base.push({ to: '/school/profile', label: 'School profile', icon: School });
  else base.push({ to: '/account', label: 'My account', icon: User });
  return base;
}

function Brand({ user }) {
  return (
    <Link to={homeFor(user)} className="flex items-center gap-3 px-2">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-white ring-1 ring-white/15">
        <GraduationCap className="h-5 w-5" />
      </span>
      <span className="leading-tight">
        <span className="block text-[19px] font-black tracking-[0.16em] text-white">CIRCA</span>
        <span className="block text-[9px] font-semibold uppercase tracking-[0.2em] text-brand-200">
          {user.portal === 'academy' ? 'Academy Administration' : user.school_name || 'School workspace'}
        </span>
      </span>
    </Link>
  );
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [userOpen, setUserOpen] = useState(false);

  const nav = useMemo(() => navFor(user).filter((item) => item.show !== false), [user]);
  const current = nav.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)));

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setUserOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await api.comms.notifications();
        if (!active) return;
        setNotifications(data.notifications || []);
        setUnread(data.unread || 0);
      } catch {
        /* notifications are non-critical */
      }
    };
    load();
    const timer = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const markAllRead = async () => {
    try {
      await api.comms.readAll();
      setUnread(0);
      setNotifications((current) => current.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    } catch {
      /* ignore */
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[72px] items-center justify-between border-b border-white/10 pr-3">
        <Brand user={user} />
        <button className="rounded-md p-1.5 text-white/70 hover:bg-white/10 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {nav.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('sidebar-link', isActive && 'active')}>
            <item.icon className="h-[18px] w-[18px]" />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-400/25 text-[13px] font-bold text-white">
            {initials(user.full_name)}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-semibold text-white">{user.full_name}</p>
            <p className="truncate text-[11px] text-brand-200">{user.role_label}</p>
          </div>
          <button onClick={handleLogout} className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white" title="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] bg-navy-900 lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-900/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative h-full w-[280px] bg-navy-900">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <button className="rounded-md p-2 text-navy-800 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold text-navy-900">{current ? current.label : 'CIRCA'}</p>
            <p className="truncate text-[11px] text-slate-500">
              {user.portal === 'academy' ? 'Platform administration' : user.school_name || 'School workspace'}
            </p>
          </div>
          <div className="relative">
            <button
              className="relative rounded-lg p-2 text-navy-800 hover:bg-slate-100"
              onClick={() => {
                setNotifOpen((open) => !open);
                setUserOpen(false);
              }}
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 grid h-4 min-w-[16px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-[340px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <p className="text-sm font-bold text-navy-900">Notifications</p>
                  {unread > 0 && (
                    <button className="text-[12px] font-semibold text-brand-700 hover:underline" onClick={markAllRead}>
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-[360px] overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-8 text-center text-sm text-slate-500">No notifications yet.</p>
                  ) : (
                    notifications.map((note) => (
                      <Link
                        key={note.id}
                        to={note.link || '#'}
                        onClick={async () => {
                          if (!note.read_at) {
                            try {
                              await api.comms.readNotification(note.id);
                              setUnread((count) => Math.max(0, count - 1));
                            } catch {
                              /* ignore */
                            }
                          }
                          setNotifOpen(false);
                        }}
                        className={cn('block border-b border-slate-100 px-4 py-3 hover:bg-slate-50', !note.read_at && 'bg-brand-50/40')}
                      >
                        <p className="text-[13px] font-semibold text-navy-900">{note.title}</p>
                        {note.body && <p className="mt-0.5 line-clamp-2 text-[12px] text-slate-600">{note.body}</p>}
                        <p className="mt-1 text-[11px] text-slate-400">{relativeTime(note.created_at)}</p>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="relative">
            <button
              className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-slate-100"
              onClick={() => {
                setUserOpen((open) => !open);
                setNotifOpen(false);
              }}
            >
              <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-100 text-[12px] font-bold text-brand-800">
                {initials(user.full_name)}
              </span>
              <ChevronDown className="hidden h-4 w-4 text-slate-500 sm:block" />
            </button>
            {userOpen && (
              <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop">
                <div className="border-b border-slate-100 px-4 py-3">
                  <p className="truncate text-[13px] font-semibold text-navy-900">{user.full_name}</p>
                  <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                </div>
                <Link to="/account" className="flex items-center gap-2 px-4 py-2.5 text-[13px] text-navy-800 hover:bg-slate-50">
                  <KeyRound className="h-4 w-4" /> Account &amp; password
                </Link>
                <button onClick={handleLogout} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] text-red-600 hover:bg-red-50">
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
