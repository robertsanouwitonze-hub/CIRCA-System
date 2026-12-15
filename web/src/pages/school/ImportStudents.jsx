import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { downloadBlob, titleCase } from '../../lib/format';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  Loading,
  PageHeader,
  StatCard,
  cn,
  useToast,
} from '../../components/ui';

const OPTIONAL_FIELDS = [
  { key: 'class', label: 'Class (classroom name)' },
  { key: 'parent_name', label: 'Parent / guardian name' },
  { key: 'parent_phone', label: 'Parent / guardian phone' },
];

function errorList(errors) {
  if (!errors) return [];
  if (Array.isArray(errors)) {
    return errors.map((e) => (typeof e === 'string' ? e : Object.values(e || {}).join(' ')));
  }
  if (typeof errors === 'object') {
    return Object.entries(errors).map(([key, value]) =>
      `${titleCase(key)}: ${Array.isArray(value) ? value.join(', ') : value}`
    );
  }
  return [String(errors)];
}

function validateRow(row) {
  const errors = [];
  if (!row?.student_code || !String(row.student_code).trim()) errors.push('Student code is required');
  if (!row?.first_name || !String(row.first_name).trim()) errors.push('First name is required');
  if (!row?.last_name || !String(row.last_name).trim()) errors.push('Last name is required');
  return errors;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (base64) resolve(base64);
      else reject(new Error('The file could not be read.'));
    };
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export default function ImportStudents() {
  const toast = useToast();

  const [classrooms, setClassrooms] = useState([]);
  const [classroomsLoading, setClassroomsLoading] = useState(true);

  const [fields, setFields] = useState(['class', 'parent_name', 'parent_phone']);
  const [templateBusy, setTemplateBusy] = useState(false);

  const [file, setFile] = useState(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [structureError, setStructureError] = useState(null);
  const [previewError, setPreviewError] = useState('');

  const [rows, setRows] = useState(null);
  const [summary, setSummary] = useState(null);
  const [committing, setCommitting] = useState(false);
  const [report, setReport] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const result = await api.students.list({ page: 1, limit: 1 });
        if (alive) setClassrooms(result?.classrooms || []);
      } catch {
        /* classrooms are optional for the import flow */
      } finally {
        if (alive) setClassroomsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const downloadTemplate = async () => {
    try {
      setTemplateBusy(true);
      const blob = await api.students.importTemplate(fields);
      downloadBlob(blob, 'circa-students-template.xlsx');
      toast('Template downloaded.');
    } catch (err) {
      toast(err.message || 'Could not download the template.', 'error');
    } finally {
      setTemplateBusy(false);
    }
  };

  const handleUpload = async (event) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    if (!/\.xlsx?$/i.test(selected.name)) {
      setPreviewError('Please upload an .xlsx spreadsheet exported from the template.');
      return;
    }
    try {
      setUploadBusy(true);
      setPreviewError('');
      setStructureError(null);
      setReport(null);
      const base64 = await readFileAsBase64(selected);
      const result = await api.students.importPreview({ file: base64, fields });
      setFile(selected);
      setRows((result?.rows || []).map((row) => ({ ...row, errors: errorList(row?.errors) })));
      setSummary(result?.summary || { total: 0, valid: 0, invalid: 0 });
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'INVALID_STRUCTURE' || err.status === 422)) {
        const expected = err.payload?.expected_headers;
        setStructureError({
          message: err.message || 'The spreadsheet does not match the expected structure.',
          expected: Array.isArray(expected) ? expected : expected ? [expected] : null,
        });
      } else {
        setPreviewError(err.message || 'Could not read the spreadsheet.');
      }
      setRows(null);
      setSummary(null);
      setFile(null);
    } finally {
      setUploadBusy(false);
    }
  };

  const updateRow = (index, key, value) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const next = { ...row, [key]: value };
        if (key === 'class_name') {
          const match = classrooms.find(
            (c) => c.name && c.name.toLowerCase() === String(value).trim().toLowerCase()
          );
          next.classroom_id = match ? match.id : null;
        }
        next.errors = validateRow(next);
        return next;
      })
    );
  };

  const revalidateAll = () => {
    setRows((prev) => prev.map((row) => ({ ...row, errors: validateRow(row) })));
    toast('Rows re-checked against required fields.', 'info');
  };

  const removeRow = (index) => {
    setRows((prev) => prev.filter((_, i) => i !== index));
    setSummary((prev) =>
      prev
        ? {
            total: Math.max(0, (prev.total || 0) - 1),
            valid: Math.max(0, (prev.valid || 0) - 1),
            invalid: Math.max(0, (prev.invalid || 0) - 1),
          }
        : prev
    );
  };

  const commit = async () => {
    if (!rows || rows.length === 0) return;
    const stillInvalid = rows.some((row) => (row.errors || []).length > 0);
    if (stillInvalid && !window.confirm('Some rows still have errors and may be rejected. Continue anyway?')) return;
    try {
      setCommitting(true);
      const result = await api.students.importCommit({
        rows: rows.map((row) => {
          const { errors, ...rest } = row;
          return rest;
        }),
        fields,
      });
      setReport({
        imported: result?.imported ?? 0,
        failed: (result?.failed || []).map((failure) => ({
          row: failure?.row,
          errors: errorList(failure?.errors),
        })),
        summary: result?.summary || null,
      });
      setRows(null);
      setSummary(null);
      setFile(null);
      toast('Import finished.');
    } catch (err) {
      toast(err.message || 'The import could not be completed.', 'error');
    } finally {
      setCommitting(false);
    }
  };

  const reset = () => {
    setRows(null);
    setSummary(null);
    setFile(null);
    setReport(null);
    setPreviewError('');
    setStructureError(null);
  };

  const invalidCount = (rows || []).filter((row) => (row.errors || []).length > 0).length;

  return (
    <div>
      <PageHeader
        eyebrow="Students"
        title="Import students"
        subtitle="Bulk enrol students from a spreadsheet: download the template, fill it in, then preview and import."
        actions={
          <Link to="/school/students">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to students
            </Button>
          </Link>
        }
      />

      {report ? (
        <Card title="Import report" subtitle="Outcome of the last import">
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <StatCard
                label="Imported"
                value={report.imported}
                icon={CheckCircle2}
                tone="green"
              />
              <StatCard
                label="Failed rows"
                value={report.failed.length}
                icon={TriangleAlert}
                tone={report.failed.length > 0 ? 'red' : 'navy'}
              />
              {report.summary?.total !== undefined && (
                <StatCard label="Rows submitted" value={report.summary.total} icon={FileSpreadsheet} tone="brand" />
              )}
            </div>

            {report.imported > 0 && (
              <Alert tone="success" title="Import completed">
                {report.imported} student{report.imported === 1 ? ' was' : 's were'} successfully imported.
              </Alert>
            )}

            {report.failed.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-semibold text-navy-900">Rows that could not be imported:</p>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Errors</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.failed.map((failure, index) => (
                        <tr key={index}>
                          <td className="font-semibold">{failure.row ?? '—'}</td>
                          <td className="text-red-600">{failure.errors.join('; ') || 'Unknown error'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={reset}>
                <RotateCcw className="h-4 w-4" /> Start a new import
              </Button>
              <Link to="/school/students">
                <Button>View students</Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card title="1 · Download the template" subtitle="Pick the optional columns you want included">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                {OPTIONAL_FIELDS.map((field) => (
                  <label key={field.key} className="flex items-center gap-2 text-sm text-navy-900">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-400"
                      checked={fields.includes(field.key)}
                      onChange={(e) =>
                        setFields((prev) =>
                          e.target.checked ? [...prev, field.key] : prev.filter((k) => k !== field.key)
                        )
                      }
                    />
                    {field.label}
                  </label>
                ))}
              </div>
              <Button variant="secondary" onClick={downloadTemplate} loading={templateBusy}>
                <Download className="h-4 w-4" /> Download template (.xlsx)
              </Button>
            </div>
          </Card>

          <Card title="2 · Upload the filled spreadsheet" subtitle="Excel .xlsx files exported from the template">
            <label
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition',
                uploadBusy ? 'border-slate-200' : 'border-brand-200 bg-brand-50/50 hover:bg-brand-50'
              )}
            >
              <input
                type="file"
                accept=".xlsx"
                className="sr-only"
                onChange={handleUpload}
                disabled={uploadBusy}
              />
              <FileUp className="mb-3 h-8 w-8 text-brand-600" />
              <span className="text-sm font-semibold text-navy-900">
                {uploadBusy ? 'Reading the spreadsheet…' : 'Click to choose an .xlsx file'}
              </span>
              <span className="mt-1 text-[13px] text-slate-500">
                {file ? file.name : 'The file is previewed before anything is saved.'}
              </span>
            </label>

            {uploadBusy && <Loading label="Validating rows…" />}

            {previewError && (
              <Alert tone="error" title="Upload failed" className="mt-4" onClose={() => setPreviewError('')}>
                {previewError}
              </Alert>
            )}

            {structureError && (
              <Alert
                tone="error"
                title="Spreadsheet structure is invalid"
                className="mt-4"
                onClose={() => setStructureError(null)}
              >
                <p>{structureError.message}</p>
                {structureError.expected && (
                  <p className="mt-1">
                    Expected column headers:{' '}
                    <span className="font-mono text-[13px]">{structureError.expected.join(', ')}</span>
                  </p>
                )}
                <p className="mt-1">Please download a fresh template above and paste your data into it.</p>
              </Alert>
            )}
          </Card>

          {summary && (
            <Card title="3 · Review and correct" subtitle={file ? `Preview of ${file.name}` : 'Preview'}>
              <div className="mb-4 grid grid-cols-3 gap-4">
                <StatCard label="Rows" value={summary.total} icon={FileSpreadsheet} tone="brand" />
                <StatCard label="Valid" value={summary.valid} icon={CheckCircle2} tone="green" />
                <StatCard label="With errors" value={summary.invalid} icon={TriangleAlert} tone="amber" />
              </div>

              {!rows || rows.length === 0 ? (
                <EmptyState
                  icon={FileSpreadsheet}
                  title="No rows found"
                  description="The spreadsheet did not contain any student rows."
                />
              ) : (
                <>
                  <Alert tone="info" className="mb-4">
                    Correct any highlighted cells below — the class column accepts a classroom name from your school or
                    free text for a new class. Rows are re-checked as you edit.
                  </Alert>

                  <div className="table-wrap">
                    <table className="table min-w-[900px]">
                      <thead>
                        <tr>
                          <th>Row</th>
                          <th>Student code</th>
                          <th>First name</th>
                          <th>Last name</th>
                          {fields.includes('class') && <th>Class</th>}
                          {fields.includes('parent_name') && <th>Parent name</th>}
                          {fields.includes('parent_phone') && <th>Parent phone</th>}
                          <th>Issues</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, index) => (
                          <tr key={index} className={cn((row.errors || []).length > 0 && 'bg-red-50/50')}>
                            <td className="text-slate-500">{row.row ?? index + 2}</td>
                            <td>
                              <Input
                                className="h-8 w-28 px-2 py-1 text-[13px]"
                                value={row.student_code || ''}
                                onChange={(e) => updateRow(index, 'student_code', e.target.value)}
                                aria-label={`Row ${row.row ?? index + 2} student code`}
                              />
                            </td>
                            <td>
                              <Input
                                className="h-8 w-32 px-2 py-1 text-[13px]"
                                value={row.first_name || ''}
                                onChange={(e) => updateRow(index, 'first_name', e.target.value)}
                                aria-label={`Row ${row.row ?? index + 2} first name`}
                              />
                            </td>
                            <td>
                              <Input
                                className="h-8 w-32 px-2 py-1 text-[13px]"
                                value={row.last_name || ''}
                                onChange={(e) => updateRow(index, 'last_name', e.target.value)}
                                aria-label={`Row ${row.row ?? index + 2} last name`}
                              />
                            </td>
                            {fields.includes('class') && (
                              <td>
                                <Input
                                  list="import-classrooms"
                                  className="h-8 w-32 px-2 py-1 text-[13px]"
                                  value={row.class_name || ''}
                                  onChange={(e) => updateRow(index, 'class_name', e.target.value)}
                                  aria-label={`Row ${row.row ?? index + 2} class`}
                                />
                              </td>
                            )}
                            {fields.includes('parent_name') && (
                              <td>
                                <Input
                                  className="h-8 w-36 px-2 py-1 text-[13px]"
                                  value={row.parent_name || ''}
                                  onChange={(e) => updateRow(index, 'parent_name', e.target.value)}
                                  aria-label={`Row ${row.row ?? index + 2} parent name`}
                                />
                              </td>
                            )}
                            {fields.includes('parent_phone') && (
                              <td>
                                <Input
                                  className="h-8 w-32 px-2 py-1 text-[13px]"
                                  value={row.parent_phone || ''}
                                  onChange={(e) => updateRow(index, 'parent_phone', e.target.value)}
                                  aria-label={`Row ${row.row ?? index + 2} parent phone`}
                                />
                              </td>
                            )}
                            <td className="max-w-[220px] text-[12px] text-red-600">
                              {(row.errors || []).length > 0 ? (
                                <ul className="list-disc space-y-0.5 pl-4">
                                  {row.errors.map((message, i) => (
                                    <li key={i}>{message}</li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-emerald-600">OK</span>
                              )}
                            </td>
                            <td className="text-right">
                              <Button variant="ghost" size="sm" onClick={() => removeRow(index)} aria-label="Remove row">
                                <X className="h-4 w-4" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <datalist id="import-classrooms">
                    {classrooms.map((classroom) => (
                      <option key={classroom.id} value={classroom.name} />
                    ))}
                  </datalist>

                  {classroomsLoading && <p className="mt-2 text-xs text-slate-400">Loading classroom suggestions…</p>}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[13px] text-slate-500">
                      {rows.length} row(s) ready · {invalidCount} with error(s)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" onClick={revalidateAll}>
                        Re-check all
                      </Button>
                      <Button variant="secondary" onClick={reset}>
                        Cancel
                      </Button>
                      <Button onClick={commit} loading={committing}>
                        <Upload className="h-4 w-4" /> Import {rows.length} student(s)
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
