import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, CheckCheck, Send } from 'lucide-react';
import type { AuthState, NotificationItem, UserRole } from '../../types/uems.ts';

interface NotificationsCenterViewProps {
  auth: AuthState;
  notifications: NotificationItem[];
  onBroadcastNotification: (payload: {
    title: string;
    message: string;
    recipientRole: UserRole;
    schoolId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onMarkRead: (id: string) => Promise<boolean>;
  onRequireAuth: () => void;
}

export const NotificationsCenterView: React.FC<NotificationsCenterViewProps> = ({
  auth,
  notifications,
  onBroadcastNotification,
  onMarkRead,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [recipientRole, setRecipientRole] = useState<UserRole>('national_admin');
  const [busy, setBusy] = useState(false);

  const canBroadcast = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'teacher',
    'university_admin',
  ].includes(auth.role);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    const res = await onBroadcastNotification({
      title: title.trim(),
      message: message.trim(),
      recipientRole,
      schoolId: 'national',
    });
    setBusy(false);
    if (res.ok) {
      setTitle('');
      setMessage('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('notificationsCenter.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('notificationsCenter.subtitle')}
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {notifications.filter((n) => !n.read).length} / {notifications.length}
        </span>
      </div>

      {canBroadcast && (
        <form
          onSubmit={handleBroadcast}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Send className="h-4 w-4 text-emerald-600" />
            <span>{t('notificationsCenter.dispatchTitle')}</span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('dashboard.headlinePlaceholder')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 md:col-span-2"
            />
            <select
              value={recipientRole}
              onChange={(e) => setRecipientRole(e.target.value as UserRole)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="national_admin">{t('auth.roleOrganization')}</option>
              <option value="director">{t('auth.roleTeacher')}</option>
              <option value="teacher">{t('auth.roleTeacher')}</option>
              <option value="student">{t('auth.roleStudent')}</option>
              <option value="parent">{t('auth.roleParent')}</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('dashboard.summaryPlaceholder')}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {t('notificationsCenter.sendAlertBtn')}
            </button>
          </div>
        </form>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">{t('notificationsCenter.noNotifications')}</p>
          ) : (
            notifications.map((item) => (
              <div key={item.id} className="flex flex-col justify-between gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    <Bell className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="uppercase">{item.recipientRole.replace(/_/g, ' ')}</span>
                    <span>·</span>
                    <span className="tabular-nums">{item.createdAt}</span>
                    <span>·</span>
                    <span className={item.read ? 'text-slate-400' : 'font-semibold text-emerald-700 dark:text-emerald-400'}>
                      {item.read ? t('common.verified') : t('common.pending')}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{item.message}</p>
                </div>

                {!item.read && (
                  <button
                    type="button"
                    onClick={() => void onMarkRead(item.id)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{t('notificationsCenter.markReadBtn')}</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
