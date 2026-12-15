import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  FileWarning,
  Gavel,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime, titleCase } from '../../lib/format';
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
  StatusBadge,
  Tabs,
  Textarea,
  cn,
  useToast,
} from '../../components/ui';

const SEVERITIES = ['minor', 'moderate', 'serious'];

function pad(value) {
  return String(value).padStart(2, '0');
}

function localDateTimeNow() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

function fullName(row) {
  if (!row) return 'Student';
  return [row.first_name, row.last_name].filter(Boolean).join(' ') || 'Student';
}

function ConfidentialityBanner() {
  return (
    <Alert tone="warning" title="Restricted discipline information" className="mb-5">
      <p className="text-[13px] leading-relaxed">
        Discipline records are restricted to authorized discipline staff and the school owner. Opening a record, adding
        an action or changing its status is written to the school audit trail with your name, role and the time of
        access. Handle this information professionally and never share it outside the authorized team.
      </p>
    </Alert>
  );
}

function StudentPicker({ studentId, onChange, students, query, onQueryChange, searching, onSearch }) {
  return (
    <div className="space-y-2">
      <Field label="Find student" htmlFor="student_search">
        <div className="flex gap-2">
          <Input
            id="student_search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onSearch();
              }
            }}
            placeholder="Search by name, student ID or SDMS"
          />
          <Button type="button" variant="secondary" onClick={onSearch} loading={searching}>
            <Search className="h-4 w-4" />
          </Button>
        </div>
      </Field>
      <Field
        label="Student"
        htmlFor="student_id"
        required
        hint={students.length ? `${students.length} matching student${students.length === 1 ? '' : 's'}` : 'Search to load students.'}
      >
        <Select id="student_id" value={studentId} onChange={(event) => onChange(event.target.value)}>
          <option value="">{students.length ? 'Select a student' : 'No students loaded yet'}</option>
          {students.map((student) => (
            <option key={student.id} value={student.id}>
              {[fullName(student), student.student_code, student.classroom_name].filter(Boolean).join(' · ')}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

function RecordIncidentModal({ open, onClose, onCreated }) {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [students, setStudents] = useState([]);
  const [searching, setSearching] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [form, setForm] = useState({
    category: '',
    severity: 'minor',
    occurred_at: localDateTimeNow(),
    description: '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const skipDebounce = useRef(true);

  const runSearch = useCallback(async (value) => {
    setSearching(true);
    try {
      const data = await api.students.list({ search: value?.trim() || undefined, limit: 50 });
      setStudents(data?.students || []);
    } catch (err) {
      toast(err.message || 'Students could not be loaded.', 'error');
    } finally {
      setSearching(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!open) return undefined;
    skipDebounce.current = true;
    setQuery('');
    setStudents([]);
    setStudentId('');
    setForm({ category: '', severity: 'minor', occurred_at: localDateTimeNow(), description: '' });
    setErrors({});
    runSearch('');
    return undefined;
  }, [open, runSearch]);

  useEffect(() => {
    if (!open) return undefined;
    if (skipDebounce.current) {
      skipDebounce.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      runSearch(query);
    }, 350);
    return () => clearTimeout(timer);
  }, [query, open, runSearch]);

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!studentId) nextErrors.student = 'Select the student involved.';
    if (!form.category.trim()) nextErrors.category = 'Enter an incident category.';
    if (!form.description.trim()) nextErrors.description = 'Describe what happened.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      await api.welfare.createDiscipline({
        student_id: studentId,
        category: form.category,
        description: form.description,
        severity: form.severity,
        occurred_at: form.occurred_at || null,
      });
      toast('Incident recorded.');
      onCreated?.();
      onClose();
    } catch (err) {
      toast(err.message || 'The incident could not be recorded.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record incident"
      description="Log a discipline incident for a student. Only authorized staff can see this record."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving}>
            <Plus className="h-4 w-4" /> Record incident
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <StudentPicker
          studentId={studentId}
          onChange={(value) => {
            setStudentId(value);
            if (errors.student) setErrors((current) => ({ ...current, student: undefined }));
          }}
          students={students}
          query={query}
          onQueryChange={setQuery}
          searching={searching}
          onSearch={() => runSearch(query)}
        />
        {errors.student && <p className="-mt-2 text-xs font-medium text-red-600">{errors.student}</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="category" required error={errors.category}>
            <Input
              id="category"
              value={form.category}
              onChange={(event) => {
                setForm((current) => ({ ...current, category: event.target.value }));
                if (errors.category) setErrors((current) => ({ ...current, category: undefined }));
              }}
              placeholder="e.g. Lateness, Uniform, Bullying"
            />
          </Field>
          <Field label="Severity" htmlFor="severity">
            <Select
              id="severity"
              value={form.severity}
              onChange={(event) => setForm((current) => ({ ...current, severity: event.target.value }))}
            >
              {SEVERITIES.map((severity) => (
                <option key={severity} value={severity}>
                  {titleCase(severity)}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="When did it happen?" htmlFor="occurred_at">
          <Input
            id="occurred_at"
            type="datetime-local"
            value={form.occurred_at}
            onChange={(event) => setForm((current) => ({ ...current, occurred_at: event.target.value }))}
          />
        </Field>

        <Field label="What happened?" htmlFor="description" required error={errors.description}>
          <Textarea
            id="description"
            rows={5}
            value={form.description}
            onChange={(event) => {
              setForm((current) => ({ ...current, description: event.target.value }));
              if (errors.description) setErrors((current) => ({ ...current, description: undefined }));
            }}
            placeholder="Facts only: what happened, where, who was involved and any witnesses."
          />
        </Field>
      </form>
    </Modal>
  );
}

function DisciplineDetailModal({ recordId, onClose, onChanged }) {
  const toast = useToast();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toggling, setToggling] = useState(false);
  const [form, setForm] = useState({ action: '', notes: '', follow_up_date: '', resolve: false });
  const [actionError, setActionError] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!recordId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.welfare.disciplineRecord(recordId);
      setDetail(data);
    } catch (err) {
      setError(err.message || 'This discipline record could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [recordId]);

  useEffect(() => {
    load();
  }, [load]);

  const record = detail?.record;
  const actions = detail?.actions || [];
  const isResolved = record?.status === 'resolved';

  const toggleStatus = async () => {
    if (!record) return;
    setToggling(true);
    try {
      await api.welfare.setDisciplineStatus(record.id, { status: isResolved ? 'open' : 'resolved' });
      toast(isResolved ? 'Record reopened.' : 'Record marked as resolved.');
      await load();
      onChanged?.();
    } catch (err) {
      toast(err.message || 'The status could not be changed.', 'error');
    } finally {
      setToggling(false);
    }
  };

  const addAction = async (event) => {
    event.preventDefault();
    if (!record) return;
    if (!form.action.trim()) {
      setActionError('Describe the action taken.');
      return;
    }
    setActionError(null);
    setSaving(true);
    try {
      await api.welfare.addDisciplineAction(record.id, {
        action: form.action,
        notes: form.notes,
        follow_up_date: form.follow_up_date || null,
        resolve: form.resolve === true,
      });
      toast('Action recorded.');
      setForm({ action: '', notes: '', follow_up_date: '', resolve: false });
      await load();
      onChanged?.();
    } catch (err) {
      toast(err.message || 'The action could not be recorded.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(recordId)}
      onClose={onClose}
      size="xl"
      title={record ? fullName(record) : 'Discipline record'}
      description={
        record ? [record.student_code, record.category, formatDateTime(record.occurred_at)].filter(Boolean).join(' · ') : 'Loading record…'
      }
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <Alert tone="warning" title="Restricted" className="mb-4">
        <p className="text-[12px] leading-relaxed">Your access to this discipline record has been logged in the audit trail.</p>
      </Alert>

      {loading ? (
        <Loading label="Opening discipline record…" />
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
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={record?.status} />
              <Badge tone={record?.severity === 'serious' ? 'red' : record?.severity === 'moderate' ? 'amber' : 'slate'}>
                {record?.severity ? titleCase(record.severity) : 'Minor'}
              </Badge>
              <Badge tone="blue">{record?.category || 'Uncategorised'}</Badge>
              <span className="text-[12px] text-slate-500">Reported {formatDateTime(record?.created_at)}</span>
            </div>
            <p className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-navy-900">
              {record?.description || 'No description recorded.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <Button variant={isResolved ? 'secondary' : 'primary'} size="sm" onClick={toggleStatus} loading={toggling}>
                {isResolved ? (
                  <>
                    <RotateCcw className="h-4 w-4" /> Reopen record
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" /> Mark resolved
                  </>
                )}
              </Button>
              <span className="text-[12px] text-slate-500">
                {isResolved ? 'This case is closed. Reopen it to keep working on it.' : 'Resolve once the follow-up is complete.'}
              </span>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-slate-500">Actions taken ({actions.length})</h3>
            {actions.length === 0 ? (
              <EmptyState
                icon={Gavel}
                title="No actions recorded yet"
                description="Record the steps taken — a conversation with the student, guardian contact or a detention."
              />
            ) : (
              <ol className="space-y-3">
                {actions.map((action) => (
                  <li key={action.id} className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-[13px] font-bold text-navy-900">{action.action}</p>
                      {action.follow_up_date && <Badge tone="amber">Follow-up {formatDate(action.follow_up_date)}</Badge>}
                    </div>
                    {action.notes && <p className="mt-1.5 whitespace-pre-line text-[13px] text-slate-600">{action.notes}</p>}
                    <p className="mt-2 text-[11px] text-slate-500">
                      {[action.recorded_by_name || 'Staff member', formatDateTime(action.created_at)].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <form onSubmit={addAction} className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <h3 className="mb-3 text-[13px] font-bold uppercase tracking-wide text-slate-500">Add action</h3>
            <div className="space-y-3">
              <Field label="Action taken" htmlFor="action" required error={actionError}>
                <Input
                  id="action"
                  value={form.action}
                  onChange={(event) => {
                    setForm((current) => ({ ...current, action: event.target.value }));
                    if (actionError) setActionError(null);
                  }}
                  placeholder="e.g. Guardian informed by phone, after-school detention"
                />
              </Field>
              <Field label="Notes" htmlFor="action_notes">
                <Textarea
                  id="action_notes"
                  rows={3}
                  value={form.notes}
                  onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                  placeholder="Outcome of the conversation, agreed next steps."
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Follow-up date" htmlFor="follow_up_date">
                  <Input
                    id="follow_up_date"
                    type="date"
                    value={form.follow_up_date}
                    onChange={(event) => setForm((current) => ({ ...current, follow_up_date: event.target.value }))}
                  />
                </Field>
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[13px] text-navy-900 sm:mt-6">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-400"
                    checked={form.resolve}
                    onChange={(event) => setForm((current) => ({ ...current, resolve: event.target.checked }))}
                  />
                  <span>
                    Mark this record as resolved
                    <span className="block text-[11px] text-slate-500">Use when no further follow-up is needed.</span>
                  </span>
                </label>
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <Button type="submit" loading={saving}>
                <Plus className="h-4 w-4" /> Add action
              </Button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}

export default function Discipline() {
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [counts, setCounts] = useState({});
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.welfare
      .discipline({ status, page })
      .then((result) => {
        if (!active) return;
        setData(result);
        setCounts((current) => ({ ...current, [status]: result?.total || 0 }));
      })
      .catch((err) => {
        if (active) setError(err.message || 'Discipline records could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [status, page, reloadKey]);

  const records = data?.records || [];
  const total = data?.total || 0;
  const limit = data?.limit || 20;

  const tabs = useMemo(
    () => [
      { key: 'open', label: 'Open cases', count: counts.open },
      { key: 'resolved', label: 'Resolved', count: counts.resolved },
    ],
    [counts]
  );

  const refresh = () => setReloadKey((key) => key + 1);

  return (
    <div>
      <PageHeader
        eyebrow="Health & welfare"
        title="Discipline records"
        subtitle="Log incidents, track the actions taken and close cases when they are resolved."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
            <Button onClick={() => setCreating(true)}>
              <FileWarning className="h-4 w-4" /> Record incident
            </Button>
          </>
        }
      />

      <ConfidentialityBanner />

      <Tabs
        tabs={tabs}
        active={status}
        onChange={(key) => {
          setStatus(key);
          setPage(1);
        }}
      />

      <Card
        title={status === 'open' ? 'Open discipline cases' : 'Resolved discipline cases'}
        subtitle="Select a row to see the full record, actions taken and follow-up."
        padded={false}
      >
        {loading ? (
          <Loading label="Loading discipline records…" />
        ) : error ? (
          <div className="p-5">
            <Alert tone="error" title="Could not load discipline records">
              {error}
            </Alert>
            <div className="mt-3">
              <Button variant="secondary" size="sm" onClick={refresh}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            </div>
          </div>
        ) : records.length === 0 ? (
          <EmptyState
            icon={status === 'open' ? ClipboardList : CheckCircle2}
            title={status === 'open' ? 'No open discipline cases' : 'No resolved cases yet'}
            description={
              status === 'open'
                ? 'When an incident is recorded it appears here until it is resolved.'
                : 'Resolved cases are kept here for reference and follow-up history.'
            }
            action={
              status === 'open' ? (
                <Button size="sm" onClick={() => setCreating(true)}>
                  <FileWarning className="h-4 w-4" /> Record incident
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
                    <th>Occurred</th>
                    <th>Student</th>
                    <th>Class</th>
                    <th>Category</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((record) => (
                    <tr
                      key={record.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedId(record.id)}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedId(record.id);
                        }
                      }}
                    >
                      <td className="whitespace-nowrap text-slate-600">{formatDateTime(record.occurred_at)}</td>
                      <td>
                        <p className="font-semibold text-navy-900">{fullName(record)}</p>
                        <p className="text-[11px] text-slate-500">{record.student_code || '—'}</p>
                      </td>
                      <td className="text-slate-600">{record.classroom_name || '—'}</td>
                      <td className="text-slate-700">{record.category || '—'}</td>
                      <td>
                        <Badge tone={record.severity === 'serious' ? 'red' : record.severity === 'moderate' ? 'amber' : 'slate'}>
                          {record.severity ? titleCase(record.severity) : 'Minor'}
                        </Badge>
                      </td>
                      <td>
                        <StatusBadge value={record.status} />
                      </td>
                      <td>
                        <Badge tone={record.action_count ? 'blue' : 'slate'}>{Number(record.action_count) || 0}</Badge>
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

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-[12px] text-slate-600">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        <p>
          Discipline records are held under the school safeguarding policy. Share outcomes with guardians and the school
          owner only, and record every conversation you have about a case.
        </p>
      </div>

      {creating && (
        <RecordIncidentModal
          open={creating}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setStatus('open');
            setPage(1);
            refresh();
          }}
        />
      )}

      {selectedId && (
        <DisciplineDetailModal recordId={selectedId} onClose={() => setSelectedId(null)} onChanged={refresh} />
      )}
    </div>
  );
}
