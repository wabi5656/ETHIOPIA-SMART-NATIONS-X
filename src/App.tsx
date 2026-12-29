import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Boxes,
  Briefcase,
  Building2,
  Bus,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Cloud,
  Code2,
  Compass,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Download,
  Droplets,
  ExternalLink,
  Factory,
  FileArchive,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  FlaskConical,
  FolderArchive,
  FolderSearch,
  Github,
  Globe,
  GraduationCap,
  HardDriveDownload,
  HeartHandshake,
  HeartPulse,
  Info,
  Landmark,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Lightbulb,
  Lock,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  PhoneCall,
  Radar,
  RefreshCw,
  Scale,
  School as SchoolIcon,
  Search,
  Server,
  Settings,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sprout,
  Sun,
  Truck,
  UserCog,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { PREVIEW_WORKSPACE } from './data/previewWorkspace.ts';
import { MASTER_PLAN_CATALOG } from './data/masterPlanCatalog.ts';
import { ETHIO_SMART_SUITE_CATALOG } from './data/ethioSmartSuiteCatalog.ts';
import type { SmartSuiteToolId } from './types/ethioSmartSuite.ts';
import { AdminAuthModal, type AuthModalMode } from './components/AdminAuthModal.tsx';
import { EsnxLogoMark } from './components/EsnxLogoMark.tsx';
import { LaunchSplashOverlay } from './components/LaunchSplashOverlay.tsx';
import {
  applyTranslationOverrides,
  getAvailableLanguages,
  getStoredLanguage,
  registerCustomLanguagePack,
  setAppLanguage,
} from './i18n/i18n.ts';
import { SmartCallXView } from './modules/callx/SmartCallXView.tsx';
import { ServerStatusView } from './modules/server-status/ServerStatusView.tsx';
import { AboutLegalView } from './modules/about/AboutLegalView.tsx';
import { AcademicRecordsView } from './modules/academic-records/AcademicRecordsView.tsx';
import { AcademicManagementView } from './modules/academics/AcademicManagementView.tsx';
import { AIAssistantView } from './modules/ai-assistant/AIAssistantView.tsx';
import { AnalyticsView } from './modules/analytics/AnalyticsView.tsx';
import { BiometricView } from './modules/biometric/BiometricView.tsx';
import { CertificatesView } from './modules/certificates/CertificatesView.tsx';
import { CommandCenterView } from './modules/command-center/CommandCenterView.tsx';
import { SystemTestingView } from './modules/command-center/SystemTestingView.tsx';
import { DashboardView } from './modules/dashboard/DashboardView.tsx';
import { ELearningView } from './modules/e-learning/ELearningView.tsx';
import { EducationBridgeView } from './modules/esnx/EducationBridgeView.tsx';
import { EmploymentSkillsView } from './modules/esnx/EmploymentSkillsView.tsx';
import { InnovationHubView } from './modules/esnx/InnovationHubView.tsx';
import { NationalServicesView } from './modules/esnx/NationalServicesView.tsx';
import { NotificationsCenterView } from './modules/esnx/NotificationsCenterView.tsx';
import { PublicGovernanceView } from './modules/esnx/PublicGovernanceView.tsx';
import { SmartAgricultureView } from './modules/esnx/SmartAgricultureView.tsx';
import { UserProfilesView } from './modules/esnx/UserProfilesView.tsx';
import { WaterMarketplaceTourismView } from './modules/esnx/WaterMarketplaceTourismView.tsx';
import { ExaminationsView } from './modules/examinations/ExaminationsView.tsx';
import { FayidaKooView } from './modules/fayida-koo/FayidaKooView.tsx';
import { FinanceView } from './modules/finance/FinanceView.tsx';
import { NationalIdentityView } from './modules/national-id/NationalIdentityView.tsx';
import { ParentCommView } from './modules/parent-comm/ParentCommView.tsx';
import { GlobalPassportView } from './modules/passport/GlobalPassportView.tsx';
import { AppAnalyzerProView } from './modules/app-analyzer/AppAnalyzerProView.tsx';
import { OfflineDevStudioView } from './modules/dev-studio/OfflineDevStudioView.tsx';
import { RegistrationView, type ActivationSlip } from './modules/registration/RegistrationView.tsx';
import { ScholarshipsView } from './modules/scholarships/ScholarshipsView.tsx';
import { SecurityAuditView } from './modules/security/SecurityAuditView.tsx';
import { SettingsOfflineView } from './modules/settings/SettingsOfflineView.tsx';
import { StudentsView } from './modules/students/StudentsView.tsx';
import { TeachersView } from './modules/teachers/TeachersView.tsx';
import { MasterGovernanceView } from './modules/governance/MasterGovernanceView.tsx';
import { UemsInfinityView } from './modules/infinity/UemsInfinityView.tsx';
import { UemsSuperEcosystemView } from './modules/super-ecosystem/UemsSuperEcosystemView.tsx';
import { UemsGlobalNetworkView } from './modules/global-network/UemsGlobalNetworkView.tsx';
import { EnterpriseControlView } from './modules/enterprise/EnterpriseControlView.tsx';
import { SmartDocumentsView } from './modules/enterprise/SmartDocumentsView.tsx';
import { AttendanceSecurityView } from './modules/enterprise/AttendanceSecurityView.tsx';
import { DeveloperPortalView } from './modules/enterprise/DeveloperPortalView.tsx';
import { StudentBehaviourView } from './modules/behaviour/StudentBehaviourView.tsx';
import { XBusinessView } from './modules/xbusiness/XBusinessView.tsx';
import { Ethiopia2050View } from './modules/ethiopia2050/Ethiopia2050View.tsx';
import { OnlineDataStorageView } from './modules/online-storage/OnlineDataStorageView.tsx';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import {
  deleteStudentFromCloud,
  loadMirroredStudentsLocally,
  loadStudentsFromCloud,
  mergeStudentLists,
  mirrorStudentsBatchLocally,
  saveStudentToCloud,
  signInGoogleCloudOwner,
  syncAllStudentsToCloud,
} from './lib/studentCloudSync.ts';
import { GlobalLanguageSelector } from './components/GlobalLanguageSelector.tsx';
import { applyGoogleTranslateLanguage } from './utils/googleTranslate.ts';
import { ProfileAdminMenu } from './components/ProfileAdminMenu.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { useNetworkQuality } from './hooks/useNetworkQuality.ts';
import { SupportCenterView } from './modules/support/SupportCenterView.tsx';
import { getRouteForModule, resolveModuleFromPathname } from './utils/routeMap.ts';
import {
  enqueueOfflineOperation,
  readOfflineQueue,
  updateOfflineQueueAfterSync,
  writeOfflineQueue,
  type OfflineQueuedItem,
  type OfflineSyncResult,
} from './utils/offlineVault.ts';

import {
  listStoredPackagesMeta,
  runRetroactiveUpgradeAndAutoActivate,
  ZIP_RUNTIME_EVENT,
} from './utils/zipRuntimeStore.ts';

const ZipCenterView = lazy(() =>
  import('./modules/zip-center/ZipCenterView.tsx').then((m) => ({ default: m.ZipCenterView })),
);
const AllAppZipView = lazy(() =>
  import('./modules/zip-center/AllAppZipView.tsx').then((m) => ({ default: m.AllAppZipView })),
);
const WorkReportsHubView = lazy(() =>
  import('./modules/work-reports/WorkReportsHubView.tsx').then((m) => ({
    default: m.WorkReportsHubView,
  })),
);
const RadarSecurityView = lazy(() =>
  import('./modules/radar/RadarSecurityView.tsx').then((m) => ({
    default: m.RadarSecurityView,
  })),
);
const GitHubCenterView = lazy(() =>
  import('./modules/github-center/GitHubCenterView.tsx').then((m) => ({
    default: m.GitHubCenterView,
  })),
);
const AppUpdateView = lazy(() =>
  import('./modules/app-update/AppUpdateView.tsx').then((m) => ({ default: m.AppUpdateView })),
);
const DevOpsCenterView = lazy(() =>
  import('./modules/devops-center/DevOpsCenterView.tsx').then((m) => ({
    default: m.DevOpsCenterView,
  })),
);
const StudentProtectionView = lazy(() =>
  import('./modules/student-protection/StudentProtectionView.tsx').then((m) => ({
    default: m.StudentProtectionView,
  })),
);
const CloudAccountConnectView = lazy(() =>
  import('./modules/cloud-account/CloudAccountConnectView.tsx').then((m) => ({
    default: m.CloudAccountConnectView,
  })),
);
const DeveloperMasterSpecView = lazy(() =>
  import('./modules/dev-spec/DeveloperMasterSpecView.tsx').then((m) => ({
    default: m.DeveloperMasterSpecView,
  })),
);
const MasterEcosystemView = lazy(() =>
  import('./modules/ecosystem/MasterEcosystemView.tsx').then((m) => ({
    default: m.MasterEcosystemView,
  })),
);
const NationalIntegrationsView = lazy(() =>
  import('./modules/ecosystem/NationalIntegrationsView.tsx').then((m) => ({
    default: m.NationalIntegrationsView,
  })),
);
const SmartHealthHubView = lazy(() =>
  import('./modules/ecosystem/SmartHealthHubView.tsx').then((m) => ({
    default: m.SmartHealthHubView,
  })),
);
const SmartTransportHubView = lazy(() =>
  import('./modules/ecosystem/SmartTransportHubView.tsx').then((m) => ({
    default: m.SmartTransportHubView,
  })),
);
const TourismCultureHubView = lazy(() =>
  import('./modules/ecosystem/TourismCultureHubView.tsx').then((m) => ({
    default: m.TourismCultureHubView,
  })),
);
const EthioSmartSuiteView = lazy(() =>
  import('./modules/smart-suite/EthioSmartSuiteView.tsx').then((m) => ({
    default: m.EthioSmartSuiteView,
  })),
);
const PublicSafetyVaultView = lazy(() =>
  import('./modules/safety/PublicSafetyVaultView.tsx').then((m) => ({
    default: m.PublicSafetyVaultView,
  })),
);
const DeviceProtectView = lazy(() =>
  import('./modules/devices/DeviceProtectView.tsx').then((m) => ({
    default: m.DeviceProtectView,
  })),
);
const JobRadarXView = lazy(() =>
  import('./modules/job-radar/JobRadarXView.tsx').then((m) => ({
    default: m.JobRadarXView,
  })),
);
const LifeTransformationView = lazy(() =>
  import('./modules/life-engine/LifeTransformationView.tsx').then((m) => ({
    default: m.LifeTransformationView,
  })),
);
const UniversalTransitView = lazy(() =>
  import('./modules/transit/UniversalTransitView.tsx').then((m) => ({
    default: m.UniversalTransitView,
  })),
);
const CostOfLivingTenantView = lazy(() =>
  import('./modules/living-tenant/CostOfLivingTenantView.tsx').then((m) => ({
    default: m.CostOfLivingTenantView,
  })),
);
const GlobalMobilityV10View = lazy(() =>
  import('./modules/mobility-v10/GlobalMobilityV10View.tsx').then((m) => ({
    default: m.GlobalMobilityV10View,
  })),
);
const SmartEducationV12View = lazy(() =>
  import('./modules/education-v12/SmartEducationV12View.tsx').then((m) => ({
    default: m.SmartEducationV12View,
  })),
);
const SmartRadarV13View = lazy(() =>
  import('./modules/radar-v13/SmartRadarV13View.tsx').then((m) => ({
    default: m.SmartRadarV13View,
  })),
);
const SafetyRadarV135View = lazy(() =>
  import('./modules/safety-v135/SafetyRadarV135View.tsx').then((m) => ({
    default: m.SafetyRadarV135View,
  })),
);
const QrClassroomAttendanceView = lazy(() =>
  import('./modules/qr-attendance/QrClassroomAttendanceView.tsx').then((m) => ({
    default: m.QrClassroomAttendanceView,
  })),
);
const SmartAppDrawer = lazy(() =>
  import('./modules/launcher/SmartAppDrawer.tsx').then((m) => ({
    default: m.SmartAppDrawer,
  })),
);
const SchoolIntelligenceV2View = lazy(() =>
  import('./modules/school-v2/SchoolIntelligenceV2View.tsx').then((m) => ({
    default: m.SchoolIntelligenceV2View,
  })),
);
const EsnxV3BrainView = lazy(() =>
  import('./modules/esnx-v3/EsnxV3BrainView.tsx').then((m) => ({
    default: m.EsnxV3BrainView,
  })),
);
const OneClickInstallView = lazy(() =>
  import('./modules/install-hub/OneClickInstallView.tsx').then((m) => ({
    default: m.OneClickInstallView,
  })),
);
const MenuControlView = lazy(() =>
  import('./modules/menu-control/MenuControlView.tsx').then((m) => ({
    default: m.MenuControlView,
  })),
);
const SmartMarkListView = lazy(() =>
  import('./modules/smart-marks/SmartMarkListView.tsx').then((m) => ({
    default: m.SmartMarkListView,
  })),
);
const LiveEcosystemStrip = lazy(() =>
  import('./modules/dashboard/LiveEcosystemStrip.tsx').then((m) => ({
    default: m.LiveEcosystemStrip,
  })),
);
import type {
  AiAssistanceEntry,
  ApplicationLinkConfig,
  AttendanceStatus,
  AuthState,
  BehaviourNote,
  DigitalCertificateRecord,
  FeeInvoice,
  FinanceTransaction,
  Language,
  LearningResource,
  ModuleKey,
  Student,
  Teacher,
  UserRole,
  WorkspaceData,
} from './types/uems.ts';

const AZ_SECTOR_NAV: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'agriculture', icon: Sprout },
  { key: 'sector-b', icon: Building2 },
  { key: 'national-services', icon: Globe },
  { key: 'national-id', icon: BadgeCheck },
  { key: 'education-bridge', icon: GraduationCap },
  { key: 'employment', icon: Briefcase },
  { key: 'xbusiness', icon: ShoppingBag },
  { key: 'ethiopia-2050', icon: Compass },
  { key: 'finance', icon: CreditCard },
  { key: 'sector-h', icon: HeartPulse },
  { key: 'sector-i', icon: Lightbulb },
  { key: 'sector-j', icon: Scale },
  { key: 'e-learning', icon: BookOpen },
  { key: 'sector-l', icon: Landmark },
  { key: 'sector-m', icon: Factory },
  { key: 'analytics', icon: BarChart3 },
  { key: 'sector-o', icon: FileCheck2 },
  { key: 'sector-p', icon: MessageSquarePlus },
  { key: 'sector-q', icon: ShieldCheck },
  { key: 'sector-r', icon: FlaskConical },
  { key: 'sector-s', icon: Compass },
  { key: 'sector-t', icon: Truck },
  { key: 'sector-u', icon: Zap },
  { key: 'sector-v', icon: HeartHandshake },
  { key: 'sector-w', icon: Droplets },
  { key: 'sector-x', icon: ShoppingBag },
  { key: 'sector-y', icon: Sparkles },
  { key: 'sector-z', icon: AlertTriangle },
];

