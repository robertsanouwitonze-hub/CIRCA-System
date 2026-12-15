import { useCallback, useEffect, useState } from 'react';
import { Building2, Info, Save, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Loading,
  PageHeader,
  StatCard,
  StatusBadge,
  useToast,
} from '../../components/ui';

export default function Profile() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const result = await api.school.profile();
      setData(result);
      const school = result?.school || {};
      setForm({
        name: school.name || '',
        email: school.email || '',
        phone: school.phone || '',
        district: school.district || '',
        sector: school.sector || '',
        address: school.address || '',
      });
    } catch (err) {
      setError(err.message || 'Failed to load the school profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const school = data?.school || null;
  const counts = data?.counts || {};

  const submit = async (event) => {
    event.preventDefault();
    if (!form) return;
    if (!form.name.trim()) {
      toast('The school name is required.', 'error');
      return;
    }
    try {
      setSaving(true);
      await api.school.updateProfile({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        district: form.district.trim(),
        sector: form.sector.trim(),
        address: form.address.trim(),
      });
      toast('School profile updated.');
      await load();
    } catch (err) {
      toast(err.message || 'Could not update the school profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading label="Loading school profile…" />;

  if (error && !school) {
    return (
      <Alert tone="error" title="Could not load the school profile">
        {error}
      </Alert>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="School profile"
        subtitle="Your school's official details registered with CIRCA Academy."
      />

      {error && (
        <Alert tone="warning" title="Some data may be out of date" className="mb-6" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Status" value={titleCase(school?.status)} icon={Building2} tone="brand" />
        <StatCard label="Students" value={counts.students} icon={Users} tone="navy" />
        <StatCard label="Staff" value={counts.staff} icon={Users} tone="green" />
        <StatCard label="Classrooms" value={counts.classrooms} icon={Building2} tone="brand" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Editable details" subtitle="Update your school's contact and location information" className="lg:col-span-2">
          {form && (
            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="School name" required htmlFor="school-name">
                  <Input
                    id="school-name"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    required
                  />
                </Field>
                <Field label="Email" htmlFor="school-email" hint="Official contact email for the school.">
                  <Input
                    id="school-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone" htmlFor="school-phone">
                  <Input
                    id="school-phone"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="e.g. +250 7..."
                  />
                </Field>
                <Field label="District" htmlFor="school-district">
                  <Input
                    id="school-district"
                    value={form.district}
                    onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Sector" htmlFor="school-sector">
                  <Input
                    id="school-sector"
                    value={form.sector}
                    onChange={(e) => setForm((f) => ({ ...f, sector: e.target.value }))}
                  />
                </Field>
                <Field label="Address" htmlFor="school-address">
                  <Input
                    id="school-address"
                    value={form.address}
                    onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" /> Save changes
                </Button>
              </div>
            </form>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Registration">
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">Status</dt>
                <dd>
                  <StatusBadge value={school?.status} />
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">Registered on</dt>
                <dd className="font-medium text-navy-900">{school?.created_at ? formatDate(school.created_at) : '—'}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">Last updated</dt>
                <dd className="font-medium text-navy-900">{school?.updated_at ? formatDate(school.updated_at) : '—'}</dd>
              </div>
            </dl>
          </Card>

          <Alert tone="info" title="Status changes">
            <span className="inline-flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              School status changes (activation, suspension, archiving) are managed by CIRCA Academy. Contact the
              academy if your school status needs to be reviewed.
            </span>
          </Alert>
        </div>
      </div>
    </div>
  );
}
