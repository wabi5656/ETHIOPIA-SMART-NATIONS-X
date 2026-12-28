import React from 'react';
import { Bell, Check, MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Language, UserRole, WorkspaceData } from '../../types/uems.ts';
import { computeStudentMetrics, formatCurrency } from '../../utils/academicMath.ts';

interface ParentCommViewProps {
  workspace: WorkspaceData;
  lang: Language;
  currentRole: UserRole;
  onMarkNotificationRead: (id: string) => Promise<boolean>;
}

export const ParentCommView: React.FC<ParentCommViewProps> = ({
  workspace,
  currentRole,
  onMarkNotificationRead,
}) => {
  const { t } = useTranslation();
  const studentMap = new Map(workspace.students.map((s) => [s.id, s]));

  return (
    <div className="space-y-6">
      {/* Scope Notice when testing Parent vs Staff */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.parentPortalTitle')}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t(`roles.${currentRole}`, currentRole)}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {workspace.notifications.filter((n) => !n.read).length} {t('uems.unreadAlerts')}
          </span>
        </div>
      </div>

      {/* Linked Student Snapshots */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {workspace.students.slice(0, currentRole === 'parent' ? workspace.students.length : 4).map((stu) => {
          const m = computeStudentMetrics(stu.id, workspace.marks, workspace.attendance, workspace.invoices);
          return (
            <div
              key={stu.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {stu.studentCode} · {stu.gradeLevel}-{stu.section}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">{stu.fullName}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t('uems.guardianName')}: {stu.guardianName}</p>
                </div>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{stu.status}</span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('uems.gpaCol')}</span>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {m.markCount > 0 ? m.gpa.toFixed(2) : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('uems.attendanceCol')}</span>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {m.attendancePercent}%
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('uems.balanceCol')}</span>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatCurrency(m.outstandingBalance)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Split: Notifications & Behaviour Updates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
            <Bell className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('uems.automatedNotifications')}</h3>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {workspace.notifications.length === 0 ? (
              <p className="py-6 text-sm text-slate-500">{t('common.noData')}</p>
            ) : (
              workspace.notifications.map((n) => (
                <div key={n.id} className="flex items-start justify-between gap-4 py-3.5 first:pt-1 last:pb-1">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">{n.createdAt}</span>
                      <span aria-hidden="true">·</span>
                      <span className={n.read ? 'text-slate-400' : 'font-medium text-blue-700 dark:text-blue-400'}>
                        {n.read ? t('uems.markRead') : t('uems.unreadAlerts')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void onMarkNotificationRead(n.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0"
                    >
                      <Check className="h-3 w-3" />
                      <span>{t('uems.markRead')}</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
            <MessageSquare className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.behaviourFeed')}
            </h3>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {workspace.behaviourNotes
              .filter((b) => b.visibility === 'parent_director_admin')
              .map((note) => {
                const stu = studentMap.get(note.studentId);
                return (
                  <div key={note.id} className="py-3.5 first:pt-1 last:pb-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {stu?.fullName || note.studentId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-amber-700 dark:text-amber-400">{note.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{note.createdAt}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{note.factualNote}</p>
                    {note.followUp && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Follow-up: {note.followUp}</p>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      </div>
    </div>
  );
};