const SYSTEM_ADMIN_NAV: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', icon: LayoutDashboard },
  { key: 'master-ecosystem', icon: Compass },
  { key: 'ethio-smart-suite', icon: Sparkles },
  { key: 'ethio-job-radar', icon: Briefcase },
  { key: 'life-transformation-engine', icon: Compass },
  { key: 'cost-of-living-tenant', icon: Scale },
  { key: 'smart-education-x', icon: GraduationCap },
  { key: 'smart-mark-list', icon: FileSpreadsheet },
  { key: 'smart-radar-x', icon: Radar },
  { key: 'safety-radar-v135', icon: ShieldAlert },
  { key: 'qr-attendance-x', icon: ClipboardCheck },
  { key: 'school-intelligence-v2', icon: GraduationCap },
  { key: 'esnx-v3-brain', icon: Sparkles },
  { key: 'national-integrations', icon: Share2 },
  { key: 'smart-health-hub', icon: HeartPulse },
  { key: 'smart-transport-hub', icon: Truck },
  { key: 'global-mobility-x', icon: Bus },
  { key: 'ethio-smart-transit', icon: Truck },
  { key: 'tourism-culture-hub', icon: Landmark },
  { key: 'zip-center', icon: FileArchive },
  { key: 'all-app-zip', icon: FolderArchive },
  { key: 'github-center', icon: Github },
  { key: 'app-update', icon: RefreshCw },
  { key: 'install-hub', icon: Download },
  { key: 'devops-center', icon: Boxes },
  { key: 'server-status', icon: Server },
  { key: 'admin-accounts', icon: UserCog },
  { key: 'student-protection', icon: ShieldCheck },
  { key: 'radar-security', icon: Radar },
  { key: 'public-safety-vault', icon: ShieldAlert },
  { key: 'device-protect-x', icon: Lock },
  { key: 'work-reports-hub', icon: ClipboardCheck },
  { key: 'security', icon: Shield },
  { key: 'menu-control', icon: ShieldCheck },
  { key: 'master-governance', icon: ShieldCheck },
  { key: 'data-management', icon: Database },
  { key: 'backup-recovery', icon: HardDriveDownload },
  { key: 'cloud-account-link', icon: Cloud },
  { key: 'online-data-storage', icon: Cloud },
  { key: 'fayida-koo', icon: Share2 },
  { key: 'smart-call-x', icon: PhoneCall },
  { key: 'notifications', icon: Bell },
  { key: 'settings', icon: WifiOff },
  { key: 'admin-settings', icon: Settings },
  { key: 'admin-reports', icon: BarChart3 },
  { key: 'command-center', icon: Compass },
  { key: 'system-testing', icon: FlaskConical },
  { key: 'app-analyzer', icon: FolderSearch },
  { key: 'offline-dev-studio', icon: Code2 },
  { key: 'developer-master-spec', icon: FileText },
  { key: 'support-center', icon: LifeBuoy },
  { key: 'about-legal', icon: Info },
];

const SYSTEM_ADMIN_GROUPS: { id: string; titleKey: string; keys: ModuleKey[] }[] = [
  {
    id: 'ecosystem-plan',
    titleKey: 'nav.groups.ecosystemPlan',
    keys: ['smart-mark-list', 'school-intelligence-v2', 'esnx-v3-brain', 'smart-education-x', 'smart-radar-x', 'safety-radar-v135', 'qr-attendance-x', 'cost-of-living-tenant', 'ethio-job-radar', 'life-transformation-engine', 'ethio-smart-suite', 'master-ecosystem', 'national-integrations'],
  },
  {
    id: 'health-transport-culture',
    titleKey: 'nav.groups.healthTransportCulture',
    keys: ['smart-health-hub', 'global-mobility-x', 'ethio-smart-transit', 'smart-transport-hub', 'tourism-culture-hub'],
  },
  {
    id: 'build-deploy',
    titleKey: 'nav.groups.buildDeploy',
    keys: ['install-hub', 'zip-center', 'all-app-zip', 'github-center', 'app-update', 'devops-center', 'server-status'],
  },
  {
    id: 'users-safety',
    titleKey: 'nav.groups.usersSafety',
    keys: [
      'admin-accounts',
      'student-protection',
      'radar-security',
      'public-safety-vault',
      'device-protect-x',
      'work-reports-hub',
      'security',
      'menu-control',
      'master-governance',
    ],
  },
  {
    id: 'data-cloud',
    titleKey: 'nav.groups.dataCloud',
    keys: ['cloud-account-link', 'data-management', 'backup-recovery', 'online-data-storage'],
  },
  {
    id: 'comms-market',
    titleKey: 'nav.groups.commsMarket',
    keys: ['fayida-koo', 'smart-call-x', 'notifications'],
  },
  {
    id: 'tools-support',
    titleKey: 'nav.groups.toolsSupport',
    keys: [
      'developer-master-spec',
      'settings',
      'admin-settings',
      'admin-reports',
      'command-center',
      'system-testing',
      'app-analyzer',
      'offline-dev-studio',
      'support-center',
      'about-legal',
    ],
  },
];

const UEMS_EDUCATION_NAV: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'uems-infinity', icon: Cpu },
  { key: 'super-ecosystem', icon: Compass },
  { key: 'global-network', icon: Globe },
  { key: 'enterprise-control', icon: ShieldCheck },
  { key: 'smart-documents', icon: FileText },
  { key: 'attendance-security', icon: ShieldAlert },
  { key: 'developer-portal', icon: Code2 },
  { key: 'student-behaviour', icon: ShieldCheck },
  { key: 'ai-assistant', icon: Bot },
  { key: 'registration', icon: UserPlus },
  { key: 'students', icon: GraduationCap },
  { key: 'school-registration', icon: SchoolIcon },
  { key: 'institutions', icon: Building2 },
  { key: 'teachers', icon: Users },
  { key: 'classes', icon: Layers },
  { key: 'academics', icon: CalendarRange },
  { key: 'biometric', icon: Fingerprint },
  { key: 'examinations', icon: ClipboardCheck },
  { key: 'academic-records', icon: FileSpreadsheet },
  { key: 'smart-mark-list', icon: FileSpreadsheet },
  { key: 'global-passport', icon: Globe },
  { key: 'certificates', icon: Award },
  { key: 'parent-comm', icon: MessageSquare },
  { key: 'scholarships', icon: Sparkles },
];

const UEMS_EDUCATION_GROUPS: { id: string; titleKey: string; keys: ModuleKey[] }[] = [
  {
    id: 'uems-core',
    titleKey: 'nav.groups.uemsCore',
    keys: ['uems-infinity', 'super-ecosystem', 'global-network', 'enterprise-control', 'developer-portal'],
  },
  {
    id: 'uems-admissions',
    titleKey: 'nav.groups.uemsAdmissions',
    keys: ['registration', 'students', 'school-registration', 'institutions'],
  },
  {
    id: 'uems-academics',
    titleKey: 'nav.groups.uemsAcademics',
    keys: ['teachers', 'classes', 'academics', 'ai-assistant'],
  },
  {
    id: 'uems-results',
    titleKey: 'nav.groups.uemsResults',
    keys: ['smart-mark-list', 'examinations', 'academic-records', 'certificates', 'global-passport'],
  },
  {
    id: 'uems-support',
    titleKey: 'nav.groups.uemsSupport',
    keys: ['biometric', 'attendance-security', 'smart-documents', 'student-behaviour', 'parent-comm', 'scholarships'],
  },
];

