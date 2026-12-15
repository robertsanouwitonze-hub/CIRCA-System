import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Megaphone, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { Alert, Badge, Button, Card, EmptyState, Loading, PageHeader } from '../../components/ui';
import { formatDateTime, initials, relativeTime } from '../../lib/format';

export default function ParentAnnouncements() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.parent.announcements();
      setAnnouncements(Array.isArray(data?.announcements) ? data.announcements : []);
    } catch (err) {
      setAnnouncements([]);
      setError(err.message || 'Announcements could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (id) => {
    setExpanded((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const allExpanded = useMemo(
    () => announcements.length > 0 && announcements.every((item) => expanded.includes(item.id)),
    [announcements, expanded]
  );

  const toggleAll = () => {
    setExpanded(allExpanded ? [] : announcements.map((item) => item.id));
  };

  return (
    <>
      <PageHeader
        eyebrow="Parent portal"
        title="Announcements"
        subtitle="Notices published by your school for parents and guardians."
        actions={
          <>
            {announcements.length > 0 && (
              <Button variant="secondary" onClick={toggleAll}>
                {allExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {allExpanded ? 'Collapse all' : 'Expand all'}
              </Button>
            )}
            <Button variant="secondary" onClick={load} disabled={loading}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Announcements could not be loaded">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </Alert>
      ) : loading ? (
        <Loading label="Loading announcements…" />
      ) : announcements.length === 0 ? (
        <Card>
          <EmptyState
            icon={Megaphone}
            title="No announcements yet"
            description="When your school publishes a notice for parents, it will appear here."
          />
        </Card>
      ) : (
        <ul className="space-y-3">
          {announcements.map((item) => {
            const isOpen = expanded.includes(item.id);
            const hasBody = Boolean(item.body && item.body.trim());
            return (
              <li key={item.id}>
                <Card bodyClassName="p-0">
                  <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-800">
                      {initials(item.author_name || 'School office')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-bold text-navy-900">{item.title || 'Untitled announcement'}</h2>
                        {item.school_name && <Badge tone="slate">{item.school_name}</Badge>}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {item.author_name || 'School office'} · {relativeTime(item.created_at) || formatDateTime(item.created_at)}
                      </p>
                      {hasBody ? (
                        <>
                          <p
                            className={
                              isOpen
                                ? 'mt-2 whitespace-pre-line text-[13px] leading-relaxed text-slate-700'
                                : 'mt-2 line-clamp-2 whitespace-pre-line text-[13px] leading-relaxed text-slate-700'
                            }
                          >
                            {item.body}
                          </p>
                          <button
                            type="button"
                            onClick={() => toggle(item.id)}
                            aria-expanded={isOpen}
                            className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-brand-700 hover:underline"
                          >
                            {isOpen ? 'Show less' : 'Read more'}
                            {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </>
                      ) : (
                        <p className="mt-2 text-[13px] italic text-slate-400">No further details were provided.</p>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
