import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, School, Search } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, titleCase } from '../../lib/format';
import {
  Alert,
  Card,
  EmptyState,
  Input,
  Loading,
  PageHeader,
  Pagination,
  StatusBadge,
  Tabs,
} from '../../components/ui';

const LIMIT = 20;

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'approved', label: 'Approved' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'archived', label: 'Archived' },
];

export default function Schools() {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Debounce the search box.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.academy.schools({ search, status, page, limit: LIMIT });
      setData(result);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [search, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const schools = useMemo(() => (Array.isArray(data?.schools) ? data.schools : []), [data]);
  const total = data?.total ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Academy"
        title="Schools"
        subtitle="Every school workspace on the CIRCA platform, with owner, staffing and status details."
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          tabs={STATUS_TABS}
          active={status}
          onChange={(key) => {
            setStatus(key);
            setPage(1);
          }}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search name, email or district…"
            className="pl-9"
            aria-label="Search schools"
          />
        </div>
      </div>

      {error && (
        <Alert tone="error" title="Could not load schools." className="mb-5" onClose={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      {loading && !data ? (
        <Loading label="Loading schools…" />
      ) : (
        <Card padded={false}>
          {loading && (
            <p className="border-b border-slate-100 bg-brand-50/60 px-5 py-2 text-[13px] font-medium text-brand-800">
              Updating…
            </p>
          )}
          {schools.length === 0 ? (
            <EmptyState
              icon={School}
              title="No schools found"
              description={
                search
                  ? 'No schools match your search. Try a different name, email or district.'
                  : 'No schools match this filter yet.'
              }
            />
          ) : (
            <div className="table-wrap border-0 shadow-none">
              <table className="table min-w-[900px]">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>Type</th>
                    <th>District</th>
                    <th>Owner</th>
                    <th>Students</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {schools.map((school) => (
                    <tr key={school.id}>
                      <td>
                        <Link to={`/academy/schools/${school.id}`} className="link">
                          {school.name || 'Unnamed school'}
                        </Link>
                        <span className="block text-[12px] text-slate-500">{school.email || '—'}</span>
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{titleCase(school.type)}</td>
                      <td className="text-slate-600">{school.district || '—'}</td>
                      <td>
                        <span className="block font-medium text-navy-900">{school.owner_name || '—'}</span>
                        <span className="block text-[12px] text-slate-500">{school.owner_email || ''}</span>
                      </td>
                      <td className="text-slate-600">{school.student_count ?? 0}</td>
                      <td>
                        <StatusBadge value={school.status} />
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{formatDate(school.created_at)}</td>
                      <td>
                        <Link
                          to={`/academy/schools/${school.id}`}
                          className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:text-brand-800"
                        >
                          View <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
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
