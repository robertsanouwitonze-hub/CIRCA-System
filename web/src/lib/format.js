export function formatDate(value, opts = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric', ...opts });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function relativeTime(value) {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export const STATUS_TONES = {
  active: 'green',
  approved: 'blue',
  pending: 'amber',
  info_requested: 'amber',
  suspended: 'red',
  rejected: 'red',
  archived: 'slate',
  invited: 'amber',
  deactivated: 'slate',
  used: 'slate',
  expired: 'slate',
  revoked: 'red',
  open: 'amber',
  resolved: 'green',
  present: 'green',
  absent: 'red',
  late: 'amber',
  excused: 'blue',
  inactive: 'slate',
  graduated: 'blue',
  transferred: 'slate',
  cancelled: 'slate',
  operational: 'green',
  degraded: 'amber',
  not_configured: 'amber',
  delivered: 'green',
  failed: 'red',
  queued: 'amber',
  in_app: 'slate',
  minor: 'slate',
  moderate: 'amber',
  serious: 'red',
};

export function titleCase(value) {
  if (!value) return '—';
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function initials(name) {
  if (!name) return '?';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function homeFor(user) {
  if (!user) return '/login';
  if (user.portal === 'academy') return '/academy';
  if (user.portal === 'parent') return '/parent';
  if (user.role === 'health_officer') return '/health';
  if (user.role === 'discipline_officer') return '/discipline';
  if (user.role === 'teacher') return '/teaching';
  return '/school';
}
