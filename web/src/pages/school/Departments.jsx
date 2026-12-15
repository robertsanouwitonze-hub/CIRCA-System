import { useCallback, useEffect, useState } from 'react';
import { Building2, LayoutDashboard, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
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
  Textarea,
  useToast,
} from '../../components/ui';

const emptyForm = { name: '', description: '', head_user_id: '' };

export default function Departments() {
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
      const result = await api.school.departments();
      setData(result);
    } catch (err) {
      setError(err.message || 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const departments = data?.departments || [];
  const staff = data?.staff || [];

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (department) => {
    setEditingId(department.id);
    setForm({
      name: department.name || '',
      description: department.description || '',
      head_user_id: department.head_user_id || '',
    });
    setModalOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast('A department name is required.', 'error');
      return;
    }
    const body = {
      name: form.name.trim(),
      description: form.description.trim(),
      head_user_id: form.head_user_id || null,
    };
    try {
      setSaving(true);
      if (editingId) {
        await api.school.updateDepartment(editingId, body);
        toast('Department updated.');
      } else {
        await api.school.createDepartment(body);
        toast('Department created.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast(err.message || 'Could not save the department.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      setDeleteBusy(true);
      await api.school.deleteDepartment(deleting.id);
      toast('Department deleted.');
      setDeleting(null);
      await load();
    } catch (err) {
      toast(err.message || 'Could not delete the department.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) return <Loading label="Loading departments…" />;

  return (
    <div>
      <PageHeader
        eyebrow="School workspace"
        title="Departments"
        subtitle="Group classrooms and staff into departments such as Sciences, Languages or Administration."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New department
          </Button>
        }
      />

      {error && (
        <Alert tone="error" title="Could not load departments" className="mb-6" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4">
        <StatCard label="Departments" value={departments.length} icon={LayoutDashboard} tone="brand" />
        <StatCard
          label="Classrooms assigned"
          value={departments.reduce((sum, d) => sum + (d.classroom_count || 0), 0)}
          icon={Building2}
          tone="navy"
        />
      </div>

      <Card title="All departments" subtitle="Name, head of department and linked classrooms" padded={false}>
        {departments.length === 0 ? (
          <EmptyState
            icon={LayoutDashboard}
            title="No departments yet"
            description="Create your first department to organise classrooms and staff."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" /> New department
              </Button>
            }
          />
        ) : (
          <div className="table-wrap border-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Head of department</th>
                  <th>Classrooms</th>
                  <th>Description</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {departments.map((department) => (
                  <tr key={department.id}>
                    <td className="font-semibold">{department.name || '—'}</td>
                    <td className="text-slate-600">{department.head_name || 'Not assigned'}</td>
                    <td className="text-slate-600">{department.classroom_count ?? 0}</td>
                    <td className="max-w-xs text-slate-500">
                      <span className="line-clamp-2">{department.description || '—'}</span>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="secondary" size="sm" onClick={() => openEdit(department)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => setDeleting(department)}>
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
        title={editingId ? 'Edit department' : 'New department'}
        description={editingId ? 'Update the department details below.' : 'Create a department to organise your school.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="department-form" loading={saving}>
              {editingId ? 'Save changes' : 'Create department'}
            </Button>
          </>
        }
      >
        <form id="department-form" onSubmit={submit} className="space-y-4">
          <Field label="Name" required htmlFor="department-name">
            <Input
              id="department-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Sciences"
              required
            />
          </Field>
          <Field label="Description" htmlFor="department-description">
            <Textarea
              id="department-description"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="What this department covers…"
            />
          </Field>
          <Field label="Head of department" htmlFor="department-head" hint="Optionally assign a staff member to lead this department.">
            <Select
              id="department-head"
              value={form.head_user_id}
              onChange={(e) => setForm((f) => ({ ...f, head_user_id: e.target.value }))}
            >
              <option value="">Not assigned</option>
              {staff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.full_name || member.email}
                </option>
              ))}
            </Select>
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Delete department"
        description={
          deleting
            ? `Are you sure you want to delete "${deleting.name}"? Classrooms currently assigned to it may need to be reorganised.`
            : undefined
        }
        confirmLabel="Delete department"
        tone="danger"
        busy={deleteBusy}
      />
    </div>
  );
}
