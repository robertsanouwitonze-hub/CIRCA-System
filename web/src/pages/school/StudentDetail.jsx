import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarCheck,
  Copy,
  GraduationCap,
  MailPlus,
  Pencil,
  ShieldAlert,
  ShieldQuestion,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  useToast,
} from '../../components/ui';

const STUDENT_STATUSES = ['active', 'inactive', 'graduated', 'transferred'];
const GENDERS = ['male', 'female'];
const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'];

function toForm(student) {
  return {
    student_code: student?.student_code || '',
    first_name: student?.first_name || '',
    last_name: student?.last_name || '',
    gender: student?.gender || '',
    date_of_birth: student?.date_of_birth ? String(student.date_of_birth).slice(0, 10) : '',
    classroom_id: student?.classroom_id || '',
    sdms_id: student?.sdms_id || '',
    guardian_name: student?.guardian_name || '',
    guardian_phone: student?.guardian_phone || '',
    address: student?.address || '',
  };
}

function deliveryStatus(delivery) {
  if (!delivery) return '';
  if (typeof delivery === 'string') return delivery;
  return delivery.status || '';
}

function scalarColumns(rows) {
  const keys = new Set();
  rows.forEach((row) => {
    if (!row || typeof row !== 'object') return;
    Object.entries(row).forEach(([key, value]) => {
      if (['id', 'student_id', 'created_at', 'updated_at'].includes(key)) return;
      if (value === null || value === undefined) return;
      if (typeof value === 'object') return;
      keys.add(key);
    });
  });
  return Array.from(keys);
}

function formatCell(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const asString = String(value);
  const asDate = new Date(asString);
  if (!Number.isNaN(asDate.getTime()) && /^\d{4}-\d{2}-\d{2}/.test(asString)) {
    return formatDateTime(asString);
  }
  return asString;
}

