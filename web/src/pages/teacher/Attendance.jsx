import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Check, CheckCheck, Clock, RefreshCw, Save, ShieldCheck, Users, X } from 'lucide-react';
import { api } from '../../lib/api';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  cn,
  useToast,
} from '../../components/ui';
import { formatDate, todayISO } from '../../lib/format';

const STATUS_OPTIONS = [
  { value: 'present', label: 'Present', icon: Check, selected: 'border-emerald-500 bg-emerald-50 text-emerald-700' },
  { value: 'absent', label: 'Absent', icon: X, selected: 'border-red-500 bg-red-50 text-red-700' },
  { value: 'late', label: 'Late', icon: Clock, selected: 'border-amber-500 bg-amber-50 text-amber-800' },
  { value: 'excused', label: 'Excused', icon: ShieldCheck, selected: 'border-brand-500 bg-brand-50 text-brand-800' },
];

export default function TeacherAttendance() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [classrooms, setClassrooms] = useState([]);
  const [classroomsLoading, setClassroomsLoading] = useState(true);
  const [classroomsError, setClassroomsError] = useState('');
  const [classroomId, setClassroomId] = useState(searchParams.get('classroom') || '');
  const [date, setDate] = useState(todayISO());

  const [sheet, setSheet] = useState(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState('');
  const [entries, setEntries] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const loadClassrooms = useCallback(async () => {
    setClassroomsLoading(true);
    setClassroomsError('');
    try {
      const data = await api.teaching.classrooms();
      const list = Array.isArray(data?.classrooms) ? data.classrooms : [];
      setClassrooms(list);
      setClassroomId((current) => current || (list[0] ? list[0].id : ''));
    } catch (error) {
      setClassrooms([]);
      setClassroomsError(error.message || 'We could not load your classrooms.');
    } finally {
      setClassroomsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClassrooms();
  }, [loadClassrooms]);

  const loadSheet = useCallback(async () => {
    if (!classroomId || !date) {
      setSheet(null);
      setEntries({});
      return;
    }
    setSheetLoading(true);
    setSheetError('');
    setRowErrors({});
    try {
      const data = await api.teaching.attendance({ classroom_id: classroomId, date });
      setSheet(data || null);
      const next = {};
      (Array.isArray(data?.students) ? data.students : []).forEach((student) => {
        next[student.id] = { status: student.status || 'present', note: student.note || '' };
      });
      setEntries(next);
    } catch (error) {
      setSheet(null);
      setEntries({});
      setSheetError(error.message || 'Attendance could not be loaded for this class and date.');
    } finally {
      setSheetLoading(false);
    }
  }, [classroomId, date]);

  useEffect(() => {
    loadSheet();
  }, [loadSheet]);

  const students = useMemo(() => (Array.isArray(sheet?.students) ? sheet.students : []), [sheet]);
  const canWrite = Boolean(sheet?.can_write);

  const counts = useMemo(() => {
    const tally = { present: 0, absent: 0, late: 0, excused: 0 };
    students.forEach((student) => {
      const status = entries[student.id]?.status;
      if (status && tally[status] !== undefined) tally[status] += 1;
    });
    return tally;
  }, [students, entries]);

  const changeClassroom = (nextId) => {
    setClassroomId(nextId);
    if (nextId) setSearchParams({ classroom: nextId }, { replace: true });
    else setSearchParams({}, { replace: true });
  };

  const setStatus = (studentId, status) => {
    setRowErrors((current) => {
      if (!current[studentId]) return current;
      const next = { ...current };
      delete next[studentId];
      return next;
    });
    setEntries((current) => ({ ...current, [studentId]: { status, note: current[studentId]?.note || '' } }));
  };

  const setNote = (studentId, note) => {
    setEntries((current) => ({ ...current, [studentId]: { status: current[studentId]?.status || 'present', note } }));
  };

  const markAllPresent = () => {
    const next = {};
    students.forEach((student) => {
      next[student.id] = { status: 'present', note: entries[student.id]?.note || '' };
    });
    setEntries(next);
  };

  const save = async () => {
    if (!canWrite || !students.length || saving) return;
    setSaving(true);
    try {
      const result = await api.teaching.saveAttendance({
        classroom_id: classroomId,
        date,
        entries: students.map((student) => ({
          student_id: student.id,
          status: entries[student.id]?.status || 'present',
          note: entries[student.id]?.note || '',
        })),
      });
      const problems = Array.isArray(result?.errors) ? result.errors : [];
      const mapped = {};
      problems.forEach((problem) => {
        if (problem?.student_id) mapped[problem.student_id] = problem.error || 'This entry was not saved.';
      });
      setRowErrors(mapped);
      const saved = Number(result?.saved || 0);
      if (saved > 0) toast(`Attendance saved for ${saved} student${saved === 1 ? '' : 's'}.`);
      if (problems.length > 0) {
        toast(`${problems.length} entr${problems.length === 1 ? 'y' : 'ies'} could not be saved.`, 'error');
      } else if (saved === 0) {
        toast('Nothing was saved. Please review the register and try again.', 'error');
      }
    } catch (error) {
      toast(error.message || 'Attendance could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Teaching"
        title="Attendance"
        subtitle="Mark each student present, absent, late or excused, then save the register."
        actions={
          <Button variant="secondary" onClick={loadSheet} disabled={!classroomId || sheetLoading}>
            <RefreshCw className="h-4 w-4" /> Reload
          </Button>
        }
      />

      {classroomsError ? (
        <Alert tone="error" title="Your classrooms could not be loaded">
          <p>{classroomsError}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={loadClassrooms}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      ) : (
        <Card className="mb-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Classroom" htmlFor="classroom" hint="Only classrooms assigned to you are listed.">
              <Select
                id="classroom"
                value={classroomId}
                onChange={(event) => changeClassroom(event.target.value)}
                disabled={classroomsLoading || classrooms.length === 0}
              >
                {classrooms.length === 0 && <option value="">No classrooms available</option>}
                {classrooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name || 'Classroom'}
                    {room.student_count !== undefined ? ` · ${room.student_count} students` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date" htmlFor="attendance-date">
              <Input
                id="attendance-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value || todayISO())}
              />
            </Field>
          </div>
        </Card>
      )}

      {classroomsError ? null : classroomsLoading ? (
        <Loading label="Loading your classrooms…" />
      ) : classrooms.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title="No classrooms assigned"
            description="Ask a school administrator to assign you a class before recording attendance."
          />
        </Card>
      ) : sheetLoading ? (
        <Loading label="Loading the register…" />
      ) : sheetError ? (
        <Alert tone="error" title="The register could not be loaded">
          <p>{sheetError}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={loadSheet}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      ) : (
        <>
          {!canWrite && (
            <Alert tone="warning" title="Read-only register" className="mb-4">
              You do not have permission to record attendance, so saving is disabled. Contact your school administrator for
              attendance write access.
            </Alert>
          )}

          <Card
            title={sheet?.classroom?.name || 'Register'}
            subtitle={`${formatDate(sheet?.date || date)} · ${students.length} student${students.length === 1 ? '' : 's'}`}
            bodyClassName="p-0"
            actions={
              <>
                <Button variant="secondary" size="sm" onClick={markAllPresent} disabled={!canWrite || students.length === 0}>
                  <CheckCheck className="h-4 w-4" /> Mark all present
                </Button>
                <Button onClick={save} loading={saving} disabled={!canWrite || students.length === 0}>
                  <Save className="h-4 w-4" /> Save attendance
                </Button>
              </>
            }
          >
            {students.length === 0 ? (
              <EmptyState
                icon={CalendarCheck}
                title="No students in this class"
                description="Active students will appear here once they are added to the classroom."
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
                  <Badge tone="green">{counts.present} present</Badge>
                  <Badge tone="red">{counts.absent} absent</Badge>
                  <Badge tone="amber">{counts.late} late</Badge>
                  <Badge tone="blue">{counts.excused} excused</Badge>
                </div>
                <ul className="divide-y divide-slate-100">
                  {students.map((student) => {
                    const current = entries[student.id] || { status: 'present', note: '' };
                    return (
                      <li key={student.id} className="px-4 py-3.5 sm:px-5">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="min-w-0 lg:w-[34%]">
                            <p className="truncate text-sm font-semibold text-navy-900">
                              {student.last_name}, {student.first_name}
                            </p>
                            <p className="text-[12px] text-slate-500">{student.student_code || '—'}</p>
                          </div>
                          <div
                            role="radiogroup"
                            aria-label={`Attendance status for ${student.first_name} ${student.last_name}`}
                            className="flex flex-wrap gap-1.5"
                          >
                            {STATUS_OPTIONS.map((option) => {
                              const Icon = option.icon;
                              const active = current.status === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  disabled={!canWrite}
                                  onClick={() => setStatus(student.id, option.value)}
                                  className={cn(
                                    'focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60',
                                    active
                                      ? option.selected
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  )}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                  {option.label}
                                </button>
                              );
                            })}
                          </div>
                          <div className="lg:w-[30%]">
                            <Input
                              value={current.note}
                              onChange={(event) => setNote(student.id, event.target.value)}
                              disabled={!canWrite}
                              maxLength={300}
                              placeholder="Optional note"
                              aria-label={`Note for ${student.first_name} ${student.last_name}`}
                              className="py-1.5 text-[13px]"
                            />
                          </div>
                        </div>
                        {rowErrors[student.id] && (
                          <p className="mt-1.5 text-xs font-medium text-red-600">{rowErrors[student.id]}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
                  <p className="text-[12px] text-slate-500">
                    Unmarked students default to <span className="font-semibold text-navy-900">present</span>. Notes are
                    optional and saved with the register.
                  </p>
                  <Button onClick={save} loading={saving} disabled={!canWrite}>
                    <Save className="h-4 w-4" /> Save attendance
                  </Button>
                </div>
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}
