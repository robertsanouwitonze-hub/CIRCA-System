import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarPlus,
  ClipboardList,
  HeartPulse,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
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
  Pagination,
  Select,
  StatCard,
  Tabs,
  Textarea,
  cn,
  useToast,
} from '../../components/ui';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

const EMPTY_RECORD = {
  blood_type: '',
  allergies: '',
  conditions: '',
  medications: '',
  emergency_contact: '',
  notes: '',
};

function pad(value) {
  return String(value).padStart(2, '0');
}

function localDateTimeNow() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

function studentName(student) {
  if (!student) return 'Student';
  return [student.first_name, student.last_name].filter(Boolean).join(' ') || 'Student';
}

function emptyVisitForm() {
  return { visited_at: localDateTimeNow(), reason: '', notes: '', follow_up: '', follow_up_date: '' };
}

function ConfidentialityBanner() {
  return (
    <Alert tone="warning" title="Confidential medical information" className="mb-5">
      <p className="text-[13px] leading-relaxed">
        Only authorized health staff can view these records. Every time a health record is opened it is logged in the
        school audit trail with your name, role and the time of access. Do not share, screenshot or print this
        information, and never leave a record open on a shared screen.
      </p>
    </Alert>
  );
}

function VisitHistory({ visits }) {
  if (!visits || visits.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No health visits recorded"
        description="Visits you add for this student will appear here in reverse chronological order."
      />
    );
  }
  return (
    <ol className="space-y-3">
      {visits.map((visit) => (
        <li key={visit.id} className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-50 text-brand-700">
                <Stethoscope className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13px] font-bold text-navy-900">{visit.reason || 'Health visit'}</p>
                <p className="text-[11px] text-slate-500">{formatDateTime(visit.visited_at)}</p>
              </div>
            </div>
            {visit.follow_up_date && <Badge tone="amber">Follow-up {formatDate(visit.follow_up_date)}</Badge>}
          </div>
          {visit.notes && <p className="mt-2 whitespace-pre-line text-[13px] text-slate-600">{visit.notes}</p>}
          {visit.follow_up && (
            <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
              <span className="font-semibold">Follow-up: </span>
              {visit.follow_up}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function HealthDetailModal({ studentId, onClose, onChanged }) {
  const toast = useToast();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('profile');
  const [form, setForm] = useState(EMPTY_RECORD);
  const [saving, setSaving] = useState(false);
  const [visitForm, setVisitForm] = useState(emptyVisitForm);
  const [visitError, setVisitError] = useState(null);
  const [savingVisit, setSavingVisit] = useState(false);

  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.welfare.healthStudent(studentId);
      setDetail(data);
      const record = data?.record || {};
      setForm({
        blood_type: record.blood_type || '',
        allergies: record.allergies || '',
        conditions: record.conditions || '',
        medications: record.medications || '',
        emergency_contact: record.emergency_contact || '',
        notes: record.notes || '',
      });
    } catch (err) {
      setError(err.message || 'This health record could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    load();
  }, [load]);

  const student = detail?.student;
  const visits = detail?.visits || [];
  const canWrite = Boolean(detail?.can_write);
  const record = detail?.record;

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const saveProfile = async (event) => {
    event.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    try {
      await api.welfare.saveHealthRecord(studentId, {
        blood_type: form.blood_type || null,
        allergies: form.allergies,
        conditions: form.conditions,
        medications: form.medications,
        emergency_contact: form.emergency_contact,
        notes: form.notes,
      });
      toast('Medical profile saved.');
      await load();
      onChanged?.();
    } catch (err) {
      toast(err.message || 'The medical profile could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveVisit = async (event) => {
    event.preventDefault();
    if (!canWrite) return;
    if (!visitForm.reason.trim()) {
      setVisitError('Describe the reason for the health visit.');
      return;
    }
    setVisitError(null);
    setSavingVisit(true);
    try {
      await api.welfare.addHealthVisit(studentId, {
        visited_at: visitForm.visited_at || null,
        reason: visitForm.reason,
        notes: visitForm.notes,
        follow_up: visitForm.follow_up,
        follow_up_date: visitForm.follow_up_date || null,
      });
      toast('Health visit recorded.');
      setVisitForm(emptyVisitForm());
      await load();
      onChanged?.();
      setTab('history');
    } catch (err) {
      toast(err.message || 'The health visit could not be recorded.', 'error');
    } finally {
      setSavingVisit(false);
    }
  };

  const tabs = [
    { key: 'profile', label: 'Medical profile' },
    { key: 'history', label: 'Visit history', count: visits.length },
    ...(canWrite ? [{ key: 'visit', label: 'Add visit' }] : []),
  ];

  return (
    <Modal
      open={Boolean(studentId)}
      onClose={onClose}
      size="xl"
      title={student ? studentName(student) : 'Health record'}
      description={
        student
          ? [student.student_code, student.classroom_name].filter(Boolean).join(' · ')
          : 'Loading student health record…'
      }
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <Alert tone="warning" title="Confidential" className="mb-4">
        <p className="text-[12px] leading-relaxed">
          This is protected medical information. Your access to this record has been logged in the audit trail.
        </p>
      </Alert>

      {loading ? (
        <Loading label="Opening health record…" />
      ) : error ? (
        <div>
          <Alert tone="error" title="Record unavailable">
            {error}
          </Alert>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
            {form.blood_type && <Badge tone="red">Blood {form.blood_type}</Badge>}
            {form.allergies && <Badge tone="amber">Allergies on file</Badge>}
            <Badge tone={visits.length ? 'blue' : 'slate'}>{visits.length} visit{visits.length === 1 ? '' : 's'}</Badge>
            {record?.updated_at && <span className="text-slate-500">Profile updated {formatDateTime(record.updated_at)}</span>}
          </div>

          {!canWrite && (
            <Alert tone="info" title="Read-only access" className="mb-4">
              Your role can view health information but not change it. Ask the health officer or the school owner to
              update this medical profile.
            </Alert>
          )}

          <Tabs tabs={tabs} active={tab} onChange={setTab} />

          {tab === 'profile' && (
            <form onSubmit={saveProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Blood type" htmlFor="blood_type">
                  <Select
                    id="blood_type"
                    value={form.blood_type}
                    onChange={(event) => update('blood_type', event.target.value)}
                    disabled={!canWrite}
                  >
                    <option value="">Not recorded</option>
                    {BLOOD_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Emergency contact" htmlFor="emergency_contact" hint="Name and phone number of who to call first.">
                  <Input
                    id="emergency_contact"
                    value={form.emergency_contact}
                    onChange={(event) => update('emergency_contact', event.target.value)}
                    placeholder="e.g. Mary Banda — 0977 000 000"
                    disabled={!canWrite}
                  />
                </Field>
              </div>

              <Field label="Allergies" htmlFor="allergies" hint="Food, medication or environmental allergies and reactions.">
                <Textarea
                  id="allergies"
                  rows={3}
                  value={form.allergies}
                  onChange={(event) => update('allergies', event.target.value)}
                  placeholder="e.g. Penicillin — rash; peanuts — anaphylaxis"
                  disabled={!canWrite}
                />
              </Field>

              <Field label="Chronic conditions" htmlFor="conditions">
                <Textarea
                  id="conditions"
                  rows={3}
                  value={form.conditions}
                  onChange={(event) => update('conditions', event.target.value)}
                  placeholder="e.g. Asthma, sickle cell trait"
                  disabled={!canWrite}
                />
              </Field>

              <Field label="Regular medication" htmlFor="medications">
                <Textarea
                  id="medications"
                  rows={3}
                  value={form.medications}
                  onChange={(event) => update('medications', event.target.value)}
                  placeholder="e.g. Salbutamol inhaler as needed"
                  disabled={!canWrite}
                />
              </Field>

              <Field label="Notes" htmlFor="notes" hint="Anything else health staff should know at a glance.">
                <Textarea
                  id="notes"
                  rows={3}
                  value={form.notes}
                  onChange={(event) => update('notes', event.target.value)}
                  disabled={!canWrite}
                />
              </Field>

              {canWrite && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <p className="text-[12px] text-slate-500">Changes are saved to the student&apos;s confidential record.</p>
                  <Button type="submit" loading={saving}>
                    <ShieldCheck className="h-4 w-4" /> Save medical profile
                  </Button>
                </div>
              )}
            </form>
          )}

          {tab === 'history' && <VisitHistory visits={visits} />}

          {tab === 'visit' && canWrite && (
            <form onSubmit={saveVisit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Visited at" htmlFor="visited_at">
                  <Input
                    id="visited_at"
                    type="datetime-local"
                    value={visitForm.visited_at}
                    onChange={(event) => setVisitForm((current) => ({ ...current, visited_at: event.target.value }))}
                  />
                </Field>
                <Field label="Follow-up date" htmlFor="follow_up_date">
                  <Input
                    id="follow_up_date"
                    type="date"
                    value={visitForm.follow_up_date}
                    onChange={(event) => setVisitForm((current) => ({ ...current, follow_up_date: event.target.value }))}
                  />
                </Field>
              </div>

              <Field label="Reason for visit" htmlFor="reason" required error={visitError}>
                <Input
                  id="reason"
                  value={visitForm.reason}
                  onChange={(event) => {
                    setVisitForm((current) => ({ ...current, reason: event.target.value }));
                    if (visitError) setVisitError(null);
                  }}
                  placeholder="e.g. Headache after break, dressing change"
                />
              </Field>

              <Field label="Notes" htmlFor="visit_notes" hint="Observations, treatment given, medication issued.">
                <Textarea
                  id="visit_notes"
                  rows={3}
                  value={visitForm.notes}
                  onChange={(event) => setVisitForm((current) => ({ ...current, notes: event.target.value }))}
                />
              </Field>

              <Field label="Follow-up instructions" htmlFor="follow_up">
                <Textarea
                  id="follow_up"
                  rows={2}
                  value={visitForm.follow_up}
                  onChange={(event) => setVisitForm((current) => ({ ...current, follow_up: event.target.value }))}
                  placeholder="e.g. Guardian informed, review in three days"
                />
              </Field>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button type="submit" loading={savingVisit}>
                  <CalendarPlus className="h-4 w-4" /> Record visit
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </Modal>
  );
}

export default function Health() {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.welfare
      .healthStudents({ search: term || undefined, page })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Health records could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [term, page, reloadKey]);

  const students = data?.students || [];
  const total = data?.total || 0;
  const limit = data?.limit || 20;

  const summary = useMemo(() => {
    const allergyAlerts = students.filter((student) => student.allergies && String(student.allergies).trim()).length;
    const visits = students.reduce((sum, student) => sum + (Number(student.visit_count) || 0), 0);
    return { allergyAlerts, visits };
  }, [students]);

  const canWrite = Boolean(data?.can_write);
  const isFiltered = Boolean(term);

  return (
    <div>
      <PageHeader
        eyebrow="Health & welfare"
        title="Health records"
        subtitle="Confidential medical profiles and clinic visits for students in your school."
        actions={
          <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />

      <ConfidentialityBanner />

      {!loading && !error && !canWrite && (
        <Alert tone="info" title="Read-only access" className="mb-5">
          Your role can view health information but not change it. Records are edited by the health officer or the school
          owner.
        </Alert>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard label="Students in view" value={total} hint={isFiltered ? 'Matching your search' : 'Active students'} icon={HeartPulse} />
        <StatCard
          label="Allergy alerts"
          value={summary.allergyAlerts}
          hint="Students on this page with allergies recorded"
          icon={ShieldCheck}
          tone="amber"
        />
        <StatCard label="Clinic visits" value={summary.visits} hint="Logged for students on this page" icon={Activity} tone="green" />
      </div>

      <Card
        title="Student health register"
        subtitle="Select a student to open their confidential health record."
        actions={
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, student ID or SDMS"
              className="pl-9"
              aria-label="Search students"
            />
          </div>
        }
        padded={false}
      >
        {loading ? (
          <Loading label="Loading health register…" />
        ) : error ? (
          <div className="p-5">
            <Alert tone="error" title="Could not load health records">
              {error}
            </Alert>
            <div className="mt-3">
              <Button variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            </div>
          </div>
        ) : students.length === 0 ? (
          <EmptyState
            icon={isFiltered ? Search : ClipboardList}
            title={isFiltered ? 'No students match your search' : 'No students in the health register yet'}
            description={
              isFiltered
                ? 'Try a different name, student ID or SDMS number.'
                : 'Active students appear here automatically once they are enrolled at your school.'
            }
            action={
              isFiltered ? (
                <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Class</th>
                    <th>Blood type</th>
                    <th>Allergies</th>
                    <th>Visits</th>
                    <th>Last visit</th>
                    <th className="text-right">Record</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr
                      key={student.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedId(student.id)}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedId(student.id);
                        }
                      }}
                    >
                      <td>
                        <p className="font-semibold text-navy-900">{studentName(student)}</p>
                        <p className="text-[11px] text-slate-500">
                          {[student.student_code, student.sdms_id].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="text-slate-600">{student.classroom_name || '—'}</td>
                      <td>
                        {student.blood_type ? <Badge tone="red">{student.blood_type}</Badge> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="max-w-[220px]">
                        {student.allergies ? (
                          <span className="line-clamp-2 text-[13px] text-amber-800">{student.allergies}</span>
                        ) : (
                          <span className="text-slate-400">None recorded</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={student.visit_count ? 'blue' : 'slate'}>{Number(student.visit_count) || 0}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{student.last_visit ? formatDate(student.last_visit) : '—'}</td>
                      <td className="text-right">
                        <Button
                          size="sm"
                          variant="subtle"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedId(student.id);
                          }}
                        >
                          <Lock className="h-3.5 w-3.5" /> Open
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-5 pb-2 pt-3">
              <Pagination page={page} limit={limit} total={total} onChange={setPage} />
            </div>
          </>
        )}
      </Card>

      {selectedId && (
        <HealthDetailModal
          studentId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={() => setReloadKey((key) => key + 1)}
        />
      )}
    </div>
  );
}
