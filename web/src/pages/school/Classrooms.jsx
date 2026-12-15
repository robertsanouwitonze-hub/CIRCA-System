import { useCallback, useEffect, useState } from 'react';
import { Building2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { titleCase } from '../../lib/format';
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
  StatCard,
  useToast,
} from '../../components/ui';

const emptyForm = {
  name: '',
  level: '',
  department_id: '',
  teacher_user_id: '',
  capacity: '',
  academic_year: '',
};

export default function Classrooms() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const result = await api.school.classrooms();
      setData(result);
    } catch (err) {
      setError(err.message || 'Failed to load classrooms.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const classrooms = data?.classrooms || [];
  const teachers = data?.teachers || [];
  const departments = data?.departments || [];

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, academic_year: new Date().getFullYear().toString() });
    setModalOpen(true);
  };

  const openEdit = (classroom) => {
    setEditingId(classroom.id);
    setForm({
      name: classroom.name || '',
      level: classroom.level || '',
      department_id: classroom.department_id || '',
      teacher_user_id: classroom.teacher_user_id || '',
      capacity: classroom.capacity ?? '',
      academic_year: classroom.academic_year || '',
    });
    setModalOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast('A classroom name is required.', 'error');
      return;
    }
    const body = {
      name: form.name.trim(),
      level: form.level.trim(),
      department_id: form.department_id || null,
      teacher_user_id: form.teacher_user_id || null,
      capacity: form.capacity === '' ? null : Number(form.capacity),
      academic_year: form.academic_year.trim(),
    };
    try {
      setSaving(true);
      if (editingId) {
        await api.school.updateClassroom(editingId, body);
        toast('Classroom updated.');
      } else {
        await api.school.createClassroom(body);
        toast('Classroom created.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast(err.message || 'Could not save the classroom.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      setDeleteBusy(true);
      await api.school.deleteClassroom(deleting.id);
      toast('Classroom deleted.');
      setDeleting(null);
      await load();
    } catch (err) {
      toast(err.message || 'Could not delete the classroom.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) return <Loading label="Loading classrooms…" />;

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="Classrooms"
        subtitle="Manage the classes in your school, their teachers, capacity and academic year."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New classroom
          </Button>
        }
      />

      {error && (
        <Alert tone="error" title="Could not load classrooms" className="mb-6" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Classrooms" value={classrooms.length} icon={Building2} tone="brand" />
        <StatCard label="Students enrolled" value={classrooms.reduce((sum, c) => sum + (c.student_count || 0), 0)} icon={Users} tone="green" />
        <StatCard
          label="With an assigned teacher"
          value={classrooms.filter((c) => c.teacher_user_id).length}
          icon={Users}
          tone="navy"
        />
      </div>

      <Card title="All classrooms" subtitle="Name, level, department, teacher and enrolment" padded={false}>
        {classrooms.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No classrooms yet"
            description="Create your first classroom to start enrolling students."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" /> New classroom
              </Button>
            }
          />
        ) : (
          <div className="table-wrap border-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Classroom</th>
                  <th>Level</th>
                  <th>Department</th>
                  <th>Teacher</th>
                  <th>Students</th>
                  <th>Capacity</th>
                  <th>Academic year</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {classrooms.map((classroom) => (
                  <tr key={classroom.id}>
                    <td className="font-semibold">{classroom.name || '—'}</td>
                    <td className="text-slate-600">{classroom.level ? titleCase(classroom.level) : '—'}</td>
                    <td className="text-slate-600">{classroom.department_name || '—'}</td>
                    <td className="text-slate-600">{classroom.teacher_name || 'Not assigned'}</td>
                    <td>
                      <span className="font-semibold">{classroom.student_count ?? 0}</span>
                      {classroom.capacity ? (
                        <span className="ml-1 text-xs text-slate-400">/ {classroom.capacity}</span>
                      ) : null}
                    </td>
                    <td className="text-slate-600">{classroom.capacity ?? '—'}</td>
                    <td className="text-slate-600">{classroom.academic_year || '—'}</td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="secondary" size="sm" onClick={() => openEdit(classroom)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => setDeleting(classroom)}>
                          <Trash2 className="h-3.5 w-3.5 text-red-600" /> Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit classroom' : 'New classroom'}
        description={editingId ? 'Update the classroom details below.' : 'Create a class where students will be enrolled.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="classroom-form" loading={saving}>
              {editingId ? 'Save changes' : 'Create classroom'}
            </Button>
          </>
        }
      >
        <form id="classroom-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required htmlFor="classroom-name">
              <Input
                id="classroom-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. P6 A"
                required
              />
            </Field>
            <Field label="Level" htmlFor="classroom-level">
              <Input
                id="classroom-level"
                value={form.level}
                onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}
                placeholder="e.g. Primary 6"
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Department" htmlFor="classroom-department">
              <Select
                id="classroom-department"
                value={form.department_id}
                onChange={(e) => setForm((f) => ({ ...f, department_id: e.target.value }))}
              >
                <option value="">No department</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Teacher" htmlFor="classroom-teacher">
              <Select
                id="classroom-teacher"
                value={form.teacher_user_id}
                onChange={(e) => setForm((f) => ({ ...f, teacher_user_id: e.target.value }))}
              >
                <option value="">Not assigned</option>
                {teachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.full_name}
                    {teacher.role ? ` (${titleCase(teacher.role)})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Capacity" htmlFor="classroom-capacity" hint="Maximum number of students.">
              <Input
                id="classroom-capacity"
                type="number"
                min="0"
                value={form.capacity}
                onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
                placeholder="e.g. 40"
              />
            </Field>
            <Field label="Academic year" htmlFor="classroom-year">
              <Input
                id="classroom-year"
                value={form.academic_year}
                onChange={(e) => setForm((f) => ({ ...f, academic_year: e.target.value }))}
                placeholder="e.g. 2025"
              />
            </Field>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Delete classroom"
        description={
          deleting
            ? `Are you sure you want to delete "${deleting.name}"? It currently has ${deleting.student_count ?? 0} student(s) enrolled.`
            : undefined
        }
        confirmLabel="Delete classroom"
        tone="danger"
        busy={deleteBusy}
      />
    </div>
  );
}
