import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Inbox,
  Mail,
  MessageSquare,
  PenSquare,
  RefreshCw,
  Send,
  Search,
  UserRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime, initials, relativeTime } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
  cn,
  useToast,
} from '../../components/ui';

function NewMessageModal({ open, onClose, onSent }) {
  const toast = useToast();
  const [contacts, setContacts] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [contactError, setContactError] = useState(null);
  const [form, setForm] = useState({ recipient_id: '', subject: '', body: '' });
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);

  const loadContacts = useCallback(async () => {
    setLoadingContacts(true);
    setContactError(null);
    try {
      const data = await api.comms.directory();
      setContacts(data?.contacts || []);
    } catch (err) {
      setContactError(err.message || 'Your contacts could not be loaded.');
    } finally {
      setLoadingContacts(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setForm({ recipient_id: '', subject: '', body: '' });
    setErrors({});
    loadContacts();
  }, [open, loadContacts]);

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.recipient_id) nextErrors.recipient_id = 'Choose who this message is for.';
    if (!form.body.trim()) nextErrors.body = 'Write your message.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSending(true);
    try {
      const result = await api.comms.sendMessage({
        recipient_id: form.recipient_id,
        subject: form.subject,
        body: form.body,
      });
      toast('Message sent.');
      onSent?.(result);
      onClose();
    } catch (err) {
      toast(err.message || 'The message could not be sent.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New message"
      description="Messages stay inside CIRCA and are only visible to you and the recipient."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={sending}>
            <Send className="h-4 w-4" /> Send message
          </Button>
        </>
      }
    >
      {loadingContacts ? (
        <Loading label="Loading contacts…" />
      ) : contactError ? (
        <div>
          <Alert tone="error" title="Contacts unavailable">
            {contactError}
          </Alert>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={loadContacts}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </div>
        </div>
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title="No contacts available"
          description="Once colleagues or guardians are added to your school they will appear here."
        />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="To" htmlFor="recipient_id" required error={errors.recipient_id}>
            <Select
              id="recipient_id"
              value={form.recipient_id}
              onChange={(event) => {
                setForm((current) => ({ ...current, recipient_id: event.target.value }));
                if (errors.recipient_id) setErrors((current) => ({ ...current, recipient_id: undefined }));
              }}
            >
              <option value="">Select a recipient</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {[contact.full_name, contact.role_label].filter(Boolean).join(' — ')}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Subject" htmlFor="subject" hint="Optional, but it helps the recipient prioritise.">
            <Input
              id="subject"
              value={form.subject}
              onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))}
              placeholder="e.g. Absence follow-up for Grade 4 learner"
            />
          </Field>
          <Field label="Message" htmlFor="body" required error={errors.body}>
            <Textarea
              id="body"
              rows={6}
              value={form.body}
              onChange={(event) => {
                setForm((current) => ({ ...current, body: event.target.value }));
                if (errors.body) setErrors((current) => ({ ...current, body: undefined }));
              }}
              placeholder="Write your message…"
            />
          </Field>
        </form>
      )}
    </Modal>
  );
}

