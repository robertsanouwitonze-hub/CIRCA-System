import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Lock, Search, SearchX, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth, can } from '../../lib/auth';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  StatusBadge,
} from '../../components/ui';

const MIN_LENGTH = 4;

export default function TeacherLookup() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [students, setStudents] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [forbidden, setForbidden] = useState('');

  const canOpenStudent = can(user, 'students.read') || can(user, 'students.read.basic');

  const focusSearch = () => {
    const element = document.getElementById('lookup-query');
    if (element) element.focus();
  };

  const search = useCallback(async (term) => {
    setSearching(true);
    setError('');
    setFieldError('');
    setForbidden('');
    try {
      const data = await api.students.lookup(term);
      setStudents(Array.isArray(data?.students) ? data.students : []);
      setSearched(term);
    } catch (err) {
      setStudents([]);
      setSearched('');
      if (err.status === 400) setFieldError(err.message || `Enter at least ${MIN_LENGTH} characters.`);
      else if (err.status === 403) {
        setForbidden(err.message || 'Your account is not authorised to search student records.');
      } else setError(err.message || 'The lookup could not be completed. Please try again.');
    } finally {
      setSearching(false);
    }
  }, []);

  const handleSubmit = (event) => {
    event.preventDefault();
    const term = query.trim();
    if (term.length < MIN_LENGTH) {
      setFieldError(`Enter at least ${MIN_LENGTH} characters — a student ID, SDMS number or name.`);
      focusSearch();
      return;
    }
    search(term);
  };

  const reset = () => {
    setQuery('');
    setSearched('');
    setStudents([]);
    setError('');
    setFieldError('');
    setForbidden('');
    focusSearch();
  };

  return (
    <>
      <PageHeader
        eyebrow="Teaching"
        title="Student lookup"
        subtitle="Find a student by Student ID, SDMS number or name to confirm they are enrolled in your school."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Field
                label="Search students"
                htmlFor="lookup-query"
                hint={`At least ${MIN_LENGTH} characters. Exact matches on Student ID or SDMS number are returned first.`}
                error={fieldError}
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="lookup-query"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      if (fieldError) setFieldError('');
                    }}
                    placeholder="e.g. STU-1042, SDMS 4481902 or Amara Okello"
                    autoComplete="off"
                    aria-invalid={fieldError ? 'true' : 'false'}
                  />
                  <Button type="submit" loading={searching} className="sm:w-auto">
                    <Search className="h-4 w-4" /> Search
                  </Button>
                </div>
              </Field>
              {searched && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500">
                  <span>
                    {students.length} result{students.length === 1 ? '' : 's'} for “{searched}”
                  </span>
                  <button type="button" onClick={reset} className="font-semibold text-brand-700 hover:underline">
                    Clear search
                  </button>
                </div>
              )}
            </form>
          </Card>

          {forbidden && (
            <Alert tone="warning" title="Lookup is not available for your account">
              <p>{forbidden}</p>
              <p className="mt-1">
                Student searches need the student-read permission and every attempt is logged. Ask your school
                administrator to review your access, then try again.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => (query.trim().length >= MIN_LENGTH ? search(query.trim()) : focusSearch())}
                loading={searching}
              >
                <Search className="h-4 w-4" /> Try again
              </Button>
            </Alert>
          )}

          {error && (
            <Alert tone="error" title="Lookup failed">
              {error}
            </Alert>
          )}

          {!error && !forbidden && searched && (
            <Card title="Results" bodyClassName="p-0">
              {students.length === 0 ? (
                <EmptyState
                  icon={SearchX}
                  title="No students matched"
                  description="Check the Student ID, SDMS number or spelling of the name, then search again."
                  action={
                    <Button variant="secondary" size="sm" onClick={focusSearch}>
                      <Search className="h-4 w-4" /> Try another search
                    </Button>
                  }
                />
              ) : (
                <div className="table-wrap rounded-none border-0">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Student ID</th>
                        <th>SDMS ID</th>
                        <th>Classroom</th>
                        <th>Status</th>
                        <th className="text-right">Profile</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((student) => (
                        <tr key={student.id}>
                          <td>
                            <p className="font-semibold text-navy-900">
                              {student.last_name}, {student.first_name}
                            </p>
                          </td>
                          <td className="whitespace-nowrap text-slate-600">{student.student_code || '—'}</td>
                          <td className="whitespace-nowrap text-slate-600">{student.sdms_id || '—'}</td>
                          <td className="whitespace-nowrap text-slate-600">{student.classroom_name || 'Unassigned'}</td>
                          <td>
                            <StatusBadge value={student.status} />
                          </td>
                          <td className="text-right">
                            {canOpenStudent ? (
                              <Link
                                to={`/school/students/${student.id}`}
                                className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                              >
                                Open <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[12px] text-slate-400">
                                <Lock className="h-3.5 w-3.5" /> Restricted
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {!searched && !error && !forbidden && (
            <Card>
              <EmptyState
                icon={Search}
                title="Search for a student"
                description="Enter at least four characters of the Student ID, SDMS number or the student's name to see matching records."
              />
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card title="Authorised access only" subtitle="How lookup keeps student data safe.">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div className="space-y-2 text-[13px] text-slate-600">
                <p>
                  Student records are protected. You only see students enrolled in your own school, and full profiles are
                  limited to staff with the right authorisation.
                </p>
                <p>Every lookup is recorded in the school audit log with your name, the search term and the time.</p>
              </div>
            </div>
          </Card>

          <Card title="What you can search">
            <ul className="space-y-2 text-[13px] text-slate-600">
              <li>
                <span className="font-semibold text-navy-900">Student ID</span> — the school's own code, e.g. STU-1042.
              </li>
              <li>
                <span className="font-semibold text-navy-900">SDMS number</span> — the national register identifier.
              </li>
              <li>
                <span className="font-semibold text-navy-900">Name</span> — part of a first or last name, e.g. “Okello”.
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
