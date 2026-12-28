import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  Bus,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Cloud,
  Code2,
  Compass,
  CreditCard,
  Database,
  Download,
  FileArchive,
  FileText,
  Fingerprint,
  FlaskConical,
  Globe,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  IdCard,
  Info,
  Landmark,
  Layers,
  LayoutGrid,
  LifeBuoy,
  Lock,
  MessageSquare,
  Moon,
  PhoneCall,
  Radar,
  RefreshCw,
  Scale,
  School,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SignalLow,
  Sparkles,
  Sprout,
  Sun,
  Truck,
  UserCheck,
  UserCog,
  Users,
  Wifi,
  WifiOff,
  Workflow,
  X,
} from 'lucide-react';
import type { Language, ModuleKey } from '../../types/uems.ts';
import {
  getConnectionSnapshot,
  isLowBandwidthModeEnabled,
  setLowBandwidthModeEnabled,
  type ConnectionSnapshot,
} from '../../utils/networkStatus.ts';
import {
  countPendingSyncItems,
  readRecentApps,
  recordRecentApp,
} from '../../utils/mobileSyncEngine.ts';

interface DrawerAppItem {
  id: string;
  key: ModuleKey;
  label: string;
  category:
    | 'ESN-X Top 20'
    | 'Education'
    | 'Safety & Gov'
    | 'Mobility & Economy'
    | 'Work & Comms'
    | 'Admin & Tools';
  icon: React.ComponentType<{ className?: string }>;
  tileClass: string;
  keywords?: string;
}

interface Props {
  lang: Language;
  t: (key: string) => string;
  onNavigate: (moduleKey: ModuleKey) => void;
  onSwitchToAnalytics?: () => void;
  unreadNoticesCount?: number;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  isModuleVisible?: (key: ModuleKey) => boolean;
}

const FAV_STORAGE_KEY = 'esnx_smart_drawer_favorites_v1';
const MODE_STORAGE_KEY = 'esnx_smart_drawer_mode_v2';

const DEFAULT_FAVORITES: ModuleKey[] = [
  'smart-mark-list',
  'smart-education-x',
  'qr-attendance-x',
  'school-intelligence-v2',
  'safety-radar-v135',
  'esnx-v3-brain',
  'global-mobility-x',
  'smart-call-x',
];