export default function StudentDetail() {
  const { id } = useParams();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [classrooms, setClassrooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState(toForm(null));
  const [editBusy, setEditBusy] = useState(false);

  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const [guardianOpen, setGuardianOpen] = useState(false);
  const [guardianForm, setGuardianForm] = useState({ email: '', full_name: '', relationship: '' });
  const [guardianBusy, setGuardianBusy] = useState(false);
  const [guardianResult, setGuardianResult] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setNotFound(false);
      const [detail, classroomPage] = await Promise.all([
        api.students.get(id),
        api.students.list({ page: 1, limit: 1 }).catch(() => null),
      ]);
      setData(detail);
      setClassrooms(classroomPage?.classrooms || []);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      setError(err.message || 'Failed to load the student.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const student = data?.student || null;
  const attendanceRows = data?.recent_attendance || data?.attendance || [];
  const academics = data?.academics || [];
  const permissions = data?.permissions || [];
  const guardians = data?.guardians || [];
  const healthRecord = data?.health_record || null;
  const healthVisits = data?.health_visits || null;
  const discipline = data?.discipline || null;

  const attendanceSummary = useMemo(() => {
    const summary = {};
    attendanceRows.forEach((row) => {
      const status = row?.status || 'unknown';
      summary[status] = (summary[status] || 0) + 1;
    });
    const total = Object.values(summary).reduce((sum, c) => sum + c, 0);
    return { summary, total };
  }, [attendanceRows]);

  const openEdit = () => {
    setEditForm(toForm(student));
    setEditOpen(true);
  };

  const submitEdit = async (event) => {
    event.preventDefault();
    if (!editForm.student_code.trim() || !editForm.first_name.trim() || !editForm.last_name.trim()) {
      toast('Student code, first name and last name are required.', 'error');
      return;
    }
    const body = {
      student_code: editForm.student_code.trim(),
      first_name: editForm.first_name.trim(),
      last_name: editForm.last_name.trim(),
      gender: editForm.gender || null,
      date_of_birth: editForm.date_of_birth || null,
      classroom_id: editForm.classroom_id || null,
      sdms_id: editForm.sdms_id.trim() || null,
      guardian_name: editForm.guardian_name.trim() || null,
      guardian_phone: editForm.guardian_phone.trim() || null,
      address: editForm.address.trim() || null,
    };
    try {
      setEditBusy(true);
      await api.students.update(id, body);
      toast('Student updated.');
      setEditOpen(false);
      await load();
    } catch (err) {
      toast(err.message || 'Could not update the student.', 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const openStatus = () => {
    setNextStatus(student?.status || 'active');
    setStatusOpen(true);
  };

  const submitStatus = async () => {
    if (!nextStatus) return;
    try {
      setStatusBusy(true);
      await api.students.setStatus(id, { status: nextStatus });
      toast(`Status changed to ${titleCase(nextStatus)}.`);
      setStatusOpen(false);
      await load();
    } catch (err) {
      toast(err.message || 'Could not change the status.', 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  const openGuardian = () => {
    setGuardianForm({ email: '', full_name: '', relationship: '' });
    setGuardianResult(null);
    setGuardianOpen(true);
  };

  const submitGuardian = async (event) => {
    event.preventDefault();
    if (!guardianForm.email.trim() || !guardianForm.full_name.trim()) {
      toast('Email and full name are required.', 'error');
      return;
    }
    try {
      setGuardianBusy(true);
      const result = await api.students.addGuardian(id, {
        email: guardianForm.email.trim(),
        full_name: guardianForm.full_name.trim(),
        relationship: guardianForm.relationship.trim() || undefined,
      });
      setGuardianResult(result || {});
      toast('Guardian added.');
      await load();
    } catch (err) {
      toast(err.message || 'Could not add the guardian.', 'error');
    } finally {
      setGuardianBusy(false);
    }
  };

  const copyLink = async (link) => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast('Activation link copied to clipboard.');
    } catch {
      toast('Could not copy the link. Select and copy it manually.', 'error');
    }
  };

  if (loading) return <Loading label="Loading student…" />;

  if (notFound || (!student && !error)) {
    return (
      <EmptyState
        icon={Users}
        title="Student not found"
        description="This student may have been removed or you may not have access."
        action={
          <Link to="/school/students">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to students
            </Button>
          </Link>
        }
      />
    );
  }

  if (error && !student) {
    return (
      <Alert tone="error" title="Could not load the student">
        {error}
      </Alert>
    );
  }

  const academicColumns = scalarColumns(academics);
  const hasHealth = Boolean(healthRecord) || Array.isArray(healthVisits);
  const hasDiscipline = Array.isArray(discipline) && discipline.length > 0;

  return (
    <div>
      <PageHeader
        eyebrow="Students"
        title={`${student.first_name || ''} ${student.last_name || ''}`.trim() || 'Student'}
        subtitle={`Code ${student.student_code || '—'} · ${student.classroom_name || 'No classroom'}`}
        actions={
          <>
            <Link to="/school/students">
              <Button variant="secondary" size="sm">
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
            </Link>
            <Button variant="secondary" size="sm" onClick={openStatus}>
              Change status
            </Button>
            <Button size="sm" onClick={openEdit}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          </>
        }
      />

      {error && (
        <Alert tone="warning" title="Some data may be out of date" className="mb-6">
          {error}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Profile" className="lg:col-span-1">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-lg font-bold text-navy-900">
                {student.first_name} {student.last_name}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge value={student.status} />
                {student.gender && <span className="text-xs text-slate-500">{titleCase(student.gender)}</span>}
              </div>
            </div>
          </div>
          <dl className="mt-4 space-y-3 text-sm">
            {[
              ['Student code', student.student_code],
              ['SDMS ID', student.sdms_id],
              ['Classroom', student.classroom_name],
              ['Date of birth', student.date_of_birth ? formatDate(student.date_of_birth) : null],
              ['Guardian', student.guardian_name],
              ['Guardian phone', student.guardian_phone],
              ['Address', student.address],
              ['Enrolled', student.created_at ? formatDate(student.created_at) : null],
            ].map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">{label}</dt>
                <dd className="text-right font-medium text-navy-900">{value || '—'}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card title="Attendance summary" subtitle="Counts of recorded attendance by status">
            {attendanceSummary.total === 0 ? (
              <EmptyState
                icon={CalendarCheck}
                title="No attendance recorded"
                description="Attendance entries for this student will appear here once recorded."
              />
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                <div className="card p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total records</p>
                  <p className="mt-1 text-2xl font-extrabold text-navy-900">{attendanceSummary.total}</p>
                </div>
                {ATTENDANCE_STATUSES.map((status) => (
                  <div key={status} className="card p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {titleCase(status)}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-navy-900">{attendanceSummary.summary[status] || 0}</p>
                  </div>
                ))}
                {Object.keys(attendanceSummary.summary)
                  .filter((status) => !ATTENDANCE_STATUSES.includes(status))
                  .map((status) => (
                    <div key={status} className="card p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {titleCase(status)}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-navy-900">
                        {attendanceSummary.summary[status] || 0}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </Card>

          <Card title="Guardians" subtitle="Parent accounts linked to this student" padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <p className="text-[13px] text-slate-500">{guardians.length} linked guardian(s)</p>
              <Button variant="secondary" size="sm" onClick={openGuardian}>
                <UserPlus className="h-3.5 w-3.5" /> Add guardian
              </Button>
            </div>
            {guardians.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No guardians linked"
                description="Add a guardian so they can follow this student's progress."
              />
            ) : (
              <div className="table-wrap border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Relationship</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {guardians.map((guardian) => (
                      <tr key={guardian.id || guardian.email}>
                        <td className="font-semibold">{guardian.full_name || '—'}</td>
                        <td className="text-slate-600">{guardian.email || '—'}</td>
                        <td className="text-slate-600">
                          {guardian.relationship ? titleCase(guardian.relationship) : '—'}
                        </td>
                        <td>
                          <StatusBadge value={guardian.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Permissions" subtitle="Permission slips and requests for this student" padded={false}>
            {permissions.length === 0 ? (
              <EmptyState
                icon={ShieldQuestion}
                title="No permissions"
                description="Permission requests for this student will be listed here."
              />
            ) : (
              <div className="table-wrap border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Reason</th>
                      <th>Dates</th>
                      <th>Status</th>
                      <th>Requested</th>
                    </tr>
                  </thead>
                  <tbody>
                    {permissions.map((permission) => (
                      <tr key={permission.id}>
                        <td className="font-semibold">{titleCase(permission.type)}</td>
                        <td className="max-w-xs text-slate-600">
                          <span className="line-clamp-2">{permission.reason || '—'}</span>
                        </td>
                        <td className="whitespace-nowrap text-slate-600">
                          {formatDate(permission.start_date)}
                          {permission.end_date ? ` – ${formatDate(permission.end_date)}` : ''}
                        </td>
                        <td>
                          <StatusBadge value={permission.status} />
                        </td>
                        <td className="whitespace-nowrap text-slate-500">{formatDate(permission.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Academics" subtitle="Assessments and academic results" padded={false}>
            {academics.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="No academic records"
                description="Assessments and results will appear here once recorded."
              />
            ) : (
              <div className="table-wrap border-0">
                <table className="table">
                  <thead>
                    <tr>
                      {academicColumns.map((column) => (
                        <th key={column}>{titleCase(column)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {academics.map((row, index) => (
                      <tr key={row?.id || index}>
                        {academicColumns.map((column) => (
                          <td key={column}>{formatCell(row?.[column])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {hasHealth && (
            <Card title="Health" subtitle="Health record and nurse visits" padded={false}>
              {healthRecord && (
                <dl className="grid gap-3 p-5 text-sm sm:grid-cols-2">
                  {Object.entries(healthRecord)
                    .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
                    .map(([key, value]) => (
                      <div key={key} className="flex items-start justify-between gap-3">
                        <dt className="text-slate-500">{titleCase(key)}</dt>
                        <dd className="text-right font-medium text-navy-900">{formatCell(value)}</dd>
                      </div>
                    ))}
                </dl>
              )}
              {Array.isArray(healthVisits) && healthVisits.length > 0 && (
                <div className="table-wrap border-0 border-t border-slate-100">
                  <table className="table">
                    <thead>
                      <tr>
                        {scalarColumns(healthVisits).map((column) => (
                          <th key={column}>{titleCase(column)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {healthVisits.map((visit, index) => (
                        <tr key={visit?.id || index}>
                          {scalarColumns(healthVisits).map((column) => (
                            <td key={column}>{formatCell(visit?.[column])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {hasDiscipline && (
            <Card title="Discipline" subtitle="Discipline records for this student" padded={false}>
              <div className="table-wrap border-0">
                <table className="table">
                  <thead>
                    <tr>
                      {scalarColumns(discipline).map((column) => (
                        <th key={column}>{titleCase(column)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {discipline.map((record, index) => (
                      <tr key={record?.id || index}>
                        {scalarColumns(discipline).map((column) => (
                          <td key={column}>{formatCell(record?.[column])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {!hasHealth && !hasDiscipline && (
            <Alert tone="info" title="Restricted records">
              <span className="inline-flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                Health and discipline records are only visible to authorised staff. If none are shown, either none
                exist for this student or you do not have permission to view them.
              </span>
            </Alert>
          )}
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit student"
        description="Update the student's details."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)} disabled={editBusy}>
              Cancel
            </Button>
            <Button type="submit" form="edit-student-form" loading={editBusy}>
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-student-form" onSubmit={submitEdit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Student code" required htmlFor="edit-code">
              <Input
                id="edit-code"
                value={editForm.student_code}
                onChange={(e) => setEditForm((f) => ({ ...f, student_code: e.target.value }))}
                required
              />
            </Field>
            <Field label="SDMS ID" htmlFor="edit-sdms">
              <Input
                id="edit-sdms"
                value={editForm.sdms_id}
                onChange={(e) => setEditForm((f) => ({ ...f, sdms_id: e.target.value }))}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" required htmlFor="edit-first-name">
              <Input
                id="edit-first-name"
                value={editForm.first_name}
                onChange={(e) => setEditForm((f) => ({ ...f, first_name: e.target.value }))}
                required
              />
            </Field>
            <Field label="Last name" required htmlFor="edit-last-name">
              <Input
                id="edit-last-name"
                value={editForm.last_name}
                onChange={(e) => setEditForm((f) => ({ ...f, last_name: e.target.value }))}
                required
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gender" htmlFor="edit-gender">
              <Select
                id="edit-gender"
                value={editForm.gender}
                onChange={(e) => setEditForm((f) => ({ ...f, gender: e.target.value }))}
              >
                <option value="">Not specified</option>
                {GENDERS.map((gender) => (
                  <option key={gender} value={gender}>
                    {titleCase(gender)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date of birth" htmlFor="edit-dob">
              <Input
                id="edit-dob"
                type="date"
                value={editForm.date_of_birth}
                onChange={(e) => setEditForm((f) => ({ ...f, date_of_birth: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Classroom" htmlFor="edit-classroom">
            <Select
              id="edit-classroom"
              value={editForm.classroom_id}
              onChange={(e) => setEditForm((f) => ({ ...f, classroom_id: e.target.value }))}
            >
              <option value="">Unassigned</option>
              {classrooms.map((classroom) => (
                <option key={classroom.id} value={classroom.id}>
                  {classroom.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Guardian name" htmlFor="edit-guardian-name">
              <Input
                id="edit-guardian-name"
                value={editForm.guardian_name}
                onChange={(e) => setEditForm((f) => ({ ...f, guardian_name: e.target.value }))}
              />
            </Field>
            <Field label="Guardian phone" htmlFor="edit-guardian-phone">
              <Input
                id="edit-guardian-phone"
                value={editForm.guardian_phone}
                onChange={(e) => setEditForm((f) => ({ ...f, guardian_phone: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Address" htmlFor="edit-address">
            <Input
              id="edit-address"
              value={editForm.address}
              onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
            />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        onConfirm={submitStatus}
        title="Change student status"
        description={
          nextStatus && nextStatus !== 'active'
            ? `This will mark the student as ${titleCase(nextStatus)}. They may no longer appear in active lists.`
            : undefined
        }
        confirmLabel={nextStatus ? `Set ${titleCase(nextStatus)}` : 'Update'}
        tone={nextStatus === 'active' ? 'primary' : 'danger'}
        busy={statusBusy}
      >
        <Field label="Status" htmlFor="next-status">
          <Select id="next-status" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
            {STUDENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {titleCase(status)}
              </option>
            ))}
          </Select>
        </Field>
      </ConfirmDialog>

      <Modal
        open={guardianOpen}
        onClose={() => setGuardianOpen(false)}
        title={guardianResult ? 'Guardian added' : 'Add a guardian'}
        description={
          guardianResult
            ? 'Share the activation link below so the guardian can set up their account.'
            : 'Link a parent account to this student.'
        }
        footer={
          guardianResult ? (
            <Button variant="secondary" onClick={() => setGuardianOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setGuardianOpen(false)} disabled={guardianBusy}>
                Cancel
              </Button>
              <Button type="submit" form="guardian-form" loading={guardianBusy}>
                Add guardian
              </Button>
            </>
          )
        }
      >
        {guardianResult ? (
          <div className="space-y-4">
            {deliveryStatus(guardianResult.email_delivery) &&
              deliveryStatus(guardianResult.email_delivery) !== 'delivered' && (
                <Alert tone="warning" title="Email not delivered">
                  The invitation email could not be delivered
                  {guardianResult.email_delivery?.reason ? ` (${guardianResult.email_delivery.reason})` : ''}. Please
                  share the activation link below with the guardian directly.
                </Alert>
              )}
            <Field label="Email delivery">
              <StatusBadge
                value={deliveryStatus(guardianResult.email_delivery) || guardianResult.email_delivery || 'unknown'}
              />
            </Field>
            <Field label="Activation link" hint="The guardian must open this link to set their password.">
              <div className="flex items-start gap-2">
                <code className="flex-1 break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] text-navy-800">
                  {guardianResult.activation_link || 'No link was returned.'}
                </code>
                {guardianResult.activation_link && (
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    onClick={() => copyLink(guardianResult.activation_link)}
                  >
                    <Copy className="h-4 w-4" /> Copy
                  </Button>
                )}
              </div>
            </Field>
          </div>
        ) : (
          <form id="guardian-form" onSubmit={submitGuardian} className="space-y-4">
            <Field label="Full name" required htmlFor="guardian-full-name">
              <Input
                id="guardian-full-name"
                value={guardianForm.full_name}
                onChange={(e) => setGuardianForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="e.g. Jeanne Mukamana"
                required
              />
            </Field>
            <Field label="Email" required htmlFor="guardian-email">
              <Input
                id="guardian-email"
                type="email"
                value={guardianForm.email}
                onChange={(e) => setGuardianForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="guardian@example.com"
                required
              />
            </Field>
            <Field label="Relationship" htmlFor="guardian-relationship">
              <Input
                id="guardian-relationship"
                value={guardianForm.relationship}
                onChange={(e) => setGuardianForm((f) => ({ ...f, relationship: e.target.value }))}
                placeholder="e.g. Mother, Father, Uncle…"
              />
            </Field>
          </form>
        )}
      </Modal>

      {student.status !== 'active' && (
        <Alert tone="info" title="Student is not active" className="mt-6">
          <span className="inline-flex items-center gap-2">
            <MailPlus className="h-4 w-4" />
            This student is currently marked as {titleCase(student.status)}. Use “Change status” above to reactivate
            them if needed.
          </span>
        </Alert>
      )}
    </div>
  );
}
