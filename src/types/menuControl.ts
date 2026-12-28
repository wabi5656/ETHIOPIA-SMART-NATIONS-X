import type { ModuleKey } from './uems.ts';

export type MenuAccessMode = 'admin_only' | 'all_users' | 'selected_users';

export type MenuCategoryLabel = 'SECTOR_AZ' | 'SYSTEM_ADMIN' | 'UEMS_CORE' | 'SUPPORT';

export interface MenuPermissionRule {
  menuKey: ModuleKey;
  name: string;
  description: string;
  category: MenuCategoryLabel;
  routePath: string;
  /** Master on/off switch. When false, only Super Admin sees it inside Menu Control and nobody else can access it. */
  enabled: boolean;
  /**
   * Category A checkbox:
   * - true  => Category A (Admin and Authorized Users)
   * - false => Category B (Admin Only)
   */
  userAccessChecked: boolean;
  /**
   * Access scope when userAccessChecked is true:
   * - 'admin_only': Category B (always mirrors userAccessChecked === false)
   * - 'all_users': All ordinary users (and signed-out viewers for public-facing menus)
   * - 'selected_users': Only explicitly selected accounts (usernames or account IDs)
   */
  accessMode: MenuAccessMode;
  allowedUsernames: string[];
  allowedAccountIds: string[];
  /**
   * Locked administrative menus (like 'menu-control' itself) that can never be opened
   * to ordinary users or disabled from the Super Admin dashboard.
   */
  protectedAdminOnly: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface MenuPermissionSnapshot {
  id: string;
  version: number;
  savedBy: string;
  savedAt: string;
  summary: string;
  rules: MenuPermissionRule[];
}

export interface MenuPermissionState {
  version: number;
  updatedBy: string;
  updatedAt: string;
  rules: MenuPermissionRule[];
  snapshots: MenuPermissionSnapshot[];
}

export interface EffectiveMenuAccessResponse {
  version: number;
  updatedAt: string;
  isSuperAdmin: boolean;
  role: string;
  allowedMenus: ModuleKey[];
  deniedMenus: ModuleKey[];
  disabledMenus: ModuleKey[];
  menuReasons: Partial<Record<ModuleKey, string>>;
  platformSyncTargets: string[];
  syncSource: string;
}