// Exact 20 Universal ESN-X Menu Icons — every single item maps to a real working module!
const TOP_20_CATALOG: Array<Omit<DrawerAppItem, 'category'>> = [
  { id: 't20-1', key: 'smart-education-x', label: 'Smart Education X', icon: GraduationCap, tileClass: 'bg-gradient-to-br from-sky-500 to-blue-700', keywords: 'barnoota education learning' },
  { id: 't20-2', key: 'qr-attendance-x', label: 'Smart Attendance X', icon: ClipboardCheck, tileClass: 'bg-gradient-to-br from-blue-500 to-indigo-700', keywords: 'argama qr attendance' },
  { id: 't20-3', key: 'teachers', label: 'Smart Teacher X', icon: UserCheck, tileClass: 'bg-gradient-to-br from-teal-500 to-emerald-700', keywords: 'barsiisaa teacher planner' },
  { id: 't20-4', key: 'school-intelligence-v2', label: 'Academic Supervision X', icon: School, tileClass: 'bg-gradient-to-br from-emerald-500 to-teal-800', keywords: 'supervision hierarchy school v2' },
  { id: 't20-5', key: 'smart-health-hub', label: 'Smart Health X', icon: HeartPulse, tileClass: 'bg-gradient-to-br from-rose-500 to-pink-700', keywords: 'fayyaa health clinic' },
  { id: 't20-6', key: 'global-mobility-x', label: 'Smart Mobility X', icon: Bus, tileClass: 'bg-gradient-to-br from-amber-500 to-orange-700', keywords: 'geejjiba mobility bus' },
  { id: 't20-7', key: 'ethio-smart-transit', label: 'Smart Transport Fare X', icon: Truck, tileClass: 'bg-gradient-to-br from-orange-500 to-red-600', keywords: 'fare km taxi transit' },
  { id: 't20-8', key: 'finance', label: 'Smart Economy X', icon: CreditCard, tileClass: 'bg-gradient-to-br from-emerald-600 to-green-800', keywords: 'dinagdee economy finance' },
  { id: 't20-9', key: 'cost-of-living-tenant', label: 'Price Comparison X', icon: Scale, tileClass: 'bg-gradient-to-br from-lime-500 to-emerald-700', keywords: 'gatii price market compare' },
  { id: 't20-10', key: 'cost-of-living-tenant', label: 'Rental Protection X', icon: Home, tileClass: 'bg-gradient-to-br from-cyan-600 to-teal-800', keywords: 'kireeffannaa rent tenant' },
  { id: 't20-11', key: 'ethio-job-radar', label: 'Smart Employment X', icon: Briefcase, tileClass: 'bg-gradient-to-br from-blue-600 to-indigo-800', keywords: 'hojii jobs career' },
  { id: 't20-12', key: 'sector-x', label: 'Smart Marketplace X', icon: ShoppingBag, tileClass: 'bg-gradient-to-br from-pink-500 to-orange-600', keywords: 'gabaa marketplace' },
  { id: 't20-13', key: 'safety-radar-v135', label: 'Community Safety X', icon: ShieldAlert, tileClass: 'bg-gradient-to-br from-rose-600 to-red-800', keywords: 'nageenya safety safeguarding' },
  { id: 't20-14', key: 'national-services', label: 'Government Services X', icon: Landmark, tileClass: 'bg-gradient-to-br from-sky-600 to-indigo-800', keywords: 'mootummaa government services' },
  { id: 't20-15', key: 'ai-assistant', label: 'Universal AI Assistant X', icon: Bot, tileClass: 'bg-gradient-to-br from-fuchsia-500 to-violet-700', keywords: 'ai assistant agent' },
  { id: 't20-16', key: 'esnx-v3-brain', label: 'Problem-to-Solution X', icon: Workflow, tileClass: 'bg-gradient-to-br from-indigo-500 to-violet-700', keywords: 'problem solution v3 brain' },
  { id: 't20-17', key: 'notifications', label: 'Notifications X', icon: Bell, tileClass: 'bg-gradient-to-br from-amber-500 to-red-500', keywords: 'beeksisa alerts notices' },
  { id: 't20-18', key: 'admin-accounts', label: 'User Profile X', icon: UserCog, tileClass: 'bg-gradient-to-br from-slate-600 to-zinc-800', keywords: 'profile account user' },
  { id: 't20-19', key: 'security', label: 'Security Center X', icon: Lock, tileClass: 'bg-gradient-to-br from-zinc-700 to-slate-900', keywords: 'security mfa privacy' },
  { id: 't20-20', key: 'settings', label: 'Application Settings X', icon: Settings, tileClass: 'bg-gradient-to-br from-teal-600 to-slate-700', keywords: 'settings offline sync' },
];

