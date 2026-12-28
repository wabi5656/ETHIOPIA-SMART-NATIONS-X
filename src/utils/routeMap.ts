import type { ModuleKey } from '../types/uems.ts';

export const MODULE_ROUTE_MAP: Record<ModuleKey, string> = {
  // 26 National Sectors (A-Z)
  agriculture: '/sectors/agriculture-food-security',
  'sector-b': '/sectors/business-investment',
  'national-services': '/sectors/citizen-services',
  'national-id': '/sectors/digital-identity-fayda',
  'education-bridge': '/sectors/education-uems-bridge',
  employment: '/sectors/employment-skills',
  finance: '/sectors/financial-services',
  'sector-h': '/sectors/healthcare-medical',
  'sector-i': '/sectors/innovation-technology',
  'sector-j': '/sectors/justice-legal',
  'e-learning': '/sectors/knowledge-digital-library',
  'sector-l': '/sectors/land-property',
  'sector-m': '/sectors/manufacturing-industry',
  analytics: '/sectors/national-analytics',
  'sector-o': '/sectors/online-government-services',
  'sector-p': '/sectors/public-participation-feedback',
  'sector-q': '/sectors/quality-assurance-standards',
  'sector-r': '/sectors/research-development',
  'sector-s': '/sectors/smart-cities-infrastructure',
  'sector-t': '/sectors/transportation-logistics',
  'sector-u': '/sectors/utilities-energy',
  'sector-v': '/sectors/veteran-social-support',
  'sector-w': '/sectors/water-environment',
  'sector-x': '/sectors/exchange-local-marketplace',
  'sector-y': '/sectors/youth-empowerment',
  'sector-z': '/sectors/disaster-response-zero-hunger',

  // UEMS X Core Modules
  'uems-infinity': '/uems/infinity',
  'super-ecosystem': '/uems/super-ecosystem',
  'global-network': '/uems/global-network',
  'enterprise-control': '/uems/enterprise-control',
  'smart-documents': '/uems/smart-documents',
  'attendance-security': '/uems/attendance-security',
  'developer-portal': '/uems/developer-portal',
  'student-behaviour': '/uems/student-behaviour',
  xbusiness: '/sectors/xbusiness-2-0',
  'ethiopia-2050': '/sectors/ethiopia-2050',
  'school-registration': '/uems/schools/registration',
  institutions: '/uems/institutions',
  registration: '/uems/registration',
  students: '/uems/students',
  teachers: '/uems/teachers',
  classes: '/uems/classes',
  academics: '/uems/academics',
  biometric: '/uems/biometric',
  examinations: '/uems/examinations',
  'academic-records': '/uems/academic-records',
  'smart-mark-list': '/uems/smart-mark-list',
  'global-passport': '/uems/global-passport',
  certificates: '/uems/certificates',
  'parent-comm': '/uems/parent-comm',
  scholarships: '/uems/scholarships',
  'ai-assistant': '/uems/ai-assistant',

  // System Admin, Governance, Tools & Support
  dashboard: '/system/dashboard',
  'admin-accounts': '/system/accounts',
  'master-governance': '/system/master-governance',
  'smart-call-x': '/system/smart-call-x',
  'server-status': '/system/server-status',
  security: '/system/security',
  'backup-recovery': '/system/backup-recovery',
  'command-center': '/system/command-center',
  'data-management': '/system/data-management',
  'online-data-storage': '/system/online-data-storage',
  'zip-center': '/system/zip',
  'all-app-zip': '/system/all-app-zip',
  'github-center': '/system/github',
  'app-update': '/system/update',
  'devops-center': '/system/devops',
  'student-protection': '/system/student-protection',
  'cloud-account-link': '/system/cloud-account',
  'developer-master-spec': '/system/developer-master-spec',
  'work-reports-hub': '/system/work-reports',
  'radar-security': '/system/radar',
  'master-ecosystem': '/system/national-ecosystem',
  'national-integrations': '/system/national-integrations',
  'smart-health-hub': '/sectors/smart-health-system',
  'smart-transport-hub': '/sectors/smart-transportation',
  'ethio-smart-transit': '/sectors/ethio-smart-transit-x',
  'global-mobility-x': '/sectors/global-smart-mobility-v10',
  'smart-education-x': '/sectors/ethio-smart-education-x',
  'smart-radar-x': '/sectors/ethio-smart-radar-x',
  'safety-radar-v135': '/sectors/school-community-safety-radar',
  'qr-attendance-x': '/uems/qr-classroom-attendance',
  'school-intelligence-v2': '/uems/school-intelligence-v2',
  'esnx-v3-brain': '/esnx/v3-global-brain',
  'install-hub': '/install',
  'menu-control': '/system/menu-control',
  'cost-of-living-tenant': '/sectors/cost-of-living-tenant-protection',
  'tourism-culture-hub': '/sectors/tourism-culture',
  'ethio-smart-suite': '/system/ethio-smart-suite',
  'public-safety-vault': '/system/public-safety-vault',
  'device-protect-x': '/system/device-protect-x',
  'ethio-job-radar': '/sectors/ethio-job-radar-x',
  'life-transformation-engine': '/sectors/life-transformation-engine',
  notifications: '/system/notifications',
  settings: '/system/settings-offline',
  'admin-reports': '/system/admin-reports',
  'admin-settings': '/system/admin-settings',
  'app-analyzer': '/system/app-analyzer',
  'offline-dev-studio': '/system/offline-dev-studio',
  'support-center': '/support',
  'about-legal': '/system/about-legal',
  'system-testing': '/system/testing-mode',
  'fayida-koo': '/fayida-koo',
};

const APP_BASE = typeof import.meta.env !== 'undefined' ? import.meta.env.BASE_URL.replace(/\/$/, '') : '';
if (APP_BASE) {
  for (const key of Object.keys(MODULE_ROUTE_MAP) as ModuleKey[]) {
    MODULE_ROUTE_MAP[key] = APP_BASE + MODULE_ROUTE_MAP[key];
  }
}

const PATH_TO_MODULE = new Map<string, ModuleKey>(
  (Object.entries(MODULE_ROUTE_MAP) as Array<[ModuleKey, string]>).map(([k, v]) => [v.toLowerCase(), k]),
);

export function getRouteForModule(moduleKey: ModuleKey): string {
  return MODULE_ROUTE_MAP[moduleKey] || '/system/dashboard';
}

export function resolveModuleFromPathname(pathname: string): ModuleKey | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (normalized === '/') return 'dashboard';
  const direct = PATH_TO_MODULE.get(normalized);
  if (direct) return direct;
  for (const [route, mod] of PATH_TO_MODULE.entries()) {
    if (normalized.startsWith(`${route}/`)) return mod;
  }
  return null;
}

export function getModuleCategory(
  moduleKey: ModuleKey,
): 'SECTOR_AZ' | 'SYSTEM_ADMIN' | 'UEMS_CORE' | 'SUPPORT' {
  if (moduleKey === 'support-center') return 'SUPPORT';
  const path = MODULE_ROUTE_MAP[moduleKey];
  if (path.startsWith('/sectors/')) return 'SECTOR_AZ';
  if (path.startsWith('/uems/')) return 'UEMS_CORE';
  return 'SYSTEM_ADMIN';
}
