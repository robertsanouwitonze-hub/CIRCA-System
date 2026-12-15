import { useCallback, useEffect, useState } from 'react';
import { Megaphone, PenSquare, RefreshCw, Send, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { can, useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
  cn,
  useToast,
} from '../../components/ui';

const AUDIENCES = [
  { value: 'all', label: 'Everyone in the school' },
  { value: 'staff', label: 'Staff' },
  { value: 'teachers', label: 'Teachers' },
  { value: 'parents', label: 'Parents & guardians' },
];

const AUDIENCE_TONES = { all: 'blue', staff: 'purple', teachers: 'green', parents: 'amber' };

function audienceLabel(value, isAcademy) {
  if (!value) return 'Everyone';
  if (isAcademy && value === 'all') return 'All schools and staff';
  const match = AUDIENCES.find((audience) => audience.value === value);
  if (match) return match.label;
  return String(value).replace(/_/g, ' ');
}

function PublishModal({ open, onClose, onPublished, isAcademy }) {
  const toast = useToast();
  const [form, setForm] = useState({ title: '', body: '', audience: 'all' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({ title: '', body: '', audience: 'all' });
    setErrors({});
  }, [open]);

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.title.trim()) nextErrors.title = 'Give your announcement a title.';
    if (!form.body.trim()) nextErrors.body = 'Write the announcement message.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      await api.comms.createAnnouncement({
        title: form.title,
        body: form.body,
        audience: isAcademy ? 'all' : form.audience,
      });
      toast('Announcement published.');
      onPublished?.();
      onClose();
    } catch (err) {
      toast(err.message || 'The announcement could not be published.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Publish announcement"
      description="Announcements appear in the recipient's CIRCA workspace and by email."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving}>
            <Send className="h-4 w-4" /> Publish
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" htmlFor="title" required error={errors.title}>
          <Input
            id="title"
            value={form.title}
            onChange={(event) => {
              setForm((current) => ({ ...current, title: event.target.value }));
              if (errors.title) setErrors((current) => ({ ...current, title: undefined }));
            }}
            placeholder="e.g. Sports day moved to Friday"
          />
        </Field>

        <Field label="Message" htmlFor="body" required error={errors.body}>
          <Textarea
            id="body"
            rows={6}
            value={form.body}
            onChange={(event) => {
              setForm((current) => ({ ...current, body: event.target.value }));
              if (errors.body) setErrors((current) => ({ ...current, body: undefined }));
            }}
            placeholder="What do people need to know?"
          />
        </Field>

        <Field
          label="Audience"
          htmlFor="audience"
          hint={isAcademy ? 'Platform announcements are delivered to every school on CIRCA.' : 'Only the selected group will see this announcement.'}
        >
          <Select
            id="audience"
            value={isAcademy ? 'all' : form.audience}
            onChange={(event) => setForm((current) => ({ ...current, audience: event.target.value }))}
            disabled={isAcademy}
          >
            {isAcademy ? (
              <option value="all">All schools and staff</option>
            ) : (
              AUDIENCES.map((audience) => (
                <option key={audience.value} value={audience.value}>
                  {audience.label}
                </option>
              ))
            )}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

export default function Announcements() {
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [composing, setComposing] = useState(false);

  const isAcademy = user?.portal === 'academy';
  // School staff need the announcements.manage permission; the Academy owner can
  // publish platform-wide notices (the API always sends those to every school).
  const canManage = can(user, 'announcements.manage') || Boolean(user?.is_academy_owner);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.comms.announcements();
      setAnnouncements(data?.announcements || []);
    } catch (err) {
      setError(err.message || 'Announcements could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        eyebrow="Communication"
        title="Announcements"
        subtitle="School-wide notices and updates that apply to you."
        actions={
          <>
            <Button variant="secondary" onClick={load} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
            {canManage && (
              <Button onClick={() => setComposing(true)}>
                <PenSquare className="h-4 w-4" /> Publish announcement
              </Button>
            )}
          </>
        }
      />

      {loading ? (
        <Card>
          <Loading label="Loading announcements…" />
        </Card>
      ) : error ? (
        <Card>
          <Alert tone="error" title="Could not load announcements">
            {error}
          </Alert>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </div>
        </Card>
      ) : announcements.length === 0 ? (
        <Card>
          <EmptyState
            icon={Megaphone}
            title="No announcements yet"
            description={
              canManage
                ? 'Publish a notice to keep staff, teachers and guardians informed.'
                : 'Notices published by your school will appear here.'
            }
            action={
              canManage ? (
                <Button size="sm" onClick={() => setComposing(true)}>
                  <PenSquare className="h-4 w-4" /> Publish announcement
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <ul className="space-y-4">
          {announcements.map((announcement) => (
            <li key={announcement.id}>
              <Card padded={false} className="overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                  <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-800">
                      <Megaphone className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-bold leading-snug text-navy-900">{announcement.title || 'Untitled announcement'}</h2>
                      <p className="mt-0.5 text-[12px] text-slate-500">
                        {[announcement.author_name || 'CIRCA', formatDateTime(announcement.created_at)]
                          .filter(Boolean)
                          .join(' · ')}
                        {announcement.school_name ? ` · ${announcement.school_name}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={AUDIENCE_TONES[announcement.audience] || 'slate'}>
                      <Users className="h-3 w-3" /> {audienceLabel(announcement.audience, isAcademy)}
                    </Badge>
                  </div>
                </div>
                <div className="px-5 py-4">
                  <p className="whitespace-pre-line text-[14px] leading-relaxed text-navy-900">{announcement.body || ''}</p>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {canManage && <PublishModal open={composing} onClose={() => setComposing(false)} onPublished={load} isAcademy={isAcademy} />}
    </div>
  );
}