const EXTRA_CATALOG: Array<Omit<DrawerAppItem, 'id' | 'label'>> = [
  // Education
  { key: 'smart-mark-list', category: 'Education', icon: ClipboardCheck, tileClass: 'bg-gradient-to-br from-emerald-500 to-teal-700', keywords: 'mark list qabxii economics grade report card bulk save' },
  { key: 'smart-radar-x', category: 'Work & Comms', icon: Radar, tileClass: 'bg-gradient-to-br from-cyan-500 to-teal-700', keywords: 'radar v13 voice meeting transcript' },
  { key: 'students', category: 'Education', icon: Users, tileClass: 'bg-gradient-to-br from-blue-400 to-blue-600', keywords: 'students roster profile' },
  { key: 'classes', category: 'Education', icon: Layers, tileClass: 'bg-gradient-to-br from-amber-500 to-orange-600', keywords: 'classes sections' },
  { key: 'academics', category: 'Education', icon: BookOpen, tileClass: 'bg-gradient-to-br from-emerald-600 to-green-800', keywords: 'marks transcript grades' },
  { key: 'examinations', category: 'Education', icon: Award, tileClass: 'bg-gradient-to-br from-orange-500 to-red-600', keywords: 'exam test assessment' },
  { key: 'academic-records', category: 'Education', icon: FileText, tileClass: 'bg-gradient-to-br from-slate-600 to-slate-800', keywords: 'records history' },
  { key: 'e-learning', category: 'Education', icon: Globe, tileClass: 'bg-gradient-to-br from-sky-400 to-cyan-600', keywords: 'library books courses' },
  { key: 'certificates', category: 'Education', icon: Award, tileClass: 'bg-gradient-to-br from-yellow-500 to-amber-700', keywords: 'certificate diploma' },
  { key: 'scholarships', category: 'Education', icon: Sparkles, tileClass: 'bg-gradient-to-br from-lime-500 to-emerald-600', keywords: 'scholarship grant' },
  { key: 'student-behaviour', category: 'Education', icon: HeartPulse, tileClass: 'bg-gradient-to-br from-pink-500 to-rose-600', keywords: 'behaviour discipline' },
  { key: 'school-registration', category: 'Education', icon: Building2, tileClass: 'bg-gradient-to-br from-teal-600 to-cyan-800', keywords: 'school register' },
  { key: 'institutions', category: 'Education', icon: Landmark, tileClass: 'bg-gradient-to-br from-indigo-600 to-slate-800', keywords: 'university college' },
  { key: 'registration', category: 'Education', icon: IdCard, tileClass: 'bg-gradient-to-br from-emerald-500 to-teal-600', keywords: 'enroll register' },
  { key: 'biometric', category: 'Education', icon: Fingerprint, tileClass: 'bg-gradient-to-br from-violet-500 to-indigo-700', keywords: 'biometric identity' },
  { key: 'attendance-security', category: 'Education', icon: ShieldCheck, tileClass: 'bg-gradient-to-br from-blue-600 to-sky-800', keywords: 'attendance ble' },

  // Safety & Gov
  { key: 'student-protection', category: 'Safety & Gov', icon: ShieldCheck, tileClass: 'bg-gradient-to-br from-emerald-600 to-teal-800', keywords: 'child protection' },
  { key: 'public-safety-vault', category: 'Safety & Gov', icon: ShieldAlert, tileClass: 'bg-gradient-to-br from-red-500 to-rose-700', keywords: 'emergency vault sos' },
  { key: 'device-protect-x', category: 'Safety & Gov', icon: Lock, tileClass: 'bg-gradient-to-br from-slate-700 to-slate-900', keywords: 'device lost lock' },
  { key: 'radar-security', category: 'Safety & Gov', icon: Radar, tileClass: 'bg-gradient-to-br from-red-600 to-orange-700', keywords: 'security radar' },
  { key: 'national-id', category: 'Safety & Gov', icon: IdCard, tileClass: 'bg-gradient-to-br from-green-600 to-emerald-800', keywords: 'fayda national id' },
  { key: 'fayida-koo', category: 'Safety & Gov', icon: Compass, tileClass: 'bg-gradient-to-br from-teal-500 to-blue-700', keywords: 'fayida koo' },
  { key: 'global-passport', category: 'Safety & Gov', icon: Globe, tileClass: 'bg-gradient-to-br from-indigo-500 to-blue-800', keywords: 'passport global' },
  { key: 'national-integrations', category: 'Safety & Gov', icon: Layers, tileClass: 'bg-gradient-to-br from-slate-500 to-slate-700', keywords: 'api integrations' },
  { key: 'master-governance', category: 'Safety & Gov', icon: Shield, tileClass: 'bg-gradient-to-br from-emerald-700 to-slate-900', keywords: 'governance policy' },

  // Mobility & Economy
  { key: 'smart-transport-hub', category: 'Mobility & Economy', icon: Bus, tileClass: 'bg-gradient-to-br from-sky-500 to-cyan-700', keywords: 'transport hub' },
  { key: 'agriculture', category: 'Mobility & Economy', icon: Sprout, tileClass: 'bg-gradient-to-br from-green-500 to-emerald-700', keywords: 'farm agriculture food' },
  { key: 'life-transformation-engine', category: 'Mobility & Economy', icon: Compass, tileClass: 'bg-gradient-to-br from-teal-500 to-cyan-700', keywords: 'life skills income' },
  { key: 'employment', category: 'Mobility & Economy', icon: Briefcase, tileClass: 'bg-gradient-to-br from-indigo-500 to-blue-700', keywords: 'employment skills' },
  { key: 'tourism-culture-hub', category: 'Mobility & Economy', icon: Landmark, tileClass: 'bg-gradient-to-br from-amber-600 to-yellow-700', keywords: 'tourism culture' },
  { key: 'xbusiness', category: 'Mobility & Economy', icon: Briefcase, tileClass: 'bg-gradient-to-br from-slate-600 to-indigo-800', keywords: 'business enterprise' },

  // Work & Comms
  { key: 'smart-call-x', category: 'Work & Comms', icon: PhoneCall, tileClass: 'bg-gradient-to-br from-green-500 to-emerald-700', keywords: 'call video chat conference' },
  { key: 'parent-comm', category: 'Work & Comms', icon: MessageSquare, tileClass: 'bg-gradient-to-br from-sky-500 to-blue-700', keywords: 'parent message school' },
  { key: 'work-reports-hub', category: 'Work & Comms', icon: ClipboardCheck, tileClass: 'bg-gradient-to-br from-indigo-500 to-sky-700', keywords: 'reports work gabaasa' },
  { key: 'global-network', category: 'Work & Comms', icon: Globe, tileClass: 'bg-gradient-to-br from-cyan-500 to-blue-700', keywords: 'network global' },
  { key: 'support-center', category: 'Work & Comms', icon: LifeBuoy, tileClass: 'bg-gradient-to-br from-emerald-500 to-teal-700', keywords: 'help support' },
  { key: 'master-ecosystem', category: 'Work & Comms', icon: Compass, tileClass: 'bg-gradient-to-br from-blue-600 to-emerald-600', keywords: 'ecosystem master' },
  { key: 'ethio-smart-suite', category: 'Work & Comms', icon: Sparkles, tileClass: 'bg-gradient-to-br from-violet-500 to-blue-700', keywords: 'smart suite 25' },

  // Admin & Tools
  { key: 'menu-control', category: 'Admin & Tools', icon: ShieldCheck, tileClass: 'bg-gradient-to-br from-emerald-600 to-teal-900', keywords: 'menu control permissions admin access rbac super admin' },
  { key: 'analytics', category: 'Admin & Tools', icon: BarChart3, tileClass: 'bg-gradient-to-br from-indigo-500 to-blue-700', keywords: 'analytics stats charts' },
  { key: 'command-center', category: 'Admin & Tools', icon: Activity, tileClass: 'bg-gradient-to-br from-slate-700 to-slate-900', keywords: 'command center' },
  { key: 'admin-reports', category: 'Admin & Tools', icon: BarChart3, tileClass: 'bg-gradient-to-br from-blue-600 to-slate-800', keywords: 'admin reports' },
  { key: 'admin-settings', category: 'Admin & Tools', icon: Settings, tileClass: 'bg-gradient-to-br from-zinc-500 to-slate-700', keywords: 'admin settings' },
  { key: 'data-management', category: 'Admin & Tools', icon: Database, tileClass: 'bg-gradient-to-br from-cyan-600 to-slate-800', keywords: 'database data' },
  { key: 'backup-recovery', category: 'Admin & Tools', icon: Cloud, tileClass: 'bg-gradient-to-br from-sky-600 to-blue-800', keywords: 'backup recovery cloud' },
  { key: 'online-data-storage', category: 'Admin & Tools', icon: Cloud, tileClass: 'bg-gradient-to-br from-blue-500 to-cyan-700', keywords: 'cloud storage' },
  { key: 'server-status', category: 'Admin & Tools', icon: Server, tileClass: 'bg-gradient-to-br from-emerald-600 to-slate-800', keywords: 'server health' },
  { key: 'system-testing', category: 'Admin & Tools', icon: FlaskConical, tileClass: 'bg-gradient-to-br from-amber-600 to-orange-800', keywords: 'testing qa' },
  { key: 'app-analyzer', category: 'Admin & Tools', icon: Search, tileClass: 'bg-gradient-to-br from-teal-500 to-emerald-700', keywords: 'analyzer audit' },
  { key: 'offline-dev-studio', category: 'Admin & Tools', icon: Code2, tileClass: 'bg-gradient-to-br from-slate-700 to-indigo-900', keywords: 'code dev studio' },
  { key: 'zip-center', category: 'Admin & Tools', icon: FileArchive, tileClass: 'bg-gradient-to-br from-amber-500 to-yellow-700', keywords: 'zip download' },
  { key: 'install-hub', category: 'Admin & Tools', icon: Download, tileClass: 'bg-gradient-to-br from-emerald-500 to-teal-700', keywords: 'install pwa apk download android ios windows mac linux' },
  { key: 'app-update', category: 'Admin & Tools', icon: RefreshCw, tileClass: 'bg-gradient-to-br from-sky-500 to-indigo-700', keywords: 'update version' },
  { key: 'about-legal', category: 'Admin & Tools', icon: Info, tileClass: 'bg-gradient-to-br from-slate-500 to-slate-700', keywords: 'about legal privacy' },
];