export default function Messages() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const threadParam = searchParams.get('thread') || '';

  const [threads, setThreads] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [filter, setFilter] = useState('');

  const [activeId, setActiveId] = useState(threadParam);
  const [messages, setMessages] = useState([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [composing, setComposing] = useState(false);
  const endRef = useRef(null);

  const loadThreads = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const data = await api.comms.messages();
      setThreads(data?.threads || []);
    } catch (err) {
      setListError(err.message || 'Your conversations could not be loaded.');
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (threadParam && threadParam !== activeId) setActiveId(threadParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadParam]);

  const openThread = useCallback(
    (threadId) => {
      setActiveId(threadId);
      setReply('');
      setSearchParams(threadId ? { thread: threadId } : {}, { replace: true });
    },
    [setSearchParams]
  );

  const loadThread = useCallback(async (threadId) => {
    if (!threadId) return;
    setThreadLoading(true);
    setThreadError(null);
    try {
      const data = await api.comms.thread(threadId);
      setMessages(data?.messages || []);
    } catch (err) {
      setMessages([]);
      setThreadError(err.message || 'This conversation could not be loaded.');
    } finally {
      setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setThreadError(null);
      return;
    }
    loadThread(activeId);
  }, [activeId, loadThread]);

  useEffect(() => {
    if (endRef.current && endRef.current.scrollIntoView) {
      endRef.current.scrollIntoView({ block: 'end' });
    }
  }, [messages, threadLoading]);

  const activeThread = threads.find((thread) => thread.thread_id === activeId);
  const otherName = activeThread?.other_name || messages[messages.length - 1]?.sender_name || 'Conversation';

  const sendReply = async (event) => {
    event.preventDefault();
    if (!activeId || !reply.trim()) return;
    setSending(true);
    try {
      await api.comms.reply(activeId, { body: reply });
      setReply('');
      await loadThread(activeId);
      await loadThreads();
    } catch (err) {
      toast(err.message || 'Your reply could not be sent.', 'error');
    } finally {
      setSending(false);
    }
  };

  const visibleThreads = threads.filter((thread) => {
    if (!filter.trim()) return true;
    const term = filter.trim().toLowerCase();
    return (
      String(thread.other_name || '').toLowerCase().includes(term) ||
      String(thread.subject || '').toLowerCase().includes(term) ||
      String(thread.last_message || '').toLowerCase().includes(term)
    );
  });

  const totalUnread = threads.reduce((sum, thread) => sum + (Number(thread.unread) || 0), 0);

  return (
    <div>
      <PageHeader
        eyebrow="Communication"
        title="Messages"
        subtitle="Private conversations with colleagues, guardians and CIRCA staff."
        actions={
          <>
            <Button variant="secondary" onClick={loadThreads} disabled={listLoading}>
              <RefreshCw className={cn('h-4 w-4', listLoading && 'animate-spin')} /> Refresh
            </Button>
            <Button onClick={() => setComposing(true)}>
              <PenSquare className="h-4 w-4" /> New message
            </Button>
          </>
        }
      />

      <Card padded={false} className="overflow-hidden">
        <div className="grid lg:grid-cols-[320px_minmax(0,1fr)]">
          {/* Conversation list */}
          <div className={cn('min-w-0 border-slate-200 lg:flex lg:flex-col lg:border-r', activeId ? 'hidden' : 'block lg:flex')}>
            <div className="border-b border-slate-100 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-navy-900">
                  Inbox {totalUnread > 0 && <Badge tone="red">{totalUnread} unread</Badge>}
                </p>
              </div>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  placeholder="Search conversations"
                  className="pl-9"
                  aria-label="Search conversations"
                />
              </div>
            </div>

            <div className="max-h-[560px] flex-1 overflow-y-auto">
              {listLoading ? (
                <Loading label="Loading conversations…" />
              ) : listError ? (
                <div className="p-4">
                  <Alert tone="error" title="Inbox unavailable">
                    {listError}
                  </Alert>
                  <div className="mt-3">
                    <Button variant="secondary" size="sm" onClick={loadThreads}>
                      <RefreshCw className="h-4 w-4" /> Try again
                    </Button>
                  </div>
                </div>
              ) : visibleThreads.length === 0 ? (
                <EmptyState
                  icon={Inbox}
                  title={threads.length ? 'No matching conversations' : 'Your inbox is empty'}
                  description={
                    threads.length
                      ? 'Try a different name or subject.'
                      : 'Start a conversation with a colleague, guardian or CIRCA staff member.'
                  }
                  action={
                    threads.length ? null : (
                      <Button size="sm" onClick={() => setComposing(true)}>
                        <PenSquare className="h-4 w-4" /> New message
                      </Button>
                    )
                  }
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {visibleThreads.map((thread) => {
                    const selected = thread.thread_id === activeId;
                    return (
                      <li key={thread.thread_id}>
                        <button
                          type="button"
                          onClick={() => openThread(thread.thread_id)}
                          className={cn(
                            'w-full px-4 py-3 text-left transition hover:bg-slate-50',
                            selected && 'bg-brand-50/70 hover:bg-brand-50'
                          )}
                        >
                          <div className="flex items-start gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 text-[12px] font-bold text-brand-800">
                              {initials(thread.other_name)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="truncate text-[13px] font-bold text-navy-900">{thread.other_name || 'Unknown sender'}</p>
                                <span className="shrink-0 text-[11px] text-slate-400">{relativeTime(thread.last_at)}</span>
                              </div>
                              <p className="truncate text-[12px] font-semibold text-slate-700">{thread.subject || '(no subject)'}</p>
                              <div className="flex items-center gap-2">
                                <p className="truncate text-[12px] text-slate-500">{thread.last_message || ''}</p>
                                {thread.unread > 0 && <Badge tone="red">{thread.unread}</Badge>}
                              </div>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Conversation */}
          <div className={cn('min-w-0', activeId ? 'block' : 'hidden lg:block')}>
            {!activeId ? (
              <EmptyState
                icon={MessageSquare}
                title="Select a conversation"
                description="Choose a conversation from the list to read and reply, or start a new message."
                action={
                  <Button size="sm" onClick={() => setComposing(true)}>
                    <PenSquare className="h-4 w-4" /> New message
                  </Button>
                }
              />
            ) : (
              <div className="flex min-h-[520px] flex-col">
                <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => openThread('')}
                    className="rounded-md p-1.5 text-navy-800 hover:bg-slate-100 lg:hidden"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 text-[12px] font-bold text-brand-800">
                    {initials(otherName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold text-navy-900">{otherName}</p>
                    <p className="truncate text-[11px] text-slate-500">{activeThread?.subject || messages[0]?.subject || '(no subject)'}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => loadThread(activeId)} disabled={threadLoading}>
                    <RefreshCw className={cn('h-4 w-4', threadLoading && 'animate-spin')} />
                  </Button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-4 py-4" style={{ maxHeight: '420px' }}>
                  {threadLoading ? (
                    <Loading label="Loading conversation…" />
                  ) : threadError ? (
                    <Alert tone="error" title="Conversation unavailable">
                      {threadError}
                    </Alert>
                  ) : messages.length === 0 ? (
                    <EmptyState icon={Mail} title="No messages in this conversation yet" description="Send the first reply below." />
                  ) : (
                    messages.map((message) => {
                      const mine = message.sender_id === user?.id;
                      return (
                        <div key={message.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                          <div
                            className={cn(
                              'max-w-[85%] rounded-xl px-3.5 py-2.5 text-[13px] shadow-sm ring-1',
                              mine
                                ? 'bg-brand-600 text-white ring-brand-700/20'
                                : 'bg-white text-navy-900 ring-slate-200'
                            )}
                          >
                            {!mine && (
                              <p className="mb-0.5 text-[11px] font-semibold text-slate-500">{message.sender_name || 'Sender'}</p>
                            )}
                            <p className="whitespace-pre-line leading-relaxed">{message.body}</p>
                            <p className={cn('mt-1 text-[10px]', mine ? 'text-brand-100' : 'text-slate-400')}>
                              {formatDateTime(message.created_at)}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={endRef} />
                </div>

                <form onSubmit={sendReply} className="border-t border-slate-100 px-4 py-3">
                  <div className="flex items-end gap-2">
                    <Textarea
                      rows={2}
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault();
                          if (reply.trim() && !sending) sendReply(event);
                        }
                      }}
                      placeholder="Write a reply… (Enter to send, Shift + Enter for a new line)"
                      aria-label="Reply"
                      disabled={threadLoading || Boolean(threadError)}
                    />
                    <Button type="submit" loading={sending} disabled={!reply.trim() || Boolean(threadError)}>
                      <Send className="h-4 w-4" /> Send
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </Card>

      <NewMessageModal
        open={composing}
        onClose={() => setComposing(false)}
        onSent={async (result) => {
          await loadThreads();
          const threadId = result?.thread_id || result?.id;
          if (threadId) openThread(threadId);
        }}
      />
    </div>
  );
}