export default function App() {
  const { t, i18n } = useTranslation();
  const [activeModule, setActiveModule] = useState<ModuleKey>(() => {
    if (typeof window !== 'undefined') {
      return resolveModuleFromPathname(window.location.pathname) || 'dashboard';
    }
    return 'dashboard';
  });
  const [uploadedZipCount, setUploadedZipCount] = useState(0);

  useEffect(() => {
    const syncZipCount = () => {
      void listStoredPackagesMeta().then((list) => setUploadedZipCount(list.length));
    };
    // Retroactively upgrade & flatten past uploads and auto-start the latest runnable package if idle
    void runRetroactiveUpgradeAndAutoActivate()
      .then(() => syncZipCount())
      .catch(() => syncZipCount());
    window.addEventListener(ZIP_RUNTIME_EVENT, syncZipCount);
    return () => window.removeEventListener(ZIP_RUNTIME_EVENT, syncZipCount);
  }, []);
  const [explicitAccessModules, setExplicitAccessModules] = useState<ModuleKey[] | null>(null);
  const [menuAccess, setMenuAccess] = useState<{
    version: number;
    isSuperAdmin: boolean;
    allowedMenus: ModuleKey[];
    hiddenMenus: ModuleKey[];
  } | null>(() => {
    try {
      const raw = localStorage.getItem('esnx_menu_access_cache_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        version?: number;
        isSuperAdmin?: boolean;
        allowedMenus?: ModuleKey[];
        hiddenMenus?: ModuleKey[];
      };
      if (parsed && Array.isArray(parsed.allowedMenus)) {
        return {
          version: Number(parsed.version || 0),
          isSuperAdmin: Boolean(parsed.isSuperAdmin),
          allowedMenus: parsed.allowedMenus,
          hiddenMenus: Array.isArray(parsed.hiddenMenus) ? parsed.hiddenMenus : [],
        };
      }
    } catch {
      // ignore cache errors
    }
    return null;
  });
  const refreshInFlightRef = useRef<Promise<string | null> | null>(null);
  const lastRefreshAtRef = useRef<number>(0);
  const [langCode, setLangCode] = useState<string>(() => getStoredLanguage());
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dashboardMode, setDashboardMode] = useState<'drawer' | 'analytics'>('drawer');
  const [showLaunchSplash, setShowLaunchSplash] = useState<boolean>(true);
  const [drawerAnimKey, setDrawerAnimKey] = useState<number>(0);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('all');
  const [offlineSimulated, setOfflineSimulated] = useState<boolean>(false);

  const navigateToModule = useCallback((mod: ModuleKey) => {
  setActiveModule(mod);
  setMobileMenuOpen(false);
  if (typeof window !== 'undefined') {
    const targetPath = getRouteForModule(mod);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ module: mod }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}, []);

  const returnToAnimatedLauncher = useCallback(() => {
    setDashboardMode('drawer');
    setDrawerAnimKey((k) => k + 1);
    navigateToModule('dashboard');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [navigateToModule]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => {
      const resolved = resolveModuleFromPathname(window.location.pathname);
      if (resolved) {
        if (resolved === 'dashboard') {
          setDashboardMode('drawer');
          setDrawerAnimKey((k) => k + 1);
        }
        setActiveModule(resolved);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [sidebarSearch, setSidebarSearch] = useState('');
  const [azSortDir, setAzSortDir] = useState<'asc' | 'desc'>('asc');
  const [sectorsExpanded, setSectorsExpanded] = useState(true);
  const [adminExpanded, setAdminExpanded] = useState(true);
  const [uemsExpanded, setUemsExpanded] = useState(false);
  const [masterPlanExpanded, setMasterPlanExpanded] = useState(true);
  const [smartSuiteExpanded, setSmartSuiteExpanded] = useState(true);
  const [activeSmartTool, setActiveSmartTool] = useState<SmartSuiteToolId | null>(null);
  const [openAdminGroups, setOpenAdminGroups] = useState<Record<string, boolean>>({
    'ecosystem-plan': true,
    'health-transport-culture': true,
    'build-deploy': true,
    'users-safety': true,
    'data-cloud': true,
    'comms-market': false,
    'tools-support': true,
  });
  const [openUemsGroups, setOpenUemsGroups] = useState<Record<string, boolean>>({
    'uems-core': false,
    'uems-admissions': true,
    'uems-academics': false,
    'uems-results': true,
    'uems-support': false,
  });

  const [workspace, setWorkspace] = useState<WorkspaceData | null>(PREVIEW_WORKSPACE);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [cloudStudents, setCloudStudents] = useState<Student[]>([]);
  const [mirroredStudents, setMirroredStudents] = useState<Student[]>([]);
  const [cloudSyncing, setCloudSyncing] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string>('');
  const [bannerSuccess, setBannerSuccess] = useState<string>('');

  const [showQuickBar, setShowQuickBar] = useState<boolean>(() => { try { return localStorage.getItem('esnx_show_quickbar_v1') === 'true'; } catch { return false; } });
  const [showStatusBanners, setShowStatusBanners] = useState<boolean>(() => { try { return localStorage.getItem('esnx_show_status_banners_v1') === 'true'; } catch { return false; } });

  // Security: Access & refresh tokens held strictly in React memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [authState, setAuthState] = useState<AuthState>({
    configured: false,
    envManaged: false,
    authenticated: false,
    mfaEnabled: false,
    role: 'viewer',
    userName: 'Workspace Preview',
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<AuthModalMode>('credentials');
  const openAuthModal = useCallback((mode: AuthModalMode = 'credentials') => {
    setAuthInitialMode(mode);
    setAuthModalOpen(true);
  }, []);
  const network = useNetworkQuality(offlineSimulated);

  const lang: Language = langCode === 'en' || langCode === 'am' ? langCode : 'om';
  const availableLanguages = useMemo(
    () => getAvailableLanguages(workspace?.customLanguages || []),
    [workspace?.customLanguages],
  );
  const moduleLabels = useMemo(() => {
    const keys: ModuleKey[] = [
      ...AZ_SECTOR_NAV.map((i) => i.key),
      ...SYSTEM_ADMIN_NAV.map((i) => i.key),
      ...UEMS_EDUCATION_NAV.map((i) => i.key),
    ];
    const map = {} as Record<ModuleKey, string>;
    for (const k of keys) {
      map[k] = t(`nav.${k}`);
    }
    return map;
  }, [t]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => { try { localStorage.setItem('esnx_show_quickbar_v1', String(showQuickBar)); } catch { /* storage may be unavailable */ } }, [showQuickBar]);
  useEffect(() => { try { localStorage.setItem('esnx_show_status_banners_v1', String(showStatusBanners)); } catch { /* storage may be unavailable */ } }, [showStatusBanners]);

  const customGoogleLanguages = useMemo(
    () =>
      availableLanguages
        .filter((opt) => !opt.builtin)
        .map((opt) => ({
          code: opt.code,
          name: opt.name,
          nativeName: opt.nativeName,
          direction: opt.direction,
        })),
    [availableLanguages],
  );

  const cloudConnected = Boolean(cloudUserEmail);

  const workspaceWithCloudStudents = useMemo<WorkspaceData | null>(() => {
    if (!workspace) return null;
    const merged = mergeStudentLists(workspace.students, [...cloudStudents, ...mirroredStudents]);
    if (merged.length === workspace.students.length) return workspace;
    return {
      ...workspace,
      students: merged,
    };
  }, [workspace, cloudStudents, mirroredStudents]);

  // Load locally mirrored students immediately so records survive container resets before Google sign-in
  useEffect(() => {
    void loadMirroredStudentsLocally().then((list) => {
      if (list.length > 0) setMirroredStudents(list);
    });
  }, []);

  // Re-apply saved Google Translate language on initial page load
  useEffect(() => {
    const saved = getStoredLanguage();
    if (saved && saved !== 'om' && saved !== 'en' && saved !== 'am') {
      void applyGoogleTranslateLanguage(saved);
    }
  }, []);

  // Track verified Firebase Auth session for permanent Google Cloud Firestore student persistence
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && fbUser.emailVerified && fbUser.email) {
        setCloudUserEmail(fbUser.email);
        setCloudSyncing(true);
        void loadStudentsFromCloud()
          .then(async (remote) => {
            setCloudStudents(remote);
            const localMirror = await loadMirroredStudentsLocally();
            const merged = mergeStudentLists(remote, localMirror);
            const missingInCloud = merged.filter(
              (m) => !remote.some((r) => r.id === m.id),
            );
            if (missingInCloud.length > 0) {
              await syncAllStudentsToCloud(missingInCloud);
              const refreshed = await loadStudentsFromCloud();
              setCloudStudents(refreshed);
            }
          })
          .catch(() => undefined)
          .finally(() => setCloudSyncing(false));
      } else {
        setCloudUserEmail(null);
      }
    });
    return () => unsub();
  }, []);

  const handleConnectCloud = useCallback(async () => {
    setCloudSyncing(true);
    try {
      const res = await signInGoogleCloudOwner();
      if (!res.ok) {
        setBannerError(res.error || 'Could not connect Google Cloud storage.');
        return;
      }
      if (res.email) setCloudUserEmail(res.email);
      const localMirror = await loadMirroredStudentsLocally();
      const allKnown = mergeStudentLists(workspace?.students || [], localMirror);
      const remote = await loadStudentsFromCloud();
      const mergedAll = mergeStudentLists(remote, allKnown);
      if (mergedAll.length > 0) {
        await syncAllStudentsToCloud(mergedAll);
      }
      setCloudStudents(mergedAll);
      if (authToken && mergedAll.length > 0) {
        await fetch('/api/students/restore-batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ students: mergedAll }),
        }).catch(() => undefined);
      }
      setBannerError('');
      setBannerSuccess(`${t('common.cloudSynced')} (${mergedAll.length} saved permanently)`);
      window.setTimeout(() => setBannerSuccess(''), 3500);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Google Cloud sync error.');
    } finally {
      setCloudSyncing(false);
    }
  }, [workspace?.students, authToken, t]);

  const handleSyncCloudNow = useCallback(async () => {
    setCloudSyncing(true);
    try {
      const localMirror = await loadMirroredStudentsLocally();
      const remote = await loadStudentsFromCloud();
      const merged = mergeStudentLists(mergeStudentLists(workspace?.students || [], remote), localMirror);
      const res = await syncAllStudentsToCloud(merged);
      setCloudStudents(merged);
      if (authToken && merged.length > 0) {
        await fetch('/api/students/restore-batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ students: merged }),
        }).catch(() => undefined);
      }
      setBannerError('');
      setBannerSuccess(
        res.cloudConnected
          ? `${t('common.cloudSynced')}: ${res.syncedCount} records synced online.`
          : 'Backed up locally — connect Google Cloud to sync online.',
      );
      window.setTimeout(() => setBannerSuccess(''), 3500);
    } finally {
      setCloudSyncing(false);
    }
  }, [workspace?.students, authToken, t]);

  const handleChangeLanguage = useCallback(
    async (nextCode: string, syncRemote = true) => {
      setLangCode(nextCode);
      await setAppLanguage(nextCode);
      void applyGoogleTranslateLanguage(nextCode);
      if (syncRemote && authToken) {
        await fetch('/api/esnx/preferences', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            'Accept-Language': nextCode,
          },
          body: JSON.stringify({ preferredLanguage: nextCode }),
        }).catch(() => undefined);
      }
    },
    [authToken],
  );

  const loadWorkspaceAndAuth = useCallback(
    async (tokenOverride?: string | null, schoolOverride?: string) => {
      try {
        const token = tokenOverride !== undefined ? tokenOverride : authToken;
        const schoolParam = schoolOverride !== undefined ? schoolOverride : selectedSchoolId;
        const headers: Record<string, string> = {
          'Accept-Language': i18n.language || langCode,
        };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const wsUrl =
          schoolParam && schoolParam !== 'all'
            ? `/api/workspace?school_id=${encodeURIComponent(schoolParam)}`
            : '/api/workspace';

        const [wsRes, authRes] = await Promise.all([
          fetch(wsUrl, { headers }),
          fetch('/api/auth/status', { headers }),
        ]);
        if (!wsRes.ok) {
          throw new Error(t('common.networkError'));
        }
        const wsData = (await wsRes.json()) as WorkspaceData;
        for (const pack of wsData.customLanguages || []) {
          registerCustomLanguagePack(pack);
        }
        if ((wsData.translationOverrides || []).length > 0) {
          applyTranslationOverrides(wsData.translationOverrides);
        }
        setWorkspace(wsData);
        if (wsData.students && wsData.students.length > 0) {
          void mirrorStudentsBatchLocally(wsData.students);
          setMirroredStudents((prev) => mergeStudentLists(wsData.students, prev));
        }
        if (authRes.ok) {
          const authData = (await authRes.json()) as AuthState;
          setAuthState(authData);
          if (authData.authenticated && authData.schoolId) {
            setSelectedSchoolId(authData.schoolId);
          }
          if (authData.authenticated && authData.preferredLanguage && authData.preferredLanguage !== langCode) {
            setLangCode(authData.preferredLanguage);
            await setAppLanguage(authData.preferredLanguage);
          }
        }
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : t('common.networkError'));
      } finally {
        setLoading(false);
      }
    },
    [authToken, selectedSchoolId, i18n.language, langCode, t],
  );

  useEffect(() => {
    void loadWorkspaceAndAuth();
  }, [loadWorkspaceAndAuth]);

  // Keep user signed in across reloads / mobile tab switches via HttpOnly refresh cookie.
  // Deduplicate concurrent refreshes and avoid aggressive rotation on every tab focus.
  const attemptSilentRefresh = useCallback(async (explicitRefreshToken?: string | null) => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }
    const promise = (async () => {
      try {
        const res = await fetch('/api/v1/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(explicitRefreshToken ? { refreshToken: explicitRefreshToken } : {}),
        });
        if (!res.ok) return null;
        const refreshed = (await res.json()) as { token?: string; refreshToken?: string };
        if (!refreshed.token) return null;
        lastRefreshAtRef.current = Date.now();
        setAuthToken(refreshed.token);
        if (refreshed.refreshToken) setRefreshToken(refreshed.refreshToken);
        return refreshed.token;
      } catch {
        return null;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = promise;
    return promise;
  }, []);

  const fetchEffectiveMenuAccess = useCallback(async (tokenOverride?: string | null) => {
    const token = tokenOverride === undefined ? authToken : tokenOverride;
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/menu-permissions/effective', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        version?: number;
        isSuperAdmin?: boolean;
        allowedMenus?: ModuleKey[];
        hiddenMenus?: ModuleKey[];
      };
      if (Array.isArray(data.allowedMenus)) {
        const next = {
          version: Number(data.version || 1),
          isSuperAdmin: Boolean(data.isSuperAdmin),
          allowedMenus: data.allowedMenus,
          hiddenMenus: Array.isArray(data.hiddenMenus) ? data.hiddenMenus : [],
        };
        setMenuAccess(next);
        try {
          localStorage.setItem('esnx_menu_access_cache_v1', JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
      }
    } catch {
      // Keep cached policy while offline
    }
  }, [authToken]);

  useEffect(() => {
    void fetchEffectiveMenuAccess(authToken);
  }, [authToken, fetchEffectiveMenuAccess]);

  useEffect(() => {
    let cancelled = false;
    void attemptSilentRefresh().then((newToken) => {
      if (!cancelled && newToken) {
        void loadWorkspaceAndAuth(newToken);
      }
    });
    return () => {
      cancelled = true;
    };
    // Run once on initial mount to seamlessly restore active cookie session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authToken) return;
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
    const intervalId = window.setInterval(() => {
      void attemptSilentRefresh(refreshToken);
    }, 60 * 60 * 1000);
    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastRefreshAtRef.current > SIX_HOURS_MS
      ) {
        void attemptSilentRefresh(refreshToken);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authToken, refreshToken, attemptSilentRefresh]);

  // Real-time WebSocket updates for Smart 20m BLE Attendance & live Menu Permission sync
  useEffect(() => {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = authToken
      ? `${proto}//${window.location.host}/ws?token=${encodeURIComponent(authToken)}`
      : `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || '{}')) as { type?: string };
        if (msg.type === 'smart_attendance_update') {
          void loadWorkspaceAndAuth();
        } else if (msg.type === 'menu_permissions:updated') {
          void fetchEffectiveMenuAccess(authToken);
        }
      } catch {
        // Ignore malformed frame
      }
    };
    return () => {
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    };
  }, [authToken, loadWorkspaceAndAuth, fetchEffectiveMenuAccess]);

  useEffect(() => {
    if (!authToken) {
      setExplicitAccessModules(null);
      return;
    }
    fetch('/api/governance/my-access', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { explicitAssignments?: Array<{ moduleKey: ModuleKey }>; allowedModules?: ModuleKey[] } | null) => {
        if (data && Array.isArray(data.explicitAssignments) && data.explicitAssignments.length > 0 && Array.isArray(data.allowedModules)) {
          setExplicitAccessModules(data.allowedModules);
        } else {
          setExplicitAccessModules(null);
        }
      })
      .catch(() => setExplicitAccessModules(null));
  }, [authToken]);

  const showToast = (msg: string) => {
    setBannerError('');
    setBannerSuccess(msg);
    setTimeout(() => setBannerSuccess(''), 3500);
  };

  const authorizedRequest = async <T = Record<string, unknown>>(
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<{ ok: boolean; data?: T; error?: string; networkError?: boolean; status?: number }> => {
    if (!authToken) {
      setAuthModalOpen(true);
      return { ok: false, error: t('common.login') };
    }
    try {
      let response = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'Accept-Language': i18n.language || langCode,
          ...(extraHeaders || {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      if (response.status === 401) {
        const refreshedToken = await attemptSilentRefresh(refreshToken);
        if (refreshedToken) {
          response = await fetch(url, {
            method,
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${refreshedToken}`,
              'Accept-Language': i18n.language || langCode,
              ...(extraHeaders || {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
          });
        }
      }

      const data = (await response.json().catch(() => ({}))) as T & {
        error?: string;
        code?: string;
      };
      if (response.status === 401) {
        // Never auto-logout on transient 401 or network blips; keep session intact
        // unless the user clicks Logout explicitly or the server confirms session revocation.
        const msg =
          data.error ||
          'Action requires re-verification. Your session stays open until you click Logout.';
        setBannerError(msg);
        return { ok: false, status: 401, error: msg };
      }
      if (!response.ok) {
        const msg = data.error || t('common.error');
        setBannerError(msg);
        return { ok: false, status: response.status, error: msg };
      }
      await loadWorkspaceAndAuth();
      return { ok: true, status: response.status, data };
    } catch {
      const msg = t('common.networkError');
      setBannerError(msg);
      return { ok: false, networkError: true, error: msg };
    }
  };

  const authorizedMutate = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
  ): Promise<boolean> => {
    const res = await authorizedRequest(url, method, body);
    return res.ok;
  };

  // Automatic, non-destructive synchronization of pending offline queue items
  const flushOfflineQueue = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? authToken;
      if (!token || offlineSimulated) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const queue = await readOfflineQueue();
        const eligible = queue.items.filter((i) => i.syncState !== 'requires_review');
        if (!eligible.length) return;
        const response = await fetch('/api/sync/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'Accept-Language': i18n.language || langCode,
          },
          body: JSON.stringify({
            items: eligible.map((i) => ({
              clientId: i.clientId,
              type: i.type,
              payload: i.payload,
            })),
          }),
        });
        if (!response.ok) {
          return;
        }
        const data = (await response.json().catch(() => ({}))) as {
          syncedCount?: number;
          duplicateCount?: number;
          results?: OfflineSyncResult[];
        };
        const results = Array.isArray(data.results) ? data.results : [];
        const updated = await updateOfflineQueueAfterSync(queue.items, results);
        await loadWorkspaceAndAuth(token);
        if (updated.removedCount > 0 || updated.reviewCount > 0) {
          if (updated.reviewCount > 0) {
            setBannerError(
              `Synced ${data.syncedCount ?? updated.removedCount} offline record(s). ${updated.reviewCount} record(s) require review and were kept safely in your local queue.`,
            );
          } else {
            showToast(
              `Automatically synced ${data.syncedCount ?? updated.removedCount} offline record(s)${
                data.duplicateCount ? ` (${data.duplicateCount} duplicate-prevented)` : ''
              }.`,
            );
          }
        }
      } catch {
        // Keep queue intact for next retry
      }
    },
    [authToken, offlineSimulated, i18n.language, langCode],
  );

  useEffect(() => {
    if (!authToken || offlineSimulated) return;
    void flushOfflineQueue(authToken);
    const handleOnline = () => {
      void flushOfflineQueue(authToken);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void flushOfflineQueue(authToken);
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authToken, offlineSimulated, flushOfflineQueue]);

  const publicOrAuthPost = async <T = Record<string, unknown>>(
    url: string,
    body: unknown,
  ): Promise<{ ok: boolean; data?: T; error?: string }> => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept-Language': i18n.language || langCode,
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as T & { error?: string };
      if (!response.ok) {
        const msg = data.error || t('common.error');
        setBannerError(msg);
        return { ok: false, error: msg };
      }
      await loadWorkspaceAndAuth();
      return { ok: true, data };
    } catch {
      const msg = t('common.networkError');
      setBannerError(msg);
      return { ok: false, error: msg };
    }
  };

  const handleAuthenticated = (token: string, nextRefreshToken?: string) => {
    setAuthToken(token);
    if (nextRefreshToken) {
      setRefreshToken(nextRefreshToken);
    }
    setSelectedSchoolId('all');
    void loadWorkspaceAndAuth(token, 'all');
    showToast(t('common.adminUnlocked'));
  };

  const handleSwitchRole = async (role: Exclude<UserRole, 'viewer'>) => {
    if (!authToken) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const response = await fetch('/api/auth/switch-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'Accept-Language': i18n.language || langCode,
        },
        body: JSON.stringify({
          role,
          schoolId: selectedSchoolId !== 'all' ? selectedSchoolId : undefined,
        }),
      });
      const data = (await response.json()) as { token?: string; error?: string };
      if (!response.ok || !data.token) {
        setBannerError(data.error || t('common.error'));
        return;
      }
      setAuthToken(data.token);
      await loadWorkspaceAndAuth(data.token);
      showToast(`${t('common.success')}: ${role}`);
    } catch {
      setBannerError(t('common.networkError'));
    }
  };

  const handleLogout = async () => {
    if (authToken) {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'Accept-Language': i18n.language || langCode,
        },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }
    setAuthToken(null);
    setRefreshToken(null);
    setSelectedSchoolId('all');
    await loadWorkspaceAndAuth(null, 'all');
    showToast(t('common.sessionRevoked'));
  };

  const schoolLocked = Boolean(authState.authenticated && authState.schoolId);
  const activeSchoolPayloadId =
    selectedSchoolId !== 'all'
      ? selectedSchoolId
      : authState.schoolId || workspace?.schools[0]?.id || 'sch-001';

  const unreadAlerts = workspace
    ? workspace.notifications.filter((n) => !n.read).length
    : 0;

  const searchLower = sidebarSearch.trim().toLowerCase();
  const searchTerms = useMemo(
    () =>
      searchLower
        .normalize('NFKD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .split(/[^\\p{L}\\p{N}]+/u)
        .filter(Boolean),
    [searchLower],
  );
  const searchMatches = useCallback(
    (...values: string[]) => {
      if (searchTerms.length === 0) return true;
      const searchableText = values
        .filter(Boolean)
        .join(' ')
        .normalize('NFKD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .toLocaleLowerCase();
      return searchTerms.every((term) => searchableText.includes(term));
    },
    [searchTerms],
  );

  const isModuleVisible = useCallback(
    (key: ModuleKey) => {
      // Super Admin always sees every menu across the entire platform.
      if (authState.authenticated && authState.role === 'national_admin') {
        return true;
      }
      // Enforce Master Admin Menu Control policy first.
      if (menuAccess && !menuAccess.isSuperAdmin) {
        if (!menuAccess.allowedMenus.includes(key)) {
          return false;
        }
      }
      if (!explicitAccessModules) return true;
      return (
        explicitAccessModules.includes(key) ||
        key === 'support-center' ||
        key === 'about-legal'
      );
    },
    [authState.authenticated, authState.role, menuAccess, explicitAccessModules],
  );

  const filteredAzSectors = useMemo(() => {
    const items = AZ_SECTOR_NAV.filter((item) =>
      isModuleVisible(item.key) &&
      searchMatches(
        moduleLabels[item.key],
        item.key.replace(/-/g, ' '),
        t(`nav.${item.key}`, { lng: 'en' }),
        t(`nav.${item.key}`, { lng: 'om' }),
        t(`nav.${item.key}`, { lng: 'am' }),
      ),
    );
    return [...items].sort((a, b) => {
      const cmp = moduleLabels[a.key].localeCompare(moduleLabels[b.key]);
      return azSortDir === 'asc' ? cmp : -cmp;
    });
  }, [azSortDir, isModuleVisible, moduleLabels, searchMatches, t]);

  const filteredSystemAdmin = useMemo(
    () =>
      SYSTEM_ADMIN_NAV.filter((item) =>
        isModuleVisible(item.key) &&
        searchMatches(
          moduleLabels[item.key],
          item.key.replace(/-/g, ' '),
          t(`nav.${item.key}`, { lng: 'en' }),
          t(`nav.${item.key}`, { lng: 'om' }),
          t(`nav.${item.key}`, { lng: 'am' }),
        ),
      ),
    [isModuleVisible, moduleLabels, searchMatches, t],
  );

  const filteredUemsNav = useMemo(
    () =>
      UEMS_EDUCATION_NAV.filter((item) =>
        isModuleVisible(item.key) &&
        searchMatches(
          moduleLabels[item.key],
          item.key.replace(/-/g, ' '),
          t(`nav.${item.key}`, { lng: 'en' }),
          t(`nav.${item.key}`, { lng: 'om' }),
          t(`nav.${item.key}`, { lng: 'am' }),
        ),
      ),
    [isModuleVisible, moduleLabels, searchMatches, t],
  );

  const filteredMasterPlanSections = useMemo(
    () =>
      MASTER_PLAN_CATALOG.filter(
        (sec) =>
          isModuleVisible(sec.targetModule) &&
          searchMatches(
            sec.title,
            sec.titleOm,
            sec.titleAm,
            ...sec.items.map((item) => item.label),
          ),
      ),
    [isModuleVisible, searchMatches],
  );

  const appLink: ApplicationLinkConfig = workspace?.appLinkConfig || {
    url: 'https://wabi5656.github.io/ETHIOPIA-SMART-NATIONS-X/',
    label: 'ETHIOPIA SMART NATIONS X (ESN-X)',
    status: 'active',
    httpStatus: 200,
  };

  const handleCopyAppLink = async () => {
    try {
      await navigator.clipboard.writeText(appLink.url);
      showToast(t('common.copiedLink'));
    } catch {
      setBannerError(t('common.error'));
    }
  };

  const handleShareAppLink = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: appLink.label,
          text: t('common.tagline'),
          url: appLink.url,
        });
        showToast(t('common.sharedLink'));
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }
    await handleCopyAppLink();
  };

  const renderNavButton = (
    key: ModuleKey,
    Icon: React.ComponentType<{ className?: string }>,
    badgeCount?: number,
  ) => {
    const active = activeModule === key;
    return (
      <button
        key={key}
        type="button"
        onClick={() => {
          navigateToModule(key);
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
          active
            ? 'bg-emerald-700 text-white'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{moduleLabels[key]}</span>
        </span>
        {typeof badgeCount === 'number' && badgeCount > 0 && (
          <span
            className={`font-mono text-[11px] tabular-nums ${
              active ? 'text-emerald-100' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {badgeCount}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto border-r border-slate-200 bg-white px-3.5 py-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <EsnxLogoMark className="h-8 w-12 shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('common.appName')}
              </p>
              <p className="truncate font-mono text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                ESN-X · UEMS X
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label={t('common.closeMenu')}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Search + Alphabetical Sort Toggle */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder={t('nav.filterPlaceholder')}
              aria-label={t('nav.filterPlaceholder')}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={() => setAzSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            title={t('nav.sortToggleTitle')}
            aria-label={t('nav.sortToggleTitle')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowUpDown className="h-3 w-3" />
            <span>{azSortDir === 'asc' ? 'A-Z' : 'Z-A'}</span>
          </button>
        </div>

        <nav aria-label={t('nav.groupSectors')} className="space-y-3">
          {/* Group 1: 26 A–Z National Sectors */}
          <div>
            <button
              type="button"
              onClick={() => setSectorsExpanded((v) => !v)}
              className="mb-1 flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
            >
              <span>
                {t('nav.groupSectors')} ({filteredAzSectors.length})
              </span>
              {sectorsExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {(sectorsExpanded || searchLower.length > 0) && (
              <div className="space-y-0.5">
                {filteredAzSectors.map(({ key, icon }) => renderNavButton(key, icon))}
              </div>
            )}
          </div>

          {/* Group 2: System Administration + Call X + Server Status + About/Legal */}
          <div>
            <button
              type="button"
              onClick={() => setAdminExpanded((v) => !v)}
              className="mb-1 flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-700 dark:text-slate-400"
            >
              <span>
                {t('nav.groupAdmin')} ({filteredSystemAdmin.length})
              </span>
              {adminExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {(adminExpanded || searchLower.length > 0) && (
              <div className="space-y-1.5">
                {filteredSystemAdmin
                  .filter((item) => item.key === 'dashboard')
                  .map(({ key, icon }) => renderNavButton(key, icon))}

                {SYSTEM_ADMIN_GROUPS.map((group) => {
                  const groupItems = filteredSystemAdmin.filter((item) =>
                    group.keys.includes(item.key),
                  );
                  if (groupItems.length === 0) return null;
                  const isGroupOpen = searchLower.length > 0 || Boolean(openAdminGroups[group.id]);
                  return (
                    <div
                      key={group.id}
                      className="rounded-lg border border-slate-100 bg-slate-50/60 p-1 dark:border-slate-800/80 dark:bg-slate-950/40"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setOpenAdminGroups((prev) => ({
                            ...prev,
                            [group.id]: !prev[group.id],
                          }))
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                      >
                        <span className="truncate">
                          {t(group.titleKey)}{' '}
                          <span className="font-mono text-[10px] font-normal text-slate-400">
                            ({groupItems.length})
                          </span>
                        </span>
                        {isGroupOpen ? (
                          <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                        )}
                      </button>
                      {isGroupOpen && (
                        <div className="mt-0.5 space-y-0.5 pl-1">
                          {groupItems.map(({ key, icon }) =>
                            renderNavButton(
                              key,
                              icon,
                              key === 'notifications'
                                ? unreadAlerts
                                : key === 'app-update'
                                  ? uploadedZipCount
                                  : undefined,
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Group 3: UEMS X Education Tools */}
          <div>
            <button
              type="button"
              onClick={() => setUemsExpanded((v) => !v)}
              className="mb-1 flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600"
            >
              <span>
                {t('nav.groupUems')} ({filteredUemsNav.length})
              </span>
              {uemsExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {(uemsExpanded || searchLower.length > 0) && (
              <div className="space-y-1.5">
                {UEMS_EDUCATION_GROUPS.map((group) => {
                  const groupItems = filteredUemsNav.filter((item) =>
                    group.keys.includes(item.key),
                  );
                  if (groupItems.length === 0) return null;
                  const isGroupOpen =
                    searchLower.length > 0 ||
                    Boolean(openUemsGroups[group.id]) ||
                    groupItems.some((i) => i.key === activeModule);
                  return (
                    <div
                      key={group.id}
                      className="rounded-lg border border-slate-100 bg-slate-50/60 p-1 dark:border-slate-800/80 dark:bg-slate-950/40"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setOpenUemsGroups((prev) => ({
                            ...prev,
                            [group.id]: !prev[group.id],
                          }))
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                      >
                        <span className="truncate">
                          {t(group.titleKey)}{' '}
                          <span className="font-mono text-[10px] font-normal text-slate-400">
                            ({groupItems.length})
                          </span>
                        </span>
                        {isGroupOpen ? (
                          <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                        )}
                      </button>
                      {isGroupOpen && (
                        <div className="mt-0.5 space-y-0.5 pl-1">
                          {groupItems.map(({ key, icon }) =>
                            renderNavButton(key, icon, key === 'parent-comm' ? unreadAlerts : undefined),
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Group 4: National Digital Ecosystem Master Plan (All 17 Sections under Matching Profiles) */}
          <div>
            <button
              type="button"
              onClick={() => setMasterPlanExpanded((v) => !v)}
              className="mb-1 flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
            >
              <span>Master Plan Profiles ({MASTER_PLAN_CATALOG.length})</span>
              {masterPlanExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {(masterPlanExpanded || searchLower.length > 0) && (
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-100 bg-slate-50/60 p-1 dark:border-slate-800/80 dark:bg-slate-950/40">
                {filteredMasterPlanSections.map((sec) => (
                  <button
                    key={sec.sectionNumber}
                    type="button"
                    onClick={() => navigateToModule(sec.targetModule)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                      activeModule === sec.targetModule
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="min-w-0 whitespace-normal break-words">
                      {lang === 'om' ? sec.titleOm : lang === 'am' ? sec.titleAm : sec.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums opacity-80 dark:bg-slate-700/70">
                      {sec.items.length}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Group 5: Ethio Smart Suite (All 25 AI, Voice, Offline & Life Modules) */}
          {isModuleVisible('ethio-smart-suite') && (
          <div>
            <button
              type="button"
              onClick={() => setSmartSuiteExpanded((v) => !v)}
              className="mb-1 flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
            >
              <span>Ethio Smart Suite ({ETHIO_SMART_SUITE_CATALOG.length})</span>
              {smartSuiteExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {(smartSuiteExpanded || searchLower.length > 0) && (
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-100 bg-slate-50/60 p-1 dark:border-slate-800/80 dark:bg-slate-950/40">
                {ETHIO_SMART_SUITE_CATALOG.filter((tool) =>
                  !searchLower
                    ? true
                    : `${tool.number} ${tool.name} ${tool.descriptionOm} ${tool.matchingProfile}`
                        .toLowerCase()
                        .includes(searchLower),
                ).map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      setActiveSmartTool(tool.id);
                      navigateToModule('ethio-smart-suite');
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                      activeModule === 'ethio-smart-suite' && activeSmartTool === tool.id
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="min-w-0 whitespace-normal break-words">
                      <span className="mr-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-200/80 px-1 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-100">{tool.number}</span>
                      {tool.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          )}
        </nav>
      </div>

      {/* Redesigned ESN-X Profile, App Link & Quick Actions Card */}
      <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-slate-800">
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex items-start gap-2.5">
            <EsnxLogoMark className="h-10 w-[60px] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('common.appName')}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {t('common.platformSubtitle')}
              </p>
              <p className="mt-1 truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                {authState.authenticated
                  ? `${authState.userName} · ${authState.role.replace(/_/g, ' ').toUpperCase()}`
                  : t('common.platformPreview')}
              </p>
            </div>
          </div>

          {/* Application Access Link */}
          <div className="mt-2.5 border-t border-slate-200/80 pt-2 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>{t('common.applicationLink')}</span>
              <span
                className={
                  appLink.status === 'active'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : appLink.status === 'unreachable'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500'
                }
              >
                {appLink.status === 'active'
                  ? t('common.active')
                  : appLink.status === 'unreachable'
                    ? t('common.unreachable')
                    : t('common.unverified')}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-700 dark:text-slate-300" title={appLink.url}>
              {appLink.url}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              <a
                href={appLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ExternalLink className="h-3 w-3" />
                <span>{t('common.open')}</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyAppLink()}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Copy className="h-3 w-3" />
                <span>{t('common.copy')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareAppLink()}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Share2 className="h-3 w-3" />
                <span>{t('common.share')}</span>
              </button>
            </div>
          </div>

          {/* Install App Quick Action */}
          <div className="mt-2.5 border-t border-slate-200/80 pt-2 dark:border-slate-800">
            <PWAInstallButton variant="sidebar" />
          </div>

          {/* Quick Account & System Actions */}
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                navigateToModule('admin-accounts');
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <UserCog className="h-3 w-3" />
              <span>{t('common.account')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                navigateToModule('admin-settings');
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Settings className="h-3 w-3" />
              <span>{t('common.appConfig')}</span>
            </button>
          </div>
        </div>

        {/* Language Selector (Afaan Oromoo, English, Amharic + 130+ Google Translate Languages) */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <GlobalLanguageSelector
            variant="sidebar"
            currentCode={langCode}
            customLanguages={customGoogleLanguages}
            onSelectLanguage={(code) => void handleChangeLanguage(code)}
          />

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label={t('common.themeLabel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{darkMode ? t('common.lightMode') : t('common.darkMode')}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-[100dvh] min-h-0 overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex h-full min-h-0">
        <aside className="no-print hidden w-72 shrink-0 lg:block">{sidebarContent}</aside>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-72">{sidebarContent}</div>
          </div>
        )}

        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95 sm:gap-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={t('common.openMenu')}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>
              <EsnxLogoMark className="h-7 w-[42px] shrink-0 lg:hidden" />
              <div className="flex items-center gap-2 truncate whitespace-nowrap text-sm">
                <span className="font-medium text-slate-400">{t('common.appName')}</span>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <h1 className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {moduleLabels[activeModule]}
                </h1>
                <span className="hidden">
                  {getRouteForModule(activeModule)}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigateToModule('settings')}
                className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium md:inline-flex ${
                  network.status === 'offline'
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                    : network.status === 'limited'
                      ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-200'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                }`}
              >
                {network.status === 'offline' ? (
                  <WifiOff className="h-3.5 w-3.5" />
                ) : (
                  <Wifi className="h-3.5 w-3.5" />
                )}
                <span>
                  {network.status === 'offline'
                    ? t('common.offlineMode')
                    : network.status === 'limited'
                      ? t('common.limitedConnection')
                      : t('common.online')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateToModule('cloud-account-link')}
                title={
                  cloudUserEmail
                    ? `Cloud Connected: ${cloudUserEmail}`
                    : 'Connect wabidham@gmail.com or Switch Email'
                }
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                  cloudConnected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                }`}
              >
                <Cloud className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden max-w-[110px] truncate xl:inline">
                  {cloudUserEmail ? cloudUserEmail.split('@')[0] : 'Cloud'}
                </span>
              </button>

              <GlobalLanguageSelector
                variant="header"
                currentCode={langCode}
                customLanguages={customGoogleLanguages}
                onSelectLanguage={(code) => void handleChangeLanguage(code)}
              />

              <PWAInstallButton />

              {workspace && workspace.schools.length > 0 && (
                <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950 sm:flex">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <select
                    value={schoolLocked && authState.schoolId ? authState.schoolId : selectedSchoolId}
                    disabled={schoolLocked}
                    aria-label={t('common.allSchools')}
                    onChange={(e) => setSelectedSchoolId(e.target.value)}
                    className="max-w-[210px] bg-transparent text-xs font-medium text-slate-700 focus:outline-none disabled:opacity-70 dark:text-slate-200"
                  >
                    <option value="all">{t('common.allSchools')}</option>
                    {workspace.schools.map((sch) => (
                      <option key={sch.id} value={sch.id}>
                        {sch.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {authState.authenticated ? (
                <ProfileAdminMenu
                  authState={authState}
                  permissions={workspace?.enterprise?.profileMenuPermissions || []}
                  onNavigate={navigateToModule}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onLogout={() => void handleLogout()}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 sm:gap-2 sm:px-4 sm:py-2"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">{t('identitySmart.accountHub')}</span>
                  <span className="sm:hidden">Account</span>
                </button>
              )}
            </div>
          </header>

          <main className="esnx-scroll-surface mx-auto min-h-0 w-full min-w-0 max-w-[1320px] flex-1 overflow-auto overscroll-contain p-3 sm:p-6">
            {showStatusBanners && bannerError && (
              <div className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <span>{bannerError}</span>
                <button type="button" onClick={() => setBannerError('')} className="text-xs font-medium underline">
                  {t('common.close')}
                </button>
              </div>
            )}

            {showStatusBanners && bannerSuccess && (
              <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                {bannerSuccess}
              </div>
            )}

            {showStatusBanners && workspace?.systemTestingState?.active && (
              <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <span className="flex items-center gap-2">
                  <FlaskConical className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                  <span>{t('systemTesting.badgeActive')} — {t('systemTesting.liveSafetyNote')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => navigateToModule('system-testing')}
                  className="font-mono font-semibold underline"
                >
                  {t('nav.system-testing')}
                </button>
              </div>
            )}

            {loading || !workspace ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  />
                ))}
              </div>
            ) : activeModule !== 'dashboard' &&
              activeModule !== 'menu-control' &&
              !isModuleVisible(activeModule) ? (
              <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  <Lock className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Access Restricted — Admin Only
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  This menu is currently reserved for the Super Administrator or disabled in Menu Control.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={returnToAnimatedLauncher}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Home
                  </button>
                  {!authState.authenticated && (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Sign In as Admin
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {activeModule === 'dashboard' && (
                  dashboardMode === 'drawer' ? (
                    <Suspense
                      fallback={
                        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                          Loading ESN-X Smart App Launcher…
                        </div>
                      }
                    >
                      <div key={drawerAnimKey} className={drawerAnimKey > 0 ? 'esnx-return-enter' : ''}>
                        <SmartAppDrawer
                          lang={lang}
                          t={t}
                          onNavigate={navigateToModule}
                          onSwitchToAnalytics={() => setDashboardMode('analytics')}
                          unreadNoticesCount={workspace.notices?.length || 0}
                          darkMode={darkMode}
                          onToggleDarkMode={() => setDarkMode((prev) => !prev)}
                          isModuleVisible={isModuleVisible}
                        />
                      </div>
                    </Suspense>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setDashboardMode('drawer')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                        >
                          <LayoutDashboard className="h-3.5 w-3.5" />
                          {lang === 'om' ? 'App Drawer Banii' : 'Open App Drawer'}
                        </button>
                      </div>
                      <Suspense fallback={null}>
                        <LiveEcosystemStrip />
                      </Suspense>
                      <DashboardView
                        workspace={workspace}
                        lang={lang}
                        auth={authState}
                        onNavigate={navigateToModule}
                        onOpenAuth={openAuthModal}
                        onCreateNotice={async (payload) => {
                          const ok = await authorizedMutate('/api/notices', 'POST', {
                            ...payload,
                            schoolId: activeSchoolPayloadId,
                          });
                          if (ok) showToast(t('toasts.noticePublished'));
                          return ok;
                        }}
                      />
                    </div>
                  )
                )}

                {activeModule === 'national-services' && (
                  <NationalServicesView
                    auth={authState}
                    authToken={authToken}
                    services={workspace.esnxServices}
                    serviceRequests={workspace.esnxServiceRequests}
                    onSubmitServiceRequest={async (serviceId, payload) => {
                      const res = await publicOrAuthPost<{ request?: { trackingCode: string } }>(
                        `/api/esnx/services/${encodeURIComponent(serviceId)}/request`,
                        payload,
                      );
                      if (res.ok) showToast(t('toasts.serviceRequestSubmitted'));
                      return {
                        ok: res.ok,
                        trackingCode: res.data?.request?.trackingCode,
                        error: res.error,
                      };
                    }}
                    onReviewServiceRequest={async (requestId, status, reviewNote) => {
                      const res = await authorizedRequest(
                        `/api/esnx/service-requests/${encodeURIComponent(requestId)}/review`,
                        'POST',
                        { status, reviewNote },
                      );
                      if (res.ok) showToast(`${t('toasts.serviceRequestUpdated')} (${status})`);
                      return { ok: res.ok, error: res.error };
                    }}
                    onNavigate={navigateToModule}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'agriculture' && (
                  <SmartAgricultureView
                    auth={authState}
                    agriPrices={workspace.agriPrices}
                    agriAdvisories={workspace.agriAdvisories}
                    onSavePrice={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/agriculture/prices', 'POST', payload);
                      if (res.ok) showToast(t('toasts.agriPriceUpdated'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onPublishAdvisory={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/agriculture/advisories', 'POST', payload);
                      if (res.ok) showToast(t('toasts.agriAdvisoryPublished'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onNavigate={navigateToModule}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'employment' && (
                  <EmploymentSkillsView
                    auth={authState}
                    opportunities={workspace.employmentOpportunities}
                    applications={workspace.employmentApplications}
                    onPostOpportunity={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/employment/opportunities', 'POST', payload);
                      if (res.ok) showToast(t('toasts.jobPosted'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onApplyOpportunity={async (opportunityId, payload) => {
                      const res = await publicOrAuthPost(
                        `/api/esnx/employment/${encodeURIComponent(opportunityId)}/apply`,
                        payload,
                      );
                      if (res.ok) showToast(t('toasts.jobApplied'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onReviewApplication={async (applicationId, status, reviewNote) => {
                      const res = await authorizedRequest(
                        `/api/esnx/employment/applications/${encodeURIComponent(applicationId)}/review`,
                        'POST',
                        { status, reviewNote },
                      );
                      if (res.ok) showToast(`${t('toasts.applicationUpdated')} (${status})`);
                      return { ok: res.ok, error: res.error };
                    }}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'education-bridge' && (
                  <EducationBridgeView workspace={workspace} onNavigate={navigateToModule} />
                )}

                {activeModule === 'notifications' && (
                  <NotificationsCenterView
                    auth={authState}
                    notifications={workspace.notifications}
                    onBroadcastNotification={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/notifications', 'POST', payload);
                      if (res.ok) showToast(t('toasts.notificationBroadcast'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onMarkRead={async (id) => {
                      const ok = await authorizedMutate(`/api/notifications/${id}/read`, 'POST');
                      return ok;
                    }}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {(activeModule === 'national-id' ||
                  activeModule === 'school-registration' ||
                  activeModule === 'institutions') && (
                  <NationalIdentityView
                    initialTab={
                      activeModule === 'school-registration' || activeModule === 'institutions'
                        ? 'institutions'
                        : 'passport'
                    }
                    workspace={workspace}
                    lang={lang}
                    currentRole={authState.role}
                    selectedSchoolId={selectedSchoolId}
                    token={authToken}
                    onRequestAuth={() => setAuthModalOpen(true)}
                    onCreateIdentityProfile={async (payload) => {
                      const ok = await authorizedMutate('/api/identity/profiles', 'POST', payload);
                      if (ok) showToast(t('toasts.uuidIssued'));
                      return ok;
                    }}
                    onUpgradeNationalId={async (studentUuid, nationalIdNumber) => {
                      const ok = await authorizedMutate(
                        `/api/identity/profiles/${encodeURIComponent(studentUuid)}/upgrade-nid`,
                        'POST',
                        { nationalIdNumber },
                      );
                      if (ok) showToast(t('toasts.nidLinked'));
                      return ok;
                    }}
                    onRequestTransfer={async (payload) => {
                      const ok = await authorizedMutate('/api/identity/transfers', 'POST', payload);
                      if (ok) showToast(t('toasts.transferSubmitted'));
                      return ok;
                    }}
                    onReviewTransfer={async (transferId, decision) => {
                      const ok = await authorizedMutate(
                        `/api/identity/transfers/${transferId}/review`,
                        'POST',
                        { decision },
                      );
                      if (ok) showToast(`${t('toasts.transferReviewed')} (${decision})`);
                      return ok;
                    }}
                    onCreateInstitution={async (payload) => {
                      const ok = await authorizedMutate('/api/schools', 'POST', payload);
                      if (ok) showToast(t('toasts.institutionRegistered'));
                      return ok;
                    }}
                    onToggleInstitutionStatus={async (schoolId, nextStatus) => {
                      const ok = await authorizedMutate(`/api/schools/${schoolId}`, 'PATCH', {
                        status: nextStatus,
                      });
                      if (ok) showToast(`${t('toasts.institutionUpdated')} (${nextStatus})`);
                      return ok;
                    }}
                  />
                )}

                {activeModule === 'registration' && (
                  <RegistrationView
                    workspace={workspace}
                    lang={lang}
                    currentRole={authState.role}
                    selectedSchoolId={selectedSchoolId}
                    onRegisterPerson={async (personType, payload) => {
                      try {
                        const endpoint =
                          personType === 'student' ? '/api/student/register' : '/api/teacher/register';
                        const res = await fetch(endpoint, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', 'Accept-Language': lang },
                          body: JSON.stringify(payload),
                        });
                        const data = (await res.json().catch(() => ({}))) as {
                          activationSlip?: ActivationSlip;
                          error?: string;
                        };
                        if (!res.ok || !data.activationSlip) {
                          setBannerError(data.error || t('common.error'));
                          return null;
                        }
                        await loadWorkspaceAndAuth();
                        showToast(t('toasts.registrationSubmitted'));
                        return data.activationSlip;
                      } catch {
                        setBannerError(t('common.error'));
                        return null;
                      }
                    }}
                    onVerifyPayment={async (paymentId, decision) => {
                      const ok = await authorizedMutate(`/api/payments/${paymentId}/verify`, 'POST', {
                        decision,
                      });
                      if (ok) {
                        showToast(
                          decision === 'verify'
                            ? t('toasts.paymentVerified')
                            : t('toasts.paymentRejected'),
                        );
                      }
                      return ok;
                    }}
                    onApproveRegistration={async (personType, personId) => {
                      const ok = await authorizedMutate(
                        `/api/registrations/${personType}/${personId}/approve`,
                        'POST',
                      );
                      if (ok) showToast(t('toasts.registrationApproved'));
                      return ok;
                    }}
                    onUpdatePaymentSettings={async (payload) => {
                      const ok = await authorizedMutate('/api/payment-settings', 'PATCH', payload);
                      if (ok) showToast(t('toasts.paymentSettingsUpdated'));
                      return ok;
                    }}
                  />
                )}

                {activeModule === 'students' && (
                  <StudentsView
                    workspace={workspaceWithCloudStudents || workspace}
                    lang={lang}
                    authToken={authToken}
                    currentRole={authState.role}
                    cloudConnected={cloudConnected}
                    cloudUserEmail={cloudUserEmail}
                    cloudStudentCount={
                      (workspaceWithCloudStudents || workspace).students.length
                    }
                    cloudSyncing={cloudSyncing}
                    onConnectCloud={handleConnectCloud}
                    onSyncCloudNow={handleSyncCloudNow}
                    onRefreshWorkspace={async () => {
                      await loadWorkspaceAndAuth();
                    }}
                    onNavigate={navigateToModule}
                    onCreateStudent={async (payload) => {
                      const clientRequestId = `stu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                      const studentPayload = {
                        ...payload,
                        schoolId: activeSchoolPayloadId,
                        clientRequestId,
                      };
                      const browserOffline =
                        typeof navigator !== 'undefined' && navigator.onLine === false;
                      if (offlineSimulated || browserOffline) {
                        await enqueueOfflineOperation({
                          idempotencyKey: clientRequestId,
                          type: 'student',
                          label: `Student: ${payload.fullName} (${payload.gradeLevel})`,
                          payload: studentPayload,
                          syncState: 'waiting_sync',
                        });
                        showToast(t('toasts.offlineStudentQueued'));
                        return true;
                      }
                      const res = await authorizedRequest<{
                        warning?: string;
                        savedToServer?: boolean;
                        idempotentReplay?: boolean;
                        requestId?: string;
                        student?: Student;
                      }>('/api/students', 'POST', studentPayload, {
                        'Idempotency-Key': clientRequestId,
                      });
                      if (res.ok) {
                        if (res.data?.student) {
                          const savedStu = res.data.student;
                          setMirroredStudents((prev) => mergeStudentLists([savedStu], prev));
                          void saveStudentToCloud(savedStu)
                            .then((cloudOk) => {
                              if (cloudOk) {
                                setCloudStudents((prev) => mergeStudentLists([savedStu], prev));
                              }
                            })
                            .catch(() => undefined);
                        }
                        showToast(
                          res.data?.warning ||
                            (res.data?.idempotentReplay
                              ? 'Student record already saved on server (duplicate prevented).'
                              : t('toasts.studentEnrolled')),
                        );
                        return true;
                      }
                      if (res.networkError) {
                        await enqueueOfflineOperation({
                          idempotencyKey: clientRequestId,
                          type: 'student',
                          label: `Student: ${payload.fullName} (${payload.gradeLevel})`,
                          payload: studentPayload,
                          syncState: 'waiting_sync',
                          lastError: res.error,
                        });
                        showToast('Connection lost — student saved locally and will auto-sync when online.');
                        return true;
                      }
                      return false;
                    }}
                    onUploadPhoto={async (studentUuid, photoDataUrl) => {
                      const ok = await authorizedMutate(
                        `/api/students/${encodeURIComponent(studentUuid)}/photo`,
                        'POST',
                        { photoDataUrl },
                      );
                      if (ok) showToast(t('uems.photoReady'));
                      return ok;
                    }}
                    onUpdateStudentStatus={async (id, status: Student['status']) => {
                      const ok = await authorizedMutate(`/api/students/${id}`, 'PATCH', { status });
                      if (ok) showToast(t('toasts.studentStatusUpdated'));
                      return ok;
                    }}
                    onUpdateStudentClass={async (id, payload) => {
                      const ok = await authorizedMutate(`/api/students/${id}`, 'PATCH', payload);
                      if (ok) showToast(`Class updated to ${payload.gradeLevel}-${payload.section}`);
                      return ok;
                    }}
                    onDeleteStudent={async (id) => {
                      const ok = await authorizedMutate(`/api/students/${id}`, 'DELETE');
                      if (ok) {
                        if (authState.role === 'national_admin') {
                          void deleteStudentFromCloud(id).catch(() => undefined);
                          setCloudStudents((prev) => prev.filter((s) => s.id !== id));
                          setMirroredStudents((prev) => prev.filter((s) => s.id !== id));
                        }
                        showToast('Student safely archived (not permanently deleted). Global Super Admin may restore at any time.');
                      }
                      return ok;
                    }}
                    onMarkAttendance={async (studentId, date, status: AttendanceStatus) => {
                      if (offlineSimulated) {
                        await enqueueOfflineOperation({
                          type: 'attendance',
                          label: `Attendance: ${studentId} (${date} · ${status})`,
                          payload: { studentId, date, status },
                        });
                        showToast(t('toasts.offlineAttendanceQueued'));
                        return true;
                      }
                      const ok = await authorizedMutate('/api/attendance', 'POST', { studentId, date, status });
                      if (ok) showToast(t('toasts.attendanceRecorded'));
                      return ok;
                    }}
                  />
                )}

                {activeModule === 'teachers' && (
                  <TeachersView
                    workspace={workspace}
                    lang={lang}
                    onCreateTeacher={async (payload) => {
                      const ok = await authorizedMutate('/api/teachers', 'POST', {
                        ...payload,
                        schoolId: activeSchoolPayloadId,
                      });
                      if (ok) showToast(t('toasts.teacherAdded'));
                      return ok;
                    }}
                    onUpdateTeacherStatus={async (id, status: Teacher['status']) => {
                      const ok = await authorizedMutate(`/api/teachers/${id}`, 'PATCH', { status });
                      if (ok) showToast(t('toasts.teacherStatusUpdated'));
                      return ok;
                    }}
                  />
                )}

                {(activeModule === 'classes' || activeModule === 'academics') && (
                  <AcademicManagementView
                    initialTab={activeModule === 'classes' ? 'classes' : 'years'}
                    auth={authState}
                    schools={workspace.schools}
                    students={workspace.students}
                    teachers={workspace.teachers}
                    subjects={workspace.subjects}
                    academicYears={workspace.academicYears}
                    semesters={workspace.semesters}
                    sections={workspace.sections}
                    teacherAssignments={workspace.teacherAssignments}
                    onCreateAcademicYear={async (payload) =>
                      authorizedRequest('/api/academic/years', 'POST', payload)
                    }
                    onCreateSemester={async (payload) =>
                      authorizedRequest('/api/academic/semesters', 'POST', payload)
                    }
                    onCreateSection={async (payload) =>
                      authorizedRequest('/api/academic/sections', 'POST', payload)
                    }
                    onCreateSubject={async (payload) =>
                      authorizedRequest('/api/academic/subjects', 'POST', payload)
                    }
                    onCreateTeacherAssignment={async (payload) =>
                      authorizedRequest('/api/academic/teacher-assignments', 'POST', payload)
                    }
                    onPromoteStudent={async (studentId, payload) =>
                      authorizedRequest(`/api/students/${studentId}/promote`, 'POST', payload)
                    }
                  />
                )}

                {activeModule === 'examinations' && (
                  <ExaminationsView
                    auth={authState}
                    schools={workspace.schools}
                    students={workspace.students}
                    teachers={workspace.teachers}
                    subjects={workspace.subjects}
                    examinations={workspace.examinations}
                    examinationAttempts={workspace.examinationAttempts || []}
                    marks={workspace.marks}
                    onCreateExamination={async (payload) =>
                      authorizedRequest('/api/examinations', 'POST', {
                        ...payload,
                        schoolId: payload.schoolId || activeSchoolPayloadId,
                      })
                    }
                    onUpdateExamination={async (examId, payload) =>
                      authorizedRequest(`/api/examinations/${examId}`, 'PATCH', payload)
                    }
                    onRecordExamMark={async (examId, payload) =>
                      authorizedRequest(`/api/examinations/${examId}/marks`, 'POST', payload)
                    }
                    onApproveExamination={async (examId, reason) =>
                      authorizedRequest(`/api/examinations/${examId}/approve`, 'POST', { reason })
                    }
                    onPublishExamination={async (examId, payload) =>
                      authorizedRequest(`/api/examinations/${examId}/publish`, 'POST', payload)
                    }
                    onReopenExamination={async (examId, reason) =>
                      authorizedRequest(`/api/examinations/${examId}/reopen`, 'POST', { reason })
                    }
                    onCancelExamination={async (examId, reason) =>
                      authorizedRequest(`/api/examinations/${examId}/cancel`, 'POST', { reason })
                    }
                    onArchiveExamination={async (examId, reason) =>
                      authorizedRequest(`/api/examinations/${examId}/archive`, 'POST', { reason })
                    }
                    onRestoreExamination={async (examId, reason) =>
                      authorizedRequest(`/api/examinations/${examId}/restore`, 'POST', { reason })
                    }
                    onDeleteExamination={async (examId, payload) =>
                      authorizedRequest(`/api/examinations/${examId}`, 'DELETE', payload)
                    }
                    onCreateAttempt={async (examId, payload) =>
                      authorizedRequest(`/api/examinations/${examId}/attempts`, 'POST', payload)
                    }
                    onEditAttempt={async (attemptId, payload) =>
                      authorizedRequest(`/api/examination-attempts/${attemptId}`, 'PATCH', payload)
                    }
                    onApproveAttempt={async (attemptId, reason) =>
                      authorizedRequest(`/api/examination-attempts/${attemptId}/approve`, 'POST', { reason })
                    }
                    onRejectAttempt={async (attemptId, reason) =>
                      authorizedRequest(`/api/examination-attempts/${attemptId}/reject`, 'POST', { reason })
                    }
                    onReopenAttempt={async (attemptId, reason) =>
                      authorizedRequest(`/api/examination-attempts/${attemptId}/reopen`, 'POST', { reason })
                    }
                    onDeleteAttempt={async (attemptId, payload) =>
                      authorizedRequest(`/api/examination-attempts/${attemptId}`, 'DELETE', payload)
                    }
                    onRestoreAttempt={async (attemptId, reason) =>
                      authorizedRequest(`/api/examination-attempts/${attemptId}/restore`, 'POST', { reason })
                    }
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'academic-records' && (
                  <AcademicRecordsView
                    workspace={workspace}
                    lang={lang}
                    currentRole={authState.role}
                    authToken={authToken}
                    onNavigate={navigateToModule}
                    onRefreshWorkspace={async () => {
                      await loadWorkspaceAndAuth();
                    }}
                    onSaveMark={async (payload) => {
                      const ok = await authorizedMutate('/api/marks', 'POST', payload);
                      if (ok) showToast(t('toasts.markSaved'));
                      return ok;
                    }}
                    onRequestApproval={async (studentId, documentType) => {
                      const ok = await authorizedMutate(
                        `/api/students/${studentId}/documents/${documentType}/request`,
                        'POST',
                      );
                      if (ok) showToast(t('toasts.approvalRequested'));
                      return ok;
                    }}
                    onReviewApproval={async (approvalId, decision, reviewNote) => {
                      const ok = await authorizedMutate(`/api/document-approvals/${approvalId}/review`, 'POST', {
                        decision,
                        reviewNote,
                      });
                      if (ok) showToast(`${t('toasts.documentReviewed')} (${decision})`);
                      return ok;
                    }}
                    onCreateBehaviourNote={async (
                      studentId,
                      payload: {
                        category: BehaviourNote['category'];
                        factualNote: string;
                        followUp: string;
                        visibility: BehaviourNote['visibility'];
                      },
                    ) => {
                      const ok = await authorizedMutate(`/api/students/${studentId}/behaviour`, 'POST', {
                        category: payload.category,
                        factualNote: payload.factualNote,
                        followUp: payload.followUp,
                        visibility: payload.visibility,
                      });
                      if (ok) showToast(t('toasts.behaviourSaved'));
                      return ok;
                    }}
                  />
                )}

                {activeModule === 'biometric' && (
                  <BiometricView
                    workspace={workspace}
                    lang={lang}
                    currentRole={authState.role}
                    selectedSchoolId={selectedSchoolId}
                    authToken={authToken}
                    onNavigate={navigateToModule}
                    onProvisionDevice={async (payload) => {
                      const res = await authorizedRequest<{
                        device?: { deviceCode: string };
                        deviceTokenOnce?: string;
                      }>('/api/biometric/devices', 'POST', payload);
                      if (res.ok && res.data?.device && res.data.deviceTokenOnce) {
                        showToast(`${t('toasts.deviceProvisioned')} (${res.data.device.deviceCode})`);
                        return {
                          deviceCode: res.data.device.deviceCode,
                          deviceTokenOnce: res.data.deviceTokenOnce,
                        };
                      }
                      return null;
                    }}
                    onGrantConsent={async (payload) => {
                      const ok = await authorizedMutate('/api/biometric/consents', 'POST', payload);
                      if (ok) showToast(t('toasts.consentGranted'));
                      return ok;
                    }}
                    onWithdrawConsent={async (consentId) => {
                      const ok = await authorizedMutate(`/api/biometric/consents/${consentId}/withdraw`, 'POST');
                      if (ok) showToast(t('toasts.consentWithdrawn'));
                      return ok;
                    }}
                    onEnrollBiometric={async (payload) => {
                      const ok = await authorizedMutate('/api/biometric/enrollments', 'POST', payload);
                      if (ok) showToast(t('toasts.biometricBound'));
                      return ok;
                    }}
                    onManualAttendance={async (studentId, date, status) => {
                      const ok = await authorizedMutate('/api/attendance', 'POST', {
                        studentId,
                        date,
                        status,
                      });
                      if (ok) showToast(t('toasts.manualAttendanceSaved'));
                      return ok;
                    }}
                    onRefreshWorkspace={async () => {
                      await loadWorkspaceAndAuth();
                    }}
                  />
                )}

                {activeModule === 'e-learning' && (
                  <ELearningView
                    workspace={workspace}
                    lang={lang}
                    currentRole={authState.role}
                    onCreateCourse={async (payload) => {
                      const ok = await authorizedMutate('/api/courses', 'POST', {
                        ...payload,
                        schoolId: activeSchoolPayloadId,
                      });
                      if (ok) showToast(t('toasts.courseCreated'));
                      return ok;
                    }}
                    onCreateResource={async (
                      courseId,
                      payload: {
                        title: string;
                        resourceType: LearningResource['resourceType'];
                        resourceUrl: string;
                      },
                    ) => {
                      const ok = await authorizedMutate(`/api/courses/${courseId}/resources`, 'POST', payload);
                      if (ok) showToast(t('toasts.resourceAdded'));
                      return ok;
                    }}
                    onCreateAssignment={async (courseId, payload) => {
                      const ok = await authorizedMutate(`/api/courses/${courseId}/assignments`, 'POST', payload);
                      if (ok) showToast(t('toasts.assignmentPublished'));
                      return ok;
                    }}
                  />
                )}

                {activeModule === 'ai-assistant' && (
                  <AIAssistantView
                    auth={authState}
                    language={lang}
                    aiLogs={workspace.aiLogs}
                    onGenerateAi={async (payload) => {
                      const res = await authorizedRequest<{ entry: AiAssistanceEntry }>(
                        '/api/ai/assist',
                        'POST',
                        payload,
                      );
                      return res.ok && res.data?.entry
                        ? { ok: true, entry: res.data.entry }
                        : { ok: false, error: res.error };
                    }}
                    onMarkReviewed={async (id) =>
                      authorizedRequest(`/api/ai/logs/${id}/review`, 'POST')
                    }
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'certificates' && (
                  <CertificatesView
                    auth={authState}
                    students={workspace.students}
                    certificates={workspace.certificates}
                    onNavigate={navigateToModule}
                    onIssueCertificate={async (payload) => {
                      const res = await authorizedRequest<{ certificate: DigitalCertificateRecord }>(
                        '/api/certificates/issue',
                        'POST',
                        payload,
                      );
                      return res.ok && res.data?.certificate
                        ? { ok: true, certificate: res.data.certificate }
                        : { ok: false, error: res.error };
                    }}
                    onRevokeCertificate={async (id) =>
                      authorizedRequest(`/api/certificates/${id}/revoke`, 'POST')
                    }
                    onVerifyStage={async (id, stage, note) => {
                      const res = await authorizedRequest<{ certificate: DigitalCertificateRecord }>(
                        `/api/certificates/${id}/verify-stage`,
                        'POST',
                        { stage, note },
                      );
                      return res.ok && res.data?.certificate
                        ? { ok: true, certificate: res.data.certificate }
                        : { ok: false, error: res.error };
                    }}
                    onCorrectCertificate={async (id, payload) => {
                      const res = await authorizedRequest<{ certificate: DigitalCertificateRecord }>(
                        `/api/certificates/${id}/correct`,
                        'POST',
                        payload,
                      );
                      return res.ok && res.data?.certificate
                        ? { ok: true, certificate: res.data.certificate }
                        : { ok: false, error: res.error };
                    }}
                    onOwnerEditCertificate={async (id, payload) => {
                      const res = await authorizedRequest<{ certificate: DigitalCertificateRecord }>(
                        `/api/certificates/${id}`,
                        'PATCH',
                        payload,
                      );
                      return res.ok && res.data?.certificate
                        ? { ok: true, certificate: res.data.certificate }
                        : { ok: false, error: res.error };
                    }}
                    onVerifyCode={async (code) => {
                      const res = await fetch(`/api/certificates/verify/${encodeURIComponent(code)}`);
                      return (await res.json()) as {
                        verified: boolean;
                        status: string;
                        message?: string;
                        certificate?: Partial<DigitalCertificateRecord>;
                      };
                    }}
                  />
                )}

                {activeModule === 'scholarships' && (
                  <ScholarshipsView
                    auth={authState}
                    students={workspace.students}
                    programs={workspace.scholarshipPrograms}
                    applications={workspace.scholarshipApplications}
                    onCreateProgram={async (payload) =>
                      authorizedRequest('/api/scholarships', 'POST', payload)
                    }
                    onApplyScholarship={async (payload) =>
                      authorizedRequest('/api/scholarships/apply', 'POST', payload)
                    }
                    onReviewApplication={async (id, decision) =>
                      authorizedRequest(`/api/scholarships/applications/${id}/review`, 'POST', {
                        decision,
                      })
                    }
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'finance' && (
                  <FinanceView
                    workspace={workspace}
                    lang={lang}
                    onCreateInvoice={async (payload: {
                      studentId: string;
                      category: FeeInvoice['category'];
                      amountDue: number;
                      amountPaid: number;
                      dueDate: string;
                    }) => {
                      const ok = await authorizedMutate('/api/finance/invoices', 'POST', payload);
                      if (ok) showToast(t('toasts.invoiceCreated'));
                      return ok;
                    }}
                    onRecordPayment={async (invoiceId, paymentAmount) => {
                      const ok = await authorizedMutate(`/api/finance/invoices/${invoiceId}/payment`, 'POST', {
                        paymentAmount,
                      });
                      if (ok) showToast(t('toasts.paymentRecorded'));
                      return ok;
                    }}
                    onCreateTransaction={async (payload: {
                      transactionType: FinanceTransaction['transactionType'];
                      category: string;
                      description: string;
                      amount: number;
                      currency: 'ETB' | 'USD';
                      transactionDate: string;
                    }) => {
                      const ok = await authorizedMutate('/api/finance/transactions', 'POST', {
                        ...payload,
                        schoolId: activeSchoolPayloadId,
                      });
                      if (ok) showToast(t('toasts.transactionRecorded'));
                      return ok;
                    }}
                  />
                )}

                {(activeModule === 'analytics' || activeModule === 'admin-reports') && (
                  <AnalyticsView workspace={workspace} lang={lang} />
                )}

                {activeModule === 'parent-comm' && (
                  <ParentCommView
                    workspace={workspace}
                    lang={lang}
                    currentRole={authState.role}
                    onMarkNotificationRead={async (id) => {
                      const ok = await authorizedMutate(`/api/notifications/${id}/read`, 'POST');
                      return ok;
                    }}
                  />
                )}

                {activeModule === 'command-center' && (
                  <CommandCenterView workspace={workspace} lang={lang} />
                )}

                {(activeModule === 'sector-b' ||
                  activeModule === 'sector-i' ||
                  activeModule === 'sector-r' ||
                  activeModule === 'sector-y') && (
                  <InnovationHubView
                    activeSector={
                      activeModule === 'sector-b'
                        ? 'B'
                        : activeModule === 'sector-i'
                          ? 'I'
                          : activeModule === 'sector-r'
                            ? 'R'
                            : 'Y'
                    }
                    auth={authState}
                    listings={workspace.innovationListings}
                    opportunities={workspace.employmentOpportunities}
                    skillsPassports={workspace.skillsPassports}
                    onSubmitListing={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/innovations', 'POST', payload);
                      if (res.ok) showToast(t('toasts.innovationSubmitted'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onNavigate={navigateToModule}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {(activeModule === 'sector-j' ||
                  activeModule === 'sector-l' ||
                  activeModule === 'sector-o' ||
                  activeModule === 'sector-p' ||
                  activeModule === 'sector-q' ||
                  activeModule === 'sector-s' ||
                  activeModule === 'sector-t' ||
                  activeModule === 'sector-u' ||
                  activeModule === 'sector-v' ||
                  activeModule === 'sector-z') && (
                  <PublicGovernanceView
                    sectorCode={
                      activeModule.replace('sector-', '').toUpperCase() as
                        | 'J'
                        | 'L'
                        | 'O'
                        | 'P'
                        | 'Q'
                        | 'S'
                        | 'T'
                        | 'U'
                        | 'V'
                        | 'Z'
                    }
                    auth={authState}
                    projects={workspace.publicProjects}
                    feedbackItems={workspace.citizenFeedback}
                    services={workspace.esnxServices}
                    tourismSites={workspace.tourismSites}
                    onCreateProject={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/projects', 'POST', payload);
                      if (res.ok) showToast(t('toasts.projectAdded'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onSubmitFeedback={async (payload) => {
                      const res = await publicOrAuthPost('/api/esnx/feedback', payload);
                      if (res.ok) showToast(t('toasts.feedbackRecorded'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onRespondFeedback={async (id, status, officerResponse) => {
                      const res = await authorizedRequest(
                        `/api/esnx/feedback/${encodeURIComponent(id)}/respond`,
                        'POST',
                        { status, officerResponse },
                      );
                      if (res.ok) showToast(`${t('toasts.feedbackResponded')} (${status})`);
                      return { ok: res.ok, error: res.error };
                    }}
                    onNavigate={navigateToModule}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {(activeModule === 'sector-w' ||
                  activeModule === 'sector-x' ||
                  activeModule === 'sector-m' ||
                  activeModule === 'sector-h') && (
                  <WaterMarketplaceTourismView
                    sectorMode={
                      activeModule === 'sector-w'
                        ? 'water'
                        : activeModule === 'sector-x'
                          ? 'marketplace'
                          : activeModule === 'sector-m'
                            ? 'industry'
                            : 'healthcare'
                    }
                    auth={authState}
                    waterReports={workspace.waterReports}
                    localProducts={workspace.localProducts}
                    services={workspace.esnxServices}
                    onSubmitWaterReport={async (payload) => {
                      const res = await publicOrAuthPost('/api/esnx/water-reports', payload);
                      if (res.ok) showToast(t('toasts.waterAlertSubmitted'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onResolveWaterReport={async (id, status) => {
                      const res = await authorizedRequest(
                        `/api/esnx/water-reports/${encodeURIComponent(id)}/resolve`,
                        'POST',
                        { status },
                      );
                      if (res.ok) showToast(`${t('toasts.waterAlertResolved')} (${status})`);
                      return { ok: res.ok, error: res.error };
                    }}
                    onAddProduct={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/products', 'POST', payload);
                      if (res.ok) showToast(t('toasts.productListed'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onNavigate={navigateToModule}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'admin-accounts' && (
                  <UserProfilesView
                    auth={authState}
                    profiles={workspace.userProfiles}
                    userAccounts={workspace.userAccounts}
                    skillsPassports={workspace.skillsPassports}
                    onSaveMyProfile={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/profiles/me', 'POST', payload);
                      if (res.ok) showToast(t('toasts.profileSaved'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onUpdateSkillsPassportConsent={async (payload) => {
                      const res = await authorizedRequest(
                        '/api/esnx/skills-passport/consent',
                        'POST',
                        payload,
                      );
                      if (res.ok) showToast(t('toasts.skillsConsentUpdated'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onToggleAccountStatus={async (id, status) => {
                      const res = await authorizedRequest(
                        `/api/esnx/accounts/${encodeURIComponent(id)}/status`,
                        'POST',
                        { status },
                      );
                      if (res.ok) showToast(`${t('toasts.accountStatusUpdated')} (${status})`);
                      return { ok: res.ok, error: res.error };
                    }}
                    onUpdateAnyAccount={async (accountId, payload) => {
                      const res = await authorizedRequest(
                        `/api/esnx/accounts/${encodeURIComponent(accountId)}`,
                        'PATCH',
                        payload,
                      );
                      if (res.ok) showToast(t('toasts.accountStatusUpdated'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onUpdateAnyProfile={async (profileId, payload) => {
                      const res = await authorizedRequest(
                        `/api/esnx/profiles/${encodeURIComponent(profileId)}`,
                        'PATCH',
                        payload,
                      );
                      if (res.ok) showToast(t('toasts.profileSaved'));
                      return { ok: res.ok, error: res.error };
                    }}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {(activeModule === 'settings' ||
                  activeModule === 'backup-recovery' ||
                  activeModule === 'data-management' ||
                  activeModule === 'admin-settings') && (
                  <SettingsOfflineView
                    showQuickBar={showQuickBar}
                    onToggleQuickBar={setShowQuickBar}
                    showStatusBanners={showStatusBanners}
                    onToggleStatusBanners={setShowStatusBanners}
                    bannerError={bannerError}
                    bannerSuccess={bannerSuccess}
                    onClearBannerError={() => setBannerError('')}
                    onClearBannerSuccess={() => setBannerSuccess('')}
                    systemTestingActive={Boolean(workspace?.systemTestingState?.active)}
                    onReturnHome={returnToAnimatedLauncher}
                    onReplayAnimation={() => setShowLaunchSplash(true)}
                    onOpenInstall={() => navigateToModule('install-hub')}
                    mode={
                      activeModule === 'backup-recovery'
                        ? 'backup'
                        : activeModule === 'data-management'
                          ? 'data'
                          : activeModule === 'admin-settings'
                            ? 'config'
                            : 'offline'
                    }
                    auth={authState}
                    workspace={workspace}
                    appLinkConfig={appLink}
                    offlineSimulated={offlineSimulated}
                    onToggleOfflineSimulated={setOfflineSimulated}
                    students={workspace.students}
                    subjects={workspace.subjects}
                    courses={workspace.courses}
                    learningResources={workspace.learningResources}
                    integrations={workspace.integrations}
                    syncLogs={workspace.syncLogs}
                    paymentSettings={workspace.paymentSettings}
                    onUpdateAppLink={async (payload) => {
                      const res = await authorizedRequest<{ appLinkConfig?: ApplicationLinkConfig }>(
                        '/api/esnx/app-link',
                        'PATCH',
                        payload,
                      );
                      if (res.ok) showToast(t('toasts.appLinkSaved'));
                      return {
                        ok: res.ok,
                        appLinkConfig: res.data?.appLinkConfig,
                        error: res.error,
                      };
                    }}
                    onValidateAppLink={async (url) => {
                      const res = await authorizedRequest<{
                        reachable?: boolean;
                        status?: string;
                        error?: string;
                      }>('/api/esnx/app-link/validate', 'POST', url ? { url } : {});
                      if (res.ok) {
                        showToast(
                          res.data?.reachable
                            ? t('toasts.appLinkReachable')
                            : t('toasts.appLinkUnreachable'),
                        );
                      }
                      return { ok: res.ok, error: res.error };
                    }}
                    onSyncBatch={async (items: OfflineQueuedItem[]) => {
                      const res = await authorizedRequest<{
                        syncedCount: number;
                        conflictCount: number;
                        results: Array<{ clientId: string; type: string; status: string; detail: string }>;
                      }>('/api/sync/batch', 'POST', {
                        items: items.map((i) => ({
                          clientId: i.clientId,
                          type: i.type,
                          payload: i.payload,
                        })),
                      });
                      return res.ok && res.data
                        ? {
                            ok: true,
                            syncedCount: res.data.syncedCount,
                            conflictCount: res.data.conflictCount,
                            results: res.data.results,
                          }
                        : { ok: false, error: res.error };
                    }}
                    onAddCustomLanguage={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/i18n/languages', 'POST', payload);
                      if (res.ok) {
                        registerCustomLanguagePack({
                          code: payload.code,
                          name: payload.name,
                          nativeName: payload.nativeName,
                          direction: 'ltr',
                          translations: payload.translations,
                          updatedBy: authState.userName || 'admin',
                          updatedAt: new Date().toISOString(),
                        });
                        showToast(t('common.success'));
                      }
                      return { ok: res.ok, error: res.error };
                    }}
                    onSaveTranslationOverride={async (payload) => {
                      const res = await authorizedRequest('/api/esnx/i18n/overrides', 'POST', payload);
                      if (res.ok) {
                        applyTranslationOverrides([
                          {
                            id: `ov-${Date.now()}`,
                            lang: payload.lang,
                            key: payload.key,
                            value: payload.value,
                            reviewedBy: authState.userName || 'admin',
                            reviewedAt: new Date().toISOString(),
                          },
                        ]);
                        showToast(t('common.success'));
                      }
                      return { ok: res.ok, error: res.error };
                    }}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'global-passport' && (
                  <GlobalPassportView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'smart-call-x' && (
                  <SmartCallXView
                    auth={authState}
                    token={authToken}
                    notifications={workspace.notifications}
                    callxMessages={workspace.callxMessages || []}
                    callxCalls={workspace.callxCalls || []}
                    callxGroups={workspace.callxGroups || []}
                    telecomGateway={workspace.telecomGateway}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'server-status' && (
                  <ServerStatusView auth={authState} token={authToken} />
                )}

                {activeModule === 'app-analyzer' && (
                  <AppAnalyzerProView
                    auth={authState}
                    token={authToken}
                    lang={lang}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'offline-dev-studio' && (
                  <OfflineDevStudioView
                    auth={authState}
                    token={authToken}
                    lang={lang}
                    offlineSimulated={offlineSimulated}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'master-governance' && (
                  <MasterGovernanceView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onRefresh={() => loadWorkspaceAndAuth()}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'support-center' && (
                  <SupportCenterView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onRefresh={() => loadWorkspaceAndAuth()}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'system-testing' && (
                  <SystemTestingView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'fayida-koo' && (
                  <FayidaKooView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onNavigate={navigateToModule}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequestAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'uems-infinity' && (
                  <UemsInfinityView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onNavigate={navigateToModule}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'super-ecosystem' && (
                  <UemsSuperEcosystemView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onNavigate={navigateToModule}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'global-network' && (
                  <UemsGlobalNetworkView
                    auth={authState}
                    token={authToken}
                    workspace={workspace}
                    onNavigate={navigateToModule}
                    onRefresh={() => void loadWorkspaceAndAuth()}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'enterprise-control' && (
                  <EnterpriseControlView
                    workspace={workspace}
                    authState={authState}
                    authToken={authToken}
                    onRefreshWorkspace={async () => {
                      await loadWorkspaceAndAuth();
                    }}
                  />
                )}

                {activeModule === 'smart-documents' && (
                  <SmartDocumentsView
                    workspace={workspace}
                    authToken={authToken}
                    onRefreshWorkspace={async () => {
                      await loadWorkspaceAndAuth();
                    }}
                  />
                )}

                {activeModule === 'attendance-security' && (
                  <AttendanceSecurityView
                    workspace={workspace}
                    authToken={authToken}
                    offlineSimulated={offlineSimulated}
                  />
                )}

                {activeModule === 'developer-portal' && (
                  <DeveloperPortalView
                    workspace={workspace}
                    authState={authState}
                    authToken={authToken}
                  />
                )}

                {activeModule === 'student-behaviour' && (
                  <StudentBehaviourView
                    auth={authState}
                    authToken={authToken}
                    students={workspace.students}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'xbusiness' && (
                  <XBusinessView
                    auth={authState}
                    authToken={authToken}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'ethiopia-2050' && (
                  <Ethiopia2050View
                    auth={authState}
                    authToken={authToken}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeModule === 'online-data-storage' && <OnlineDataStorageView />}

                {activeModule === 'cloud-account-link' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Google / Email Cloud Account Link…
                      </div>
                    }
                  >
                    <CloudAccountConnectView
                      serverStudentCount={workspace.students.length}
                      cloudStudentCount={cloudStudents.length}
                      mirroredStudentCount={mirroredStudents.length}
                      cloudSyncing={cloudSyncing}
                      onSyncAllNow={handleSyncCloudNow}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'developer-master-spec' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Developer Master Specification…
                      </div>
                    }
                  >
                    <DeveloperMasterSpecView
                      workspace={workspaceWithCloudStudents || workspace}
                      authState={authState}
                      authToken={authToken}
                      cloudUserEmail={cloudUserEmail}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'work-reports-hub' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Work Reports, Plans &amp; Warning Letters…
                      </div>
                    }
                  >
                    <WorkReportsHubView
                      token={authToken}
                      userRole={authState.role}
                      userName={authState.userName || 'Administrator'}
                      onNavigate={navigateToModule}
                      onRequestAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'radar-security' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Radar Disturbance Watch…
                      </div>
                    }
                  >
                    <RadarSecurityView
                      token={authToken}
                      userRole={authState.role}
                      onNavigate={navigateToModule}
                      onRequestAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'master-ecosystem' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading National Digital Ecosystem Master Plan…
                      </div>
                    }
                  >
                    <MasterEcosystemView
                      authToken={authToken}
                      darkMode={darkMode}
                      onToggleDarkMode={() => setDarkMode((d) => !d)}
                      onNavigate={navigateToModule}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'ethio-smart-suite' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        Loading Ethio Smart Suite (25)…
                      </div>
                    }
                  >
                    <EthioSmartSuiteView
                      authToken={authToken}
                      userName={authState.userName || 'Guest User'}
                      initialToolId={activeSmartTool}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'public-safety-vault' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        Loading Public Safety Radar &amp; Evidence Vault…
                      </div>
                    }
                  >
                    <PublicSafetyVaultView
                      authToken={authToken}
                      isAdmin={authState.authenticated && (authState.role === 'national_admin' || authState.role === 'regional_admin' || authState.role === 'school_admin')}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'device-protect-x' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        Loading Ethio Device Protect &amp; Recovery X…
                      </div>
                    }
                  >
                    <DeviceProtectView
                      authToken={authToken}
                      isAdmin={authState.authenticated && (authState.role === 'national_admin' || authState.role === 'regional_admin' || authState.role === 'school_admin')}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'ethio-job-radar' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        Loading Ethio Job Radar X…
                      </div>
                    }
                  >
                    <JobRadarXView
                      authToken={authToken}
                      isAdmin={authState.authenticated && (authState.role === 'national_admin' || authState.role === 'regional_admin' || authState.role === 'school_admin')}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'life-transformation-engine' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        Loading Life Transformation Engine…
                      </div>
                    }
                  >
                    <LifeTransformationView
                      authToken={authToken}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'national-integrations' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading National Digital Integrations…
                      </div>
                    }
                  >
                    <NationalIntegrationsView
                      authToken={authToken}
                      isAdmin={authState.authenticated && (authState.role === 'national_admin' || authState.role === 'regional_admin')}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'smart-health-hub' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Smart Health System…
                      </div>
                    }
                  >
                    <SmartHealthHubView
                      authToken={authToken}
                      userName={authState.userName || 'Guest User'}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'cost-of-living-tenant' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Price, Rent &amp; Tenant Protection…
                      </div>
                    }
                  >
                    <CostOfLivingTenantView
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'smart-education-x' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Ethio Smart Education X (v12)…
                      </div>
                    }
                  >
                    <SmartEducationV12View
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'smart-radar-x' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Ethio Smart Radar X (v13)…
                      </div>
                    }
                  >
                    <SmartRadarV13View
                      authToken={authToken}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'safety-radar-v135' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Ethio Smart Community &amp; School Safety Radar X (v13.5)…
                      </div>
                    }
                  >
                    <SafetyRadarV135View
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'qr-attendance-x' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Ethio Smart Attendance &amp; Identity Verification X…
                      </div>
                    }
                  >
                    <QrClassroomAttendanceView
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'school-intelligence-v2' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Ethio Smart School Intelligence X (v2.0)…
                      </div>
                    }
                  >
                    <SchoolIntelligenceV2View
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'esnx-v3-brain' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading ESN-X v3.0 Global Brain…
                      </div>
                    }
                  >
                    <EsnxV3BrainView
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'install-hub' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading One-Click Install Hub…
                      </div>
                    }
                  >
                    <OneClickInstallView />
                  </Suspense>
                )}

                {activeModule === 'menu-control' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Master Admin Menu Control…
                      </div>
                    }
                  >
                    <MenuControlView
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onPolicyUpdated={() => void fetchEffectiveMenuAccess(authToken)}
                    />
                  </Suspense>
                )}

                {activeModule === 'smart-mark-list' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Miracle X Smart Mark List 3.0…
                      </div>
                    }
                  >
                    <SmartMarkListView
                      authToken={authToken}
                      userRole={authState.role}
                      userName={authState.userName}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'global-mobility-x' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Global Smart Mobility v10…
                      </div>
                    }
                  >
                    <GlobalMobilityV10View
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'ethio-smart-transit' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Ethio Smart Transit X &amp; Auto Fare…
                      </div>
                    }
                  >
                    <UniversalTransitView
                      authToken={authToken}
                      userRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'smart-transport-hub' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Smart Transportation System…
                      </div>
                    }
                  >
                    <SmartTransportHubView
                      authToken={authToken}
                      userName={authState.userName || 'Guest User'}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'tourism-culture-hub' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Smart Tourism &amp; Culture…
                      </div>
                    }
                  >
                    <TourismCultureHubView
                      authToken={authToken}
                      userName={authState.userName || 'Guest User'}
                      tourismSites={workspace.tourismSites || []}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onNavigate={navigateToModule}
                    />
                  </Suspense>
                )}

                {activeModule === 'all-app-zip' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading all this application ZIP…
                      </div>
                    }
                  >
                    <AllAppZipView
                      onNavigate={navigateToModule}
                      isOnline={network.status !== 'offline'}
                    />
                  </Suspense>
                )}

                {activeModule === 'zip-center' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading ZIP Source &amp; Toolkit Center…
                      </div>
                    }
                  >
                    <ZipCenterView
                      onNavigate={navigateToModule}
                      isOnline={network.status !== 'offline'}
                      onTriggerSync={async () => {
                        if (!authToken) {
                          showToast('Sign in first to synchronize queued offline changes.');
                          return;
                        }
                        const q = await readOfflineQueue();
                        if (!q.items.length) return;
                        const res = await authorizedRequest<{
                          syncedCount: number;
                          conflictCount: number;
                          results?: OfflineSyncResult[];
                        }>('/api/sync/batch', 'POST', {
                          items: q.items.map((i) => ({
                            clientId: i.clientId,
                            type: i.type,
                            payload: i.payload,
                          })),
                        });
                        if (res.ok && res.data) {
                          const updated = await updateOfflineQueueAfterSync(
                            q.items,
                            Array.isArray(res.data.results) ? res.data.results : [],
                          );
                          if (updated.reviewCount > 0) {
                            setBannerError(
                              `Synced ${res.data.syncedCount} offline record(s). ${updated.reviewCount} record(s) require review and remain saved locally.`,
                            );
                          } else {
                            showToast(`Synced ${res.data.syncedCount} offline record(s).`);
                          }
                        } else {
                          await writeOfflineQueue(q.items);
                        }
                      }}
                    />
                  </Suspense>
                )}

                {activeModule === 'github-center' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading GitHub Center…
                      </div>
                    }
                  >
                    <GitHubCenterView
                      onNavigate={navigateToModule}
                      isOnline={network.status !== 'offline'}
                    />
                  </Suspense>
                )}

                {activeModule === 'app-update' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Update &amp; Live ZIP Runner…
                      </div>
                    }
                  >
                    <AppUpdateView onNavigate={navigateToModule} />
                  </Suspense>
                )}

                {activeModule === 'devops-center' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Node.js &amp; Docker Center…
                      </div>
                    }
                  >
                    <DevOpsCenterView
                      onNavigate={navigateToModule}
                      authToken={authToken}
                      isAdmin={authState.authenticated && authState.role === 'national_admin'}
                      onRequestAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )}

                {activeModule === 'student-protection' && (
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                        Loading Student Record Protection Vault…
                      </div>
                    }
                  >
                    <StudentProtectionView
                      authToken={authToken}
                      currentRole={authState.role}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onRefreshWorkspace={async () => {
                        await loadWorkspaceAndAuth();
                      }}
                    />
                  </Suspense>
                )}

                {activeModule === 'about-legal' && <AboutLegalView />}

                {activeModule === 'security' && (
                  <SecurityAuditView
                    workspace={workspace}
                    lang={lang}
                    authState={authState}
                    onSwitchRole={handleSwitchRole}
                    onReviewApproval={async (approvalId, decision, reviewNote) => {
                      const ok = await authorizedMutate(`/api/document-approvals/${approvalId}/review`, 'POST', {
                        decision,
                        reviewNote,
                      });
                      if (ok) showToast(`${t('common.success')}: ${decision}`);
                      return ok;
                    }}
                    onBeginMfaEnroll={async () => {
                      const res = await authorizedRequest<{
                        secretBase32: string;
                        otpauthUri: string;
                        currentCode: string;
                      }>('/api/auth/mfa/enroll', 'POST');
                      return res.ok && res.data ? res.data : null;
                    }}
                    onConfirmMfaEnroll={async (code) => {
                      const ok = await authorizedMutate('/api/auth/mfa/verify-enroll', 'POST', { code });
                      if (ok) showToast(t('common.success'));
                      return ok;
                    }}
                    onDisableMfa={async (code) => {
                      const ok = await authorizedMutate('/api/auth/mfa/disable', 'POST', { code });
                      if (ok) showToast(t('common.success'));
                      return ok;
                    }}
                  />
                )}
              </>
            )}
            {activeModule !== 'dashboard' && showQuickBar && <div className="h-16 no-print" aria-hidden="true" />}
          </main>
        </div>
      </div>

      {activeModule !== 'dashboard' && showQuickBar && (
        <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 px-3 py-2 shadow-lg backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
            <button
              type="button"
              onClick={returnToAnimatedLauncher}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-transform active:scale-95 hover:bg-emerald-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>
                {lang === 'om' ? "Deebi'i" : lang === 'am' ? 'ተመለስ' : 'Back to Home'}
              </span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowLaunchSplash(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">
                  {lang === 'om' ? 'Animation Irra Deebi\'i' : lang === 'am' ? 'አኒሜሽን ድገም' : 'Replay Animation'}
                </span>
                <span className="sm:hidden">
                  {lang === 'om' ? 'Animation' : lang === 'am' ? 'አኒሜሽን' : 'Splash'}
                </span>
              </button>
              {activeModule !== 'install-hub' && (
                <button
                  type="button"
                  onClick={() => navigateToModule('install-hub')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {lang === 'om' ? 'App Fe\'i' : lang === 'am' ? 'አፕ ጫን' : 'Install App'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <LaunchSplashOverlay
        visible={showLaunchSplash}
        lang={lang}
        profile={{
          userName: authState.userName,
          username: authState.username,
          role: authState.role,
          authenticated: authState.authenticated,
        }}
        onFinish={() => setShowLaunchSplash(false)}
      />

      <AdminAuthModal
        open={authModalOpen}
        initialMode={authInitialMode}
        authState={authState}
        authToken={authToken}
        lang={lang}
        onChangeLanguage={(code) => void handleChangeLanguage(code)}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        onLogout={() => {
          void handleLogout();
        }}
      />

      {showStatusBanners && network.status === 'offline' && (
        <div
          className={`fixed left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg ${
            activeModule !== 'dashboard' ? 'bottom-16' : 'bottom-4'
          }`}
        >
          <WifiOff className="h-3.5 w-3.5 animate-pulse" />
          <span>{t('common.offlineMode')} — {t('common.offlineQueueActive')}</span>
        </div>
      )}
    </div>
  );
}
