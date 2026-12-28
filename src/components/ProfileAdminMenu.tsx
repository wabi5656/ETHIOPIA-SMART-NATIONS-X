import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  Database,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HardDriveDownload,
  Lock,
  LogOut,
  Settings,
  Shield,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import type {
  AuthState,
  ModuleKey,
  ProfileAdminMenuPermission,
  UserRole,
} from '../types/uems.ts';

interface ProfileAdminMenuProps {
  authState: AuthState;
  permissions: ProfileAdminMenuPermission[];
  onNavigate: (mod: ModuleKey) => void;
  onOpenAuthModal: () => void;
  onLogout: () => void;
}

const ADMIN_ROLES = new Set<UserRole>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
]);

const MENU_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  institution_admin: Building2,
  user_management: UserCog,
  staff_management: Users,
  student_management: GraduationCap,
  teacher_management: Users,
  department_management: BookOpen,
  academic_management: BookOpen,
  permission_management: Lock,
  security_dashboard: Shield,
  activity_monitoring: Activity,
  backup_recovery: HardDriveDownload,
  institutional_settings: Settings,
  reports_analytics: BarChart3,
};

export const ProfileAdminMenu: React.FC<ProfileAdminMenuProps> = ({
  authState,
  permissions,
  onNavigate,
  onOpenAuthModal,
  onLogout,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const role = authState.role;
  const isOwner = role === 'national_admin';
  const isAdmin = ADMIN_ROLES.has(role);

  const visibleAdminItems = permissions.filter((item) => {
    if (isOwner) return true;
    if (!isAdmin) return false;
    if (!item.enabledGlobally) return false;
    if (authState.schoolId && item.disabledSchoolIds.includes(authState.schoolId)) return false;
    return item.allowedRoles.includes(role);
  });

  const personalItems: Array<{ label: string; module: ModuleKey; icon: React.ComponentType<{ className?: string }> }> = [
    { label: 'My Digital Identity', module: 'national-id', icon: ShieldCheck },
    { label: 'My Employee Profile', module: 'uems-infinity', icon: Users },
    { label: 'My Teacher Profile', module: 'teachers', icon: Users },
    { label: 'My Student Profile', module: 'students', icon: GraduationCap },
    { label: 'My Academic Documents', module: 'smart-documents', icon: FileText },
    { label: 'My Professional Certificates', module: 'certificates', icon: Award },
    { label: 'My Employment Records', module: 'smart-documents', icon: FileSpreadsheet },
    { label: 'My Academic Transcript', module: 'academic-records', icon: FileSpreadsheet },
    { label: 'My Verification Status', module: 'smart-documents', icon: ShieldCheck },
    { label: 'My Digital Archive', module: 'smart-documents', icon: Database },
    { label: 'My Download Center', module: 'smart-documents', icon: HardDriveDownload },
    { label: 'My Account Security', module: 'security', icon: Lock },
  ];

  const go = (mod: ModuleKey) => {
    setOpen(false);
    onNavigate(mod);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <UserCog className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="max-w-[140px] truncate">{authState.userName}</span>
        <ChevronDown className="h-3 w-3 opacity-60" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 max-h-[80vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900 z-50"
        >
          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {authState.userName}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {authState.role.replace(/_/g, ' ')}
              {authState.schoolId ? ` · ${authState.schoolId}` : ''}
            </p>
          </div>

          <div className="py-1.5">
            <p className="px-3 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Profile & Digital Records
            </p>
            <div className="grid grid-cols-1 gap-0.5">
              {personalItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onClick={() => go(item.module)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {visibleAdminItems.length > 0 && (
            <div className="border-t border-slate-100 py-1.5 dark:border-slate-800">
              <p className="px-3 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Administration & Management
              </p>
              <div className="grid grid-cols-1 gap-0.5">
                {visibleAdminItems.map((item) => {
                  const Icon = MENU_ICON_MAP[item.menuKey] || Settings;
                  return (
                    <button
                      key={item.menuKey}
                      type="button"
                      role="menuitem"
                      onClick={() => go(item.moduleKey)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {!item.enabledGlobally && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400">Off</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 pt-1.5 flex items-center gap-1.5 px-1.5 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAuthModal();
              }}
              className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Account / MFA
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