const CATEGORIES: Array<DrawerAppItem['category']> = [
  'ESN-X Top 20',
  'Education',
  'Safety & Gov',
  'Mobility & Economy',
  'Work & Comms',
  'Admin & Tools',
];

export const SmartAppDrawer: React.FC<Props> = ({
  lang,
  t,
  onNavigate,
  onSwitchToAnalytics,
  unreadNoticesCount = 0,
  darkMode = false,
  onToggleDarkMode,
  isModuleVisible,
}) => {
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'swipe' | 'az'>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      return saved === 'swipe' ? 'swipe' : 'az';
    } catch {
      return 'swipe';
    }
  });
  const [favorites, setFavorites] = useState<ModuleKey[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ModuleKey[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_FAVORITES;
  });
  const [recentKeys, setRecentKeys] = useState<ModuleKey[]>(() => readRecentApps());
  const [conn, setConn] = useState<ConnectionSnapshot>(() => getConnectionSnapshot());
  const [lowData, setLowData] = useState<boolean>(() => isLowBandwidthModeEnabled());
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => countPendingSyncItems());
  const [editPins, setEditPins] = useState(false);
  const [wallpaper, setWallpaper] = useState<string>(() => {
    try { return localStorage.getItem('esnx_launcher_wallpaper_v1') || 'aurora'; } catch { return 'aurora'; }
  });
  const [wallpaperPanel, setWallpaperPanel] = useState(false);
  const wallpaperPresets = [
    { id: 'aurora', label: 'Emerald Aurora', css: 'radial-gradient(ellipse at 15% 5%,rgba(16,185,129,.22),transparent 42%),linear-gradient(145deg,#f8fafc,#ecfdf5 55%,#e0f2fe)' },
    { id: 'gold', label: 'Royal Gold', css: 'radial-gradient(ellipse at 85% 0%,rgba(245,190,70,.22),transparent 40%),linear-gradient(145deg,#111827,#1f2937 55%,#3b2f1b)' },
    { id: 'ocean', label: 'Deep Ocean', css: 'radial-gradient(ellipse at 15% 10%,rgba(56,189,248,.24),transparent 42%),linear-gradient(145deg,#082f49,#0f172a 60%,#164e63)' },
    { id: 'rose', label: 'Rose Glow', css: 'radial-gradient(ellipse at 80% 0%,rgba(244,114,182,.22),transparent 42%),linear-gradient(145deg,#fff1f2,#fdf2f8 55%,#f5f3ff)' },
    { id: 'midnight', label: 'Midnight', css: 'linear-gradient(145deg,#020617,#111827 55%,#172554)' }
  ];
  const wallpaperStyle = wallpaper.indexOf('data:image/') === 0
    ? { backgroundImage: 'linear-gradient(rgba(2,6,23,.30),rgba(2,6,23,.42)),url("' + wallpaper + '")', backgroundSize: 'cover', backgroundPosition: 'center' }
    : { backgroundImage: (wallpaperPresets.find((p) => p.id === wallpaper) || wallpaperPresets[0]).css };
  const chooseWallpaper = (value: string) => {
    setWallpaper(value);
    try { localStorage.setItem('esnx_launcher_wallpaper_v1', value); } catch { /* local storage unavailable */ }
  };
  const uploadWallpaper = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 1500000) { window.alert('Please choose an image smaller than 1.5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      try { localStorage.setItem('esnx_launcher_wallpaper_v1', value); setWallpaper(value); }
      catch { window.alert('Image could not be saved on this device. Choose a smaller photo.'); }
    };
    reader.readAsDataURL(file);
  };

  const [activePage, setActivePage] = useState(0);
  const pagerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const refresh = () => {
      setConn(getConnectionSnapshot());
      setPendingSyncCount(countPendingSyncItems());
    };
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    const id = window.setInterval(refresh, 15_000);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
      window.clearInterval(id);
    };
  }, []);

  const toggleLowData = () => {
    const next = !lowData;
    setLowData(next);
    setLowBandwidthModeEnabled(next);
  };

  const toggleMode = (mode: 'swipe' | 'az') => {
    setViewMode(mode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const toggleFavorite = (key: ModuleKey) => {
    setFavorites((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev];
      try {
        localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleOpenApp = (key: ModuleKey) => {
    setRecentKeys(recordRecentApp(key));
    onNavigate(key);
  };

  const items: DrawerAppItem[] = useMemo(() => {
    const top20: DrawerAppItem[] = TOP_20_CATALOG.map((entry) => ({
      ...entry,
      category: 'ESN-X Top 20',
    }));
    const extras: DrawerAppItem[] = EXTRA_CATALOG.map((entry, idx) => {
      const translated = t(`nav.${entry.key}`);
      const label =
        translated && !translated.startsWith('nav.')
          ? translated
          : entry.key.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      return { ...entry, id: `ext-${idx}-${entry.key}`, label };
    });
    return [...top20, ...extras].filter((item) =>
      isModuleVisible ? isModuleVisible(item.key) : true,
    );
  }, [t, isModuleVisible]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        (item.keywords || '').toLowerCase().includes(q),
    );
  }, [items, query]);

  const recentItems = useMemo(() => {
    if (!recentKeys.length || query.trim()) return [];
    return recentKeys
      .map((k) => items.find((i) => i.key === k))
      .filter((x): x is DrawerAppItem => Boolean(x))
      .slice(0, 6);
  }, [recentKeys, items, query]);

  const pages = useMemo(() => {
    const result: Array<{ id: string; title: string; items: DrawerAppItem[] }> = [];
    for (const cat of CATEGORIES) {
      const group = filteredItems.filter((i) => i.category === cat);
      if (group.length > 0) {
        result.push({
          id: cat,
          title:
            cat === 'ESN-X Top 20'
              ? lang === 'om'
                ? 'ESN-X 20 Ijoo'
                : lang === 'am'
                  ? 'ESN-X 20 ዋና'
                  : 'ESN-X Top 20'
              : cat,
          items: group,
        });
      }
    }
    const seenFavKeys = new Set<ModuleKey>();
    const favItems = filteredItems.filter((i) => {
      if (!favorites.includes(i.key) || seenFavKeys.has(i.key)) return false;
      seenFavKeys.add(i.key);
      return true;
    });
    if (favItems.length > 0) {
      result.unshift({
        id: 'favorites',
        title: lang === 'om' ? 'Filatamoo' : lang === 'am' ? 'ተወዳጆች' : 'Pinned',
        items: favItems,
      });
    }
    return result;
  }, [filteredItems, favorites, lang]);

  const azSorted = useMemo(() => {
    return [...filteredItems].sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredItems]);

  const availableLetters = useMemo(() => {
    const set = new Set<string>();
    for (const item of azSorted) {
      const ch = item.label.trim().charAt(0).toUpperCase();
      if (/[A-Z]/.test(ch)) set.add(ch);
    }
    return Array.from(set).sort();
  }, [azSorted]);

  const groupedByLetter = useMemo(() => {
    const map = new Map<string, DrawerAppItem[]>();
    for (const item of azSorted) {
      const ch = item.label.trim().charAt(0).toUpperCase();
      const key = /[A-Z]/.test(ch) ? ch : '#';
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [azSorted]);

  const scrollToPage = (idx: number) => {
    const el = pagerRef.current;
    if (!el) return;
    const bounded = Math.max(0, Math.min(pages.length - 1, idx));
    setActivePage(bounded);
    el.scrollTo({ left: el.clientWidth * bounded, behavior: 'smooth' });
  };

  const handlePagerScroll = () => {
    const el = pagerRef.current;
    if (!el || el.clientWidth === 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activePage && idx >= 0 && idx < pages.length) {
      setActivePage(idx);
    }
  };

  const jumpToLetter = (letter: string) => {
    const target = document.getElementById(`esnx-az-${letter}`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderTile = (item: DrawerAppItem, index: number) => {
    const Icon = item.icon;
    const isFav = favorites.includes(item.key);
    const showDot = item.key === 'notifications' && unreadNoticesCount > 0;
    const delayMs = Math.min(index, 14) * 28;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => (editPins ? toggleFavorite(item.key) : handleOpenApp(item.key))}
        className="esnx-icon-pop group relative flex min-w-0 flex-col items-center justify-start rounded-2xl p-1.5 text-center transition-transform duration-150 hover:bg-slate-100/80 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 dark:hover:bg-amber-300/10 esnx-gold-tile"
        style={{ animationDelay: `${delayMs}ms` }}
        title={item.label}
      >
        <div
          className={`relative flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[18px] text-white shadow-md ring-1 ring-white/30 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-lg sm:h-[68px] sm:w-[68px] ${item.tileClass}`}
        >
          <Icon className="h-7 w-7 sm:h-8 sm:w-8" />
          {showDot && (
            <span
              className="esnx-status-pulse absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-rose-500 dark:border-slate-900"
              aria-label="Unread notices"
            />
          )}
          {editPins && (
            <span
              className={`absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-white text-white shadow-sm ${
                isFav ? 'bg-rose-500' : 'bg-slate-500'
              }`}
            >
              <Heart className={`h-3 w-3 ${isFav ? 'fill-current' : ''}`} />
            </span>
          )}
        </div>
        <span className="mt-2 min-h-[2.5em] w-full whitespace-normal break-words text-[12px] font-bold leading-[1.25] text-slate-900 drop-shadow-[0_1px_1px_rgba(255,255,255,0.65)] sm:text-[13px] dark:text-white">
          {item.label}
        </span>
      </button>
    );
  };

  return (
    <div className="esnx-launcher-enter relative min-h-[calc(100dvh-6rem)] max-h-[calc(100dvh-5rem)] w-full max-w-full space-y-4 overflow-auto overscroll-contain rounded-3xl border border-amber-300/60 p-4 shadow-2xl touch-pan-x touch-pan-y sm:p-6" style={wallpaperStyle}>
      {/* Compact v4.0 Network, Low-Data & Sync Bar */}\n      <div className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em] text-amber-200"><span className="h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_12px_#fbbf24]" /> ESN-X PROFILE & LIVE STATUS</div>
      <div className="relative flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/60 bg-gradient-to-r from-slate-950 via-slate-900 to-[#35270b] px-4 py-3 text-xs text-amber-50 shadow-xl shadow-amber-900/10 esnx-launcher-status-panel">
        <div className="flex flex-wrap items-center gap-2 text-amber-100/90">
          {conn.online ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <Wifi className="h-3.5 w-3.5" />
              {conn.effectiveType !== 'unknown' ? conn.effectiveType.toUpperCase() : 'Online'}
              <span aria-hidden="true">·</span>
              {conn.qualityLabel}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <WifiOff className="h-3.5 w-3.5" />
              Offline Ready
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span>
            {pendingSyncCount > 0
              ? `${pendingSyncCount} pending sync`
              : 'Sync queue clear'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleLowData}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              lowData
                ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <SignalLow className="h-3.5 w-3.5" />
            {lowData ? 'Low-Data ON' : 'Low-Data'}
          </button>
          {onToggleDarkMode && (
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              aria-label="Toggle dark mode"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>


      <section className="rounded-2xl border border-amber-300/50 bg-slate-950/75 p-3 text-white shadow-xl backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-xs font-extrabold tracking-wide text-amber-200">PERSONALIZE YOUR ESN-X</p><p className="text-[11px] text-white/75">Choose a background or upload your own photo.</p></div>
          <button type="button" onClick={() => setWallpaperPanel((v) => !v)} className="rounded-xl border border-amber-300/60 bg-amber-300/10 px-3 py-2 text-xs font-bold text-amber-100">{wallpaperPanel ? 'Close' : 'Change background'}</button>
        </div>
        {wallpaperPanel && <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{wallpaperPresets.map((p) => <button key={p.id} type="button" onClick={() => chooseWallpaper(p.id)} className={wallpaper === p.id ? 'min-h-16 rounded-xl border-2 border-amber-300 p-2 text-left text-[11px] font-bold text-amber-100' : 'min-h-16 rounded-xl border-2 border-white/20 p-2 text-left text-[11px] font-bold text-white'} style={{ backgroundImage: p.css }}>{p.label}{wallpaper === p.id ? ' ✓' : ''}</button>)}</div>
          <label className="flex cursor-pointer flex-wrap items-center justify-center gap-2 rounded-xl border border-dashed border-amber-200/60 bg-white/10 px-3 py-3 text-xs font-bold text-amber-100"><input type="file" accept="image/*" className="max-w-full text-[11px]" onChange={(e) => uploadWallpaper(e.target.files && e.target.files[0])} /> Upload your photo</label>
          <button type="button" onClick={() => chooseWallpaper('aurora')} className="rounded-lg px-3 py-2 text-[11px] font-semibold text-white/75 underline">Reset background</button>
        </div>}
      </section>
      {/* Top Frosted Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActivePage(0);
            }}
            placeholder={
              lang === 'om'
                ? 'Tajaajila barbaadi (Barnoota, Nageenya, Geejjiba, AI...)'
                : lang === 'am'
                  ? 'አገልግሎት ይፈልጉ (ትምህርት፣ ደህንነት፣ ትራንስፖርት፣ AI...)'
                  : 'Search ESN-X apps, menus & services...'
            }
            className="w-full rounded-full border border-slate-200 bg-white/95 py-3 pl-11 pr-10 text-sm text-slate-900 shadow-sm backdrop-blur focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => toggleMode('swipe')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'swipe'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {lang === 'om' ? 'Fuuloota' : 'Swipe'}
            </button>
            <button
              type="button"
              onClick={() => toggleMode('az')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'az'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              A–Z
            </button>
          </div>
          <button
            type="button"
            onClick={() => setEditPins((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              editPins
                ? 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${editPins ? 'fill-current text-rose-500' : ''}`} />
            {editPins ? (lang === 'om' ? 'Xumure' : 'Done') : (lang === 'om' ? 'Filadhu' : 'Pin')}
          </button>
          {onSwitchToAnalytics && (
            <button
              type="button"
              onClick={onSwitchToAnalytics}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              {lang === 'om' ? 'Xiinxala' : 'Stats'}
            </button>
          )}
        </div>
      </div>

      {/* Recently Used Row */}
      {recentItems.length > 0 && (
        <div className="space-y-2 border-b border-amber-300/25 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            {lang === 'om' ? 'Dhihoo Kan Banaman' : lang === 'am' ? 'በቅርቡ የተከፈቱ' : 'Recently Used'}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {recentItems.map((item, idx) => (
              <button
                key={`rec-${item.key}`}
                type="button"
                onClick={() => handleOpenApp(item.key)}
                className="esnx-icon-pop flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                style={{ animationDelay: `${idx * 35}ms` }}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-lg text-white ${item.tileClass}`}>
                  <item.icon className="h-3.5 w-3.5" />
                </span>
                <span className="max-w-[120px] truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          No apps match &ldquo;{query}&rdquo;.
        </div>
      ) : viewMode === 'swipe' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {pages.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => scrollToPage(idx)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activePage === idx
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {p.title}
              </button>
            ))}
          </div>

          <div
            ref={pagerRef}
            onScroll={handlePagerScroll}
            className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
          >
            {pages.map((page) => (
              <section
                key={page.id}
                className="w-full shrink-0 snap-start pr-1"
                aria-label={page.title}
              >
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{page.title}</h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {page.items.length} apps
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
                  {page.items.map((item, idx) => renderTile(item, idx))}
                </div>
              </section>
            ))}
          </div>

          {pages.length > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => scrollToPage(activePage - 1)}
                disabled={activePage === 0}
                className="rounded-full border border-slate-200 bg-white p-1.5 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5">
                {pages.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => scrollToPage(idx)}
                    aria-label={`Page ${idx + 1}: ${p.title}`}
                    className={`h-2 rounded-full transition-all ${
                      activePage === idx
                        ? 'w-6 bg-emerald-600'
                        : 'w-2 bg-slate-300 hover:bg-slate-400 dark:bg-slate-700'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => scrollToPage(activePage + 1)}
                disabled={activePage >= pages.length - 1}
                className="rounded-full border border-slate-200 bg-white p-1.5 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="relative pr-7">
          <div className="space-y-6">
            {groupedByLetter.map(([letter, letterItems]) => (
              <section key={letter} id={`esnx-az-${letter}`} className="scroll-mt-24">
                <div className="mb-2 border-b border-slate-200/80 pb-1 text-xs font-bold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {letter}
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
                  {letterItems.map((item, idx) => renderTile(item, idx))}
                </div>
              </section>
            ))}
          </div>

          <nav
            aria-label="Alphabet quick jump"
            className="fixed right-1.5 top-1/2 z-20 flex max-h-[70vh] -translate-y-1/2 flex-col items-center gap-0.5 overflow-y-auto rounded-full bg-white/85 px-0.5 py-1.5 shadow-sm backdrop-blur sm:right-3 dark:bg-slate-900/85"
          >
            {availableLetters.map((letter) => (
              <button
                key={letter}
                type="button"
                onClick={() => jumpToLetter(letter)}
                className="flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-slate-700 hover:bg-emerald-600 hover:text-white dark:text-slate-100"
              >
                {letter}
              </button>
            ))}
          </nav>
        </div>
      )}
    </div>
  );
};
