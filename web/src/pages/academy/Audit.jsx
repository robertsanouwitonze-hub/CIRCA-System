import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Lock, ScrollText } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime, titleCase } from '../../lib/format';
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
  Pagination,
} from '../../components/ui';

const LIMIT = 25;

function prettyMetadata(metadata) {
  if (metadata === null || metadata === undefined || metadata === '') return null;
  if (typeof metadata === 'object') {
    try {
      return JSON.stringify(metadata, null, 2);
    } catch {
      return null;
    }
  }
  try {
    return JSON.stringify(JSON.parse(metadata), null, 2);
  } catch {
    return String(metadata);
  }
}

export default function Audit() {
  const [actionInput, setActionInput] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAction(actionInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [actionInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.audit({
        action: action || undefined,
        from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
        limit: LIMIT,
        offset: (page - 1) * LIMIT,
      });
      setData(result);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [action, from, to, page]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => (Array.isArray(data?.rows) ? data.rows : []), [data]);
  const total = data?.total ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Audit logs"
        subtitle="A permanent, append-only record of every administrative action taken on the platform. Entries can never be edited or deleted."
        actions={
          <Button variant="secondary" onClick={load} loading={loading}>
            Refresh
          </Button>
        }
      />

      <Alert tone="info" className="mb-5">
        <span className="inline-flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          Audit records are append-only for accountability. The log cannot be modified or removed — not even by the
          platform owner.
        </span>
      </Alert>

      <Card className="mb-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Action" hint="Matches the start of the action name, e.g. school.">
            <Input
              type="search"
              value={actionInput}
              onChange={(event) => setActionInput(event.target.value)}
              placeholder="e.g. school.suspended"
            />
          </Field>
          <Field label="From date">
            <Input
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
            />
          </Field>
          <Field label="To date">
            <Input
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
            />
          </Field>
        </div>
      </Card>

      {error && (
        <Alert tone="error" title="Could not load audit logs." className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {loading && !data ? (
        <Loading label="Loading audit logs…" />
      ) : (
        <Card padded={false}>
          {loading && (
            <p className="border-b border-slate-100 bg-brand-50/60 px-5 py-2 text-[13px] font-medium text-brand-800">
              Updating…
            </p>
          )}
          {rows.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No audit records found"
              description={
                action || from || to
                  ? 'No records match these filters. Try widening the date range or clearing the action filter.'
                  : 'Administrative actions will be recorded here as they happen.'
              }
            />
          ) : (
            <div className="table-wrap border-0 shadow-none">
              <table className="table min-w-[960px]">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>School</th>
                    <th>IP address</th>
                    <th>Metadata</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const metadata = prettyMetadata(row.metadata);
                    const isOpen = expanded === row.id;
                    return (
                      <tr key={row.id} className={isOpen ? 'bg-brand-50/40' : undefined}>
                        <td className="whitespace-nowrap text-slate-600">{formatDateTime(row.created_at)}</td>
                        <td>
                          <span className="block font-medium text-navy-900">{row.actor_email || 'System'}</span>
                          {row.actor_role && (
                            <Badge tone="slate" className="mt-0.5">
                              {titleCase(row.actor_role)}
                            </Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap font-mono text-[13px] font-semibold text-navy-900">
                          {row.action || '—'}
                        </td>
                        <td className="whitespace-nowrap text-slate-600">
                          {titleCase(row.entity)}
                          {row.entity_id && (
                            <span className="block font-mono text-[11px] text-slate-400">{row.entity_id}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap font-mono text-[12px] text-slate-600">
                          {row.school_id || '—'}
                        </td>
                        <td className="whitespace-nowrap font-mono text-[12px] text-slate-500">{row.ip || '—'}</td>
                        <td>
                          {metadata ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setExpanded(isOpen ? null : row.id)}
                                className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:text-brand-800"
                              >
                                {isOpen ? 'Hide' : 'View'}{' '}
                                {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                              </button>
                              {isOpen && (
                                <pre className="mt-2 max-w-md overflow-x-auto rounded-lg bg-slate-50 p-3 text-[12px] leading-relaxed text-slate-700">
                                  {metadata}
                                </pre>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-slate-100 px-5 py-3">
            <Pagination page={page} limit={LIMIT} total={total} onChange={setPage} />
          </div>
        </Card>
      )}
    </>
  );
}
