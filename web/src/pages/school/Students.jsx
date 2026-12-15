import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileUp, Plus, Search, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { can, useAuth } from '../../lib/auth';
import { formatDate, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  Pagination,
  PageHeader,
  Select,
  StatCard,
  StatusBadge,
  useToast,
} from '../../components/ui';

const PAGE_SIZE = 20;
const STUDENT_STATUSES = ['active', 'inactive', 'graduated', 'transferred'];
const GENDERS = ['male', 'female'];

const emptyForm = {
  student_code: '',
  first_name: '',
  last_name: '',
  gender: '',
  date_of_birth: '',
  classroom_id: '',
  sdms_id: '',
  guardian_name: '',
  guardian_phone: '',
  address: '',
};

export default function Students() {
  const toast = useToast();
  const { user } = useAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [classroomId, setClassroomId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const result = await api.students.list({
        search: search || undefined,
        classroom_id: classroomId || undefined,
        status: status || undefined,
        page,
        limit: PAGE_SIZE,
      });
      setData(result);
    } catch (err) {
      setError(err.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [search, classroomId, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const students = data?.students || [];
  const classrooms = data?.classrooms || [];
  const canManage = Boolean(data?.can_manage);
  const total = data?.total || 0;

  const activeFilters = useMemo(
    () => Boolean(search || classroomId || status),
    [search, classroomId, status]
  );

  const submitAdd = async (event) => {
    event.preventDefault();
    if (!form.student_code.trim() || !form.first_name.trim() || !form.last_name.trim()) {
      toast('Student code, first name and last name are required.', 'error');
      return;
    }
    const body = {
      student_code: form.student_code.trim(),
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      gender: form.gender || undefined,
      date_of_birth: form.date_of_birth || undefined,
      classroom_id: form.classroom_id || undefined,
      sdms_id: form.sdms_id.trim() || undefined,
      guardian_name: form.guardian_name.trim() || undefined,
      guardian_phone: form.guardian_phone.trim() || undefined,
      address: form.address.trim() || undefined,
    };
    try {
      setSaving(true);
      await api.students.create(body);
      toast('Student added.');
      setAddOpen(false);
      setForm(emptyForm);
      setPage(1);
      await load();
    } catch (err) {
      toast(err.message || 'Could not add the student.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="Students"
        subtitle="Search, filter and manage all students enrolled in your school."
        actions={
          <>
            {can(user, 'imports.run') && (
              <Link to="/school/students/import">
                <Button variant="secondary" size="sm">
                  <FileUp className="h-4 w-4" /> Import
                </Button>
              </Link>
            )}
            {canManage && (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" /> Add student
              </Button>
            )}
          </>
        }
      />

      {error && (
        <Alert tone="error" title="Could not load students" className="mb-6" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Total students" value={total} icon={Users} tone="brand" />
        <StatCard label="Classrooms" value={classrooms.length} tone="navy" />
        <StatCard
          label="Active students"
          value={students.filter((s) => s.status === 'active').length}
          hint="On the current page"
          tone="green"
        />
      </div>

      <Card padded={false} className="mb-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search by name or student code…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search students"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <Select
              className="sm:w-48"
              value={classroomId}
              onChange={(e) => {
                setClassroomId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by classroom"
            >
              <option value="">All classrooms</option>
              {classrooms.map((classroom) => (
                <option key={classroom.id} value={classroom.id}>
                  {classroom.name}
                </option>
              ))}
            </Select>
            <Select
              className="sm:w-40"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              {STUDENT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {titleCase(value)}
                </option>
              ))}
            </Select>
            {activeFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchInput('');
                  setSearch('');
                  setClassroomId('');
                  setStatus('');
                  setPage(1);
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <Loading label="Loading students…" />
        ) : students.length === 0 ? (
          <EmptyState
            icon={Users}
            title={activeFilters ? 'No matching students' : 'No students yet'}
            description={
              activeFilters
                ? 'Try adjusting your search or filters to find the student you are looking for.'
                : 'Add your first student or import a spreadsheet to get started.'
            }
            action={
              activeFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                    setClassroomId('');
                    setStatus('');
                    setPage(1);
                  }}
                >
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" /> Add student
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="table-wrap border-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Code</th>
                  <th>SDMS ID</th>
                  <th>Gender</th>
                  <th>Classroom</th>
                  <th>Guardian</th>
                  <th>Status</th>
                  <th>Enrolled</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id}>
                    <td className="font-semibold">
                      <Link to={`/school/students/${student.id}`} className="hover:text-brand-700 hover:underline">
                        {student.first_name} {student.last_name}
                      </Link>
                    </td>
                    <td className="font-mono text-[13px] text-slate-600">{student.student_code || '—'}</td>
                    <td className="text-slate-600">{student.sdms_id || '—'}</td>
                    <td className="text-slate-600">{student.gender ? titleCase(student.gender) : '—'}</td>
                    <td className="text-slate-600">{student.classroom_name || '—'}</td>
                    <td className="text-slate-600">
                      {student.guardian_name || '—'}
                      {student.guardian_phone && (
                        <span className="block text-xs text-slate-400">{student.guardian_phone}</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge value={student.status} />
                    </td>
                    <td className="text-slate-500">{formatDate(student.created_at)}</td>
                    <td className="text-right">
                      <Link
                        to={`/school/students/${student.id}`}
                        className="text-[13px] font-semibold text-brand-700 hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && students.length > 0 && (
          <div className="p-4 pt-0">
            <Pagination page={page} limit={PAGE_SIZE} total={total} onChange={setPage} />
          </div>
        )}
      </Card>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a student"
        description="Enrol a new student in your school."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="add-student-form" loading={saving}>
              Add student
            </Button>
          </>
        }
      >
        <form id="add-student-form" onSubmit={submitAdd} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Student code" required htmlFor="student-code">
              <Input
                id="student-code"
                value={form.student_code}
                onChange={(e) => setForm((f) => ({ ...f, student_code: e.target.value }))}
                placeholder="e.g. STU-0001"
                required
              />
            </Field>
            <Field label="SDMS ID" htmlFor="student-sdms">
              <Input
                id="student-sdms"
                value={form.sdms_id}
                onChange={(e) => setForm((f) => ({ ...f, sdms_id: e.target.value }))}
                placeholder="National student ID (optional)"
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" required htmlFor="student-first-name">
              <Input
                id="student-first-name"
                value={form.first_name}
                onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))}
                required
              />
            </Field>
            <Field label="Last name" required htmlFor="student-last-name">
              <Input
                id="student-last-name"
                value={form.last_name}
                onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))}
                required
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gender" htmlFor="student-gender">
              <Select
                id="student-gender"
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
              >
                <option value="">Not specified</option>
                {GENDERS.map((gender) => (
                  <option key={gender} value={gender}>
                    {titleCase(gender)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date of birth" htmlFor="student-dob">
              <Input
                id="student-dob"
                type="date"
                value={form.date_of_birth}
                onChange={(e) => setForm((f) => ({ ...f, date_of_birth: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Classroom" htmlFor="student-classroom">
            <Select
              id="student-classroom"
              value={form.classroom_id}
              onChange={(e) => setForm((f) => ({ ...f, classroom_id: e.target.value }))}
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
            <Field label="Guardian name" htmlFor="student-guardian-name">
              <Input
                id="student-guardian-name"
                value={form.guardian_name}
                onChange={(e) => setForm((f) => ({ ...f, guardian_name: e.target.value }))}
                placeholder="e.g. Jean Nkurunziza"
              />
            </Field>
            <Field label="Guardian phone" htmlFor="student-guardian-phone">
              <Input
                id="student-guardian-phone"
                value={form.guardian_phone}
                onChange={(e) => setForm((f) => ({ ...f, guardian_phone: e.target.value }))}
                placeholder="e.g. +250 7..."
              />
            </Field>
          </div>
          <Field label="Address" htmlFor="student-address">
            <Input
              id="student-address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="Home address (optional)"
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
