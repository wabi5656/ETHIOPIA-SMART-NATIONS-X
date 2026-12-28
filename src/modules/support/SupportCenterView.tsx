import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, HelpCircle, LifeBuoy, MessageSquarePlus, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AuthState,
  ModuleKey,
  SupportTicketRecord,
  SupportTicketStatus,
  WorkspaceData,
} from '../../types/uems.ts';

interface SupportCenterViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData;
  onRefresh: () => Promise<void>;
  onRequestAuth: () => void;
}

const SUPPORT_GUIDES = [
  {
    id: 'guide-photo',
    title: 'Student Profile Photo Upload & Reuse',
    route: '/uems/students',
    steps:
      'Open Students -> Enroll Student or inspect any learner -> upload a portrait photo. It appears automatically at the upper-left corner of Rosters, Transcripts, Transfer Sheets, Certificates, and ID Cards.',
  },
  {
    id: 'guide-marks',
    title: 'Continuous Assessment & Transfer Sheet Approval',
    route: '/uems/academic-records',
    steps:
      'Teachers record Continuous Assessment (5+5+10+5+10+5 = 40), Mid (/20), and Final (/40) as Draft, then Submit Transfer Sheet. Administrators/Directors approve before marks count toward official GPA and Rank.',
  },
  {
    id: 'guide-hierarchy',
    title: 'Multi-Level Admin Delegation & Upward Escalation',
    route: '/system/master-governance',
    steps:
      'Root ADMIN-A grants CREATE_ADMIN delegations to regional/zonal nodes. Every escalated comment automatically traverses upward through the ancestor chain to ADMIN-A and is sealed in a SHA-256 hash chain.',
  },
];

const SUPPORT_FAQS = [
  {
    q: 'Why do unapproved marks not appear on student transcripts or class ranking?',
    a: 'UEMS X enforces an academic integrity gate: only marks with status APPROVED count toward official averages, semester totals, rankings, and issued certificates.',
  },
  {
    q: 'Are Student Behavior grades (A, B, C) calculated from test scores?',
    a: 'No. Behavior & Character observations are logged independently by teachers with factual notes, reviewed by the school committee, and displayed on official documents only when approved.',
  },
  {
    q: 'Can sections like Grade 11 S1 and Grade 11 S2 be analyzed separately?',
    a: 'Yes. The Section Analysis engine locks queries to an exact Grade + Section pair so Male/Female score-band metrics never mix sections.',
  },
];

export const SupportCenterView: React.FC<SupportCenterViewProps> = ({
  auth,
  token,
  workspace,
  onRefresh,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [tickets, setTickets] = useState<SupportTicketRecord[]>(workspace.supportTickets || []);
  const [category, setCategory] = useState<SupportTicketRecord['category']>('MODULE_HELP');
  const [priority, setPriority] = useState<SupportTicketRecord['priority']>('MEDIUM');
  const [relatedModuleKey, setRelatedModuleKey] = useState<ModuleKey>('academic-records');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const isSupportOfficer =
    auth.role === 'national_admin' || auth.role === 'regional_admin' || auth.role === 'public_servant';

  const loadTickets = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/support/tickets', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { tickets: SupportTicketRecord[] };
        setTickets(data.tickets);
      }
    } catch {
      // keep existing workspace tickets
    }
  }, [token]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          category,
          priority,
          relatedModuleKey,
          subject,
          description,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ticket?: SupportTicketRecord; error?: string };
      setBusy(false);
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not create support ticket.' });
        return;
      }
      setSubject('');
      setDescription('');
      setFeedback({ type: 'ok', text: `Support ticket ${data.ticket?.ticketCode} created.` });
      await loadTickets();
      await onRefresh();
    } catch {
      setBusy(false);
      setFeedback({ type: 'err', text: 'Network error submitting ticket.' });
    }
  };

  const handleUpdateStatus = async (id: string, status: SupportTicketStatus) => {
    if (!token) return;
    const res = await fetch(`/api/support/tickets/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await loadTickets();
      await onRefresh();
    }
  };

  const handleReply = async (id: string) => {
    if (!token) return;
    const msg = (replyDrafts[id] || '').trim();
    if (!msg) return;
    const res = await fetch(`/api/support/tickets/${id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message: msg }),
    });
    if (res.ok) {
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      await loadTickets();
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <LifeBuoy className="mt-0.5 h-6 w-6 text-emerald-700 dark:text-emerald-400" />
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {t('support.title')}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t('support.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* User Guides + FAQs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <BookOpen className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('support.guidesTitle')}
            </h3>
          </div>
          <div className="mt-4 space-y-4">
            {SUPPORT_GUIDES.map((g) => (
              <div key={g.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{g.title}</p>
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">{g.route}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{g.steps}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <HelpCircle className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('support.faqTitle')}
            </h3>
          </div>
          <div className="mt-4 space-y-4">
            {SUPPORT_FAQS.map((item) => (
              <div key={item.q} className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.q}</p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Submit Ticket + Active Ticket Queue */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmitTicket}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
        >
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('support.newTicketTitle')}
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicketRecord['category'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="MODULE_HELP">Module Assistance</option>
              <option value="BUG_REPORT">Bug Report</option>
              <option value="FEATURE_REQUEST">Feature Request</option>
              <option value="ACCOUNT_RECOVERY">Account Recovery</option>
              <option value="USER_GUIDE">User Guide Request</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as SupportTicketRecord['priority'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </select>
          </div>
          <select
            value={relatedModuleKey}
            onChange={(e) => setRelatedModuleKey(e.target.value as ModuleKey)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="academic-records">UEMS Academic Records (/uems/academic-records)</option>
            <option value="students">Students Registry (/uems/students)</option>
            <option value="master-governance">Master Governance (/system/master-governance)</option>
            <option value="national-id">Digital Identity Fayda (/sectors/identity-fayda)</option>
            <option value="smart-call-x">Ethiopia Smart Call X (/system/smart-call-x)</option>
          </select>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Ticket Subject..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <textarea
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue, affected student/module, or assistance needed..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>{token ? t('support.submitTicketBtn') : t('common.login')}</span>
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('support.ticketsQueueTitle')} ({tickets.length})
            </h3>
          </div>
          {!token ? (
            <p className="py-6 text-sm text-slate-500">{t('common.authRequired')}</p>
          ) : tickets.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">{t('common.noData')}</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {tickets.map((tk) => (
                <div key={tk.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {tk.ticketCode}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{tk.subject}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {isSupportOfficer ? (
                        <select
                          value={tk.status}
                          onChange={(e) => void handleUpdateStatus(tk.id, e.target.value as SupportTicketStatus)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="ASSIGNED">ASSIGNED</option>
                          <option value="IN_PROGRESS">IN_PROGRESS</option>
                          <option value="WAITING_FOR_USER">WAITING_FOR_USER</option>
                          <option value="RESOLVED">RESOLVED</option>
                          <option value="CLOSED">CLOSED</option>
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-xs uppercase text-slate-600">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          {tk.status}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{tk.description}</p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {tk.category} · {tk.priority} · By {tk.creatorName} ({tk.createdAt})
                  </p>
                  {tk.messages.length > 0 && (
                    <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                      {tk.messages.map((m) => (
                        <div key={m.id}>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{m.senderName}:</span>{' '}
                          <span className="text-slate-700 dark:text-slate-300">{m.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={replyDrafts[tk.id] || ''}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                      placeholder="Write reply..."
                      className="flex-1 rounded border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => void handleReply(tk.id)}
                      className="rounded border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
