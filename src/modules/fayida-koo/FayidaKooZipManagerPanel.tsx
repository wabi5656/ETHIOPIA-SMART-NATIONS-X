import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Check,
  Copy,
  Download,
  Eye,
  FileArchive,
  FilePlus2,
  FolderOpen,
  FolderUp,
  Info,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';
import { ingestSelectedFiles, ingestZipFile } from '../../utils/zipRuntimeStore.ts';

interface FayidaKooZipManagerPanelProps {
  onNavigate?: (mod: ModuleKey) => void;
}

interface ZipJobRecord {
  id: string;
  filename: string;
  sizeBytes: number;
  fileCount: number;
  action?: 'created' | 'inspected' | 'extracted';
  createdAt: string;
}

interface ZipEntryInfo {
  rawName: string;
  safePath: string;
  sizeBytes: number;
}

interface LocalServiceOffer {
  id: string;
  name: string;
  provider: string;
  price: number;
  desc: string;
}

interface LocalJobPost {
  id: string;
  title: string;
  org: string;
  location: string;
  desc: string;
}

interface LocalProductItem {
  id: string;
  name: string;
  seller: string;
  price: number;
  desc: string;
}

interface LocalLeadItem {
  id: string;
  name: string;
  contact: string;
  need: string;
  date: string;
}

interface LocalSaleItem {
  id: string;
  desc: string;
  amount: number;
  date: string;
}

interface LocalMarketplaceState {
  services: LocalServiceOffer[];
  jobs: LocalJobPost[];
  products: LocalProductItem[];
  leads: LocalLeadItem[];
  sales: LocalSaleItem[];
  feeRate: number;
}

const ZIP_CODE_KEY = 'fayidaKooSmartNationsZipCodes';
const ZIP_JOBS_KEY = 'fayidaKooZipJobs_v1';
const MARKETPLACE_KEY = 'fayidaKooSmartNationsX_v1';
const MAX_PREVIEW_BYTES = 200 * 1024;
const MAX_EXTRACT_TOTAL_BYTES = 150 * 1024 * 1024;
const TEXT_EXT_RE = /\.(txt|md|json|ts|tsx|js|jsx|mjs|cjs|css|html|xml|svg|csv|sql|py|java|kt|kts|gradle|yml|yaml|env|example|sh|bat|gitignore|toml|ini|conf|log)$/i;

function sanitizeZipPath(rawName: string): string {
  return rawName
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

function loadZipJobs(): ZipJobRecord[] {
  try {
    const raw = localStorage.getItem(ZIP_JOBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

const EMPTY_MARKETPLACE: LocalMarketplaceState = {
  services: [],
  jobs: [],
  products: [],
  leads: [],
  sales: [],
  feeRate: 10,
};

function formatBytes(n: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function formatEtb(n: number): string {
  return `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ETB`;
}

function loadZipCodes(): string[] {
  try {
    const raw = localStorage.getItem(ZIP_CODE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadMarketplace(): LocalMarketplaceState {
  try {
    const raw = localStorage.getItem(MARKETPLACE_KEY);
    if (!raw) return { ...EMPTY_MARKETPLACE };
    const parsed = JSON.parse(raw) as Partial<LocalMarketplaceState>;
    return {
      services: Array.isArray(parsed.services) ? parsed.services : [],
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      leads: Array.isArray(parsed.leads) ? parsed.leads : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      feeRate: typeof parsed.feeRate === 'number' && Number.isFinite(parsed.feeRate) ? parsed.feeRate : 10,
    };
  } catch {
    return { ...EMPTY_MARKETPLACE };
  }
}

function faqReply(input: string): string {
  const s = input.toLowerCase();
  if (/job|work|employment|hojii/.test(s)) {
    return 'Open the Jobs tab to browse or publish an opportunity. Check the employer independently and never pay money to secure a job.';
  }
  if (/price|pay|payment|money|fee|kaffaltii/.test(s)) {
    return 'Prices and platform fees should be shown clearly before purchase. This local tool does not accept real payments. Never share a PIN or one-time password.';
  }
  if (/sell|product|shop|gurgur/.test(s)) {
    return 'Open Sell & Ledger to add a product listing with a price and seller details, or open X-BUSINESS 2.0 for server-backed listings.';
  }
  if (/service|provider|tajaajil/.test(s)) {
    return 'Open Services to browse offers or publish a service. Contact details should be verified before making a deal.';
  }
  if (/support|help|contact|gargaars/.test(s)) {
    return 'Use the Customer Request form to record your question locally. For multi-user support tickets, use the platform Support Center.';
  }
  return 'Welcome to Fayida Koo. I can guide you to Services, Jobs, Sell & Ledger, or Customer Requests. Never share passwords, bank PINs, or OTP codes.';
}

type DirectoryHandleLike = {
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<DirectoryHandleLike>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
};

type WindowWithDirectoryPicker = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
};

export const FayidaKooZipManagerPanel: React.FC<FayidaKooZipManagerPanelProps> = ({
  onNavigate,
}) => {
  // === ZIP Manager State ===
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [creatingZip, setCreatingZip] = useState(false);
  const [zipMsg, setZipMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  const [jobs, setJobs] = useState<ZipJobRecord[]>(() => loadZipJobs());

  const [openedZip, setOpenedZip] = useState<JSZip | null>(null);
  const [openedZipName, setOpenedZipName] = useState('');
  const [openedZipSize, setOpenedZipSize] = useState(0);
  const [zipEntries, setZipEntries] = useState<ZipEntryInfo[]>([]);
  const [entrySearch, setEntrySearch] = useState('');
  const [openingZip, setOpeningZip] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractMsg, setExtractMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  const [previewItem, setPreviewItem] = useState<{ name: string; content: string } | null>(null);
  const [filesDragActive, setFilesDragActive] = useState(false);
  const [activatingPkg, setActivatingPkg] = useState(false);
  const [autoExtractedInfo, setAutoExtractedInfo] = useState<{
    name: string;
    fileCount: number;
    strippedRootFolder?: string;
    hasDockerfile?: boolean;
    hasDockerCompose?: boolean;
    stack: string;
  } | null>(null);

  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputId = useRef(`fk-files-${Math.random().toString(36).slice(2, 7)}`).current;
  const folderInputId = useRef(`fk-folder-${Math.random().toString(36).slice(2, 7)}`).current;

  // === Ethiopia Smart Nations X — ZIP Code Menu ===
  const [zipCodes, setZipCodes] = useState<string[]>(() => loadZipCodes());
  const [zipCodeInput, setZipCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // === Local Marketplace Hub (under ZIP Code Menu) ===
  const [mktTab, setMktTab] = useState<
    'overview' | 'services' | 'jobs' | 'sell' | 'assistant' | 'owner' | 'safety'
  >('overview');
  const [mkt, setMkt] = useState<LocalMarketplaceState>(() => loadMarketplace());
  const [mktNotice, setMktNotice] = useState<{ text: string; warn?: boolean } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Forms
  const [serviceSearch, setServiceSearch] = useState('');
  const [sName, setSName] = useState('');
  const [sProvider, setSProvider] = useState('');
  const [sPrice, setSPrice] = useState('');
  const [sDesc, setSDesc] = useState('');

  const [jTitle, setJTitle] = useState('');
  const [jOrg, setJOrg] = useState('');
  const [jLocation, setJLocation] = useState('');
  const [jDesc, setJDesc] = useState('');

  const [pName, setPName] = useState('');
  const [pSeller, setPSeller] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pDesc, setPDesc] = useState('');

  const [saleDesc, setSaleDesc] = useState('');
  const [saleAmount, setSaleAmount] = useState('');

  const [leadName, setLeadName] = useState('');
  const [leadContact, setLeadContact] = useState('');
  const [leadNeed, setLeadNeed] = useState('');

  const [feeInput, setFeeInput] = useState(() => String(loadMarketplace().feeRate));

  const [chatInput, setChatInput] = useState('');
  const [chatMode, setChatMode] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<Array<{ from: 'bot' | 'me'; text: string }>>([
    {
      from: 'bot',
      text: 'Welcome to Fayida Koo! Ask about services, jobs, selling, payment safety, or contacting support.',
    },
  ]);

  // X BUSINESS 2.0 Jobs & Commerce AI quick planner
  const [bizGoal, setBizGoal] = useState('Sell products/services online');
  const [bizMarket, setBizMarket] = useState('Ethiopia');
  const [bizPlatform, setBizPlatform] = useState('Telegram');
  const [bizLang, setBizLang] = useState('Afaan Oromoo');
  const [bizOffer, setBizOffer] = useState('');
  const [bizPlan, setBizPlan] = useState('');
  const [bizMode, setBizMode] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(ZIP_CODE_KEY, JSON.stringify(zipCodes));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [zipCodes]);

  useEffect(() => {
    try {
      localStorage.setItem(MARKETPLACE_KEY, JSON.stringify(mkt));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [mkt]);

  useEffect(() => {
    try {
      localStorage.setItem(ZIP_JOBS_KEY, JSON.stringify(jobs.slice(0, 30)));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [jobs]);

  const totalSize = useMemo(
    () => selectedFiles.reduce((sum, f) => sum + f.size, 0),
    [selectedFiles],
  );
  const barPct = Math.min(100, (totalSize / (100 * 1024 * 1024)) * 100);

  const fileKey = (f: File) =>
    `${(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name}|${f.size}|${f.lastModified}`;

  const addFiles = (incoming: FileList | null) => {
    if (!incoming || !incoming.length) {
      setZipMsg({
        text: 'No files were returned by your device picker. Tap "Choose Files" to pick one or more files (Android browsers may not support folder picking).',
        warn: true,
      });
      return;
    }
    const addedCount = incoming.length;
    setSelectedFiles((prev) => {
      const seen = new Set(prev.map(fileKey));
      const next = [...prev];
      for (const f of Array.from(incoming)) {
        const k = fileKey(f);
        if (!seen.has(k)) {
          seen.add(k);
          next.push(f);
        }
      }
      return next;
    });
    setZipMsg({
      text: `Added ${addedCount} file(s). Tap "Create & Download ZIP" to save as ZIP or "Update & Run Live" to activate immediately.`,
    });
  };

  const handleActivateSelectedFiles = async () => {
    if (!selectedFiles.length) return;
    setActivatingPkg(true);
    setZipMsg(null);
    try {
      const pkg = await ingestSelectedFiles(selectedFiles, { activate: true });
      setZipMsg({
        text: `Activated "${pkg.name}" (${pkg.fileCount} files)! Opening Update to run it live…`,
      });
      if (onNavigate) {
        onNavigate('app-update');
      }
    } catch (err) {
      setZipMsg({
        text: `Could not activate selection: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setActivatingPkg(false);
    }
  };

  const handleActivateOpenedZip = async () => {
    if (!openedZip) return;
    setActivatingPkg(true);
    setExtractMsg(null);
    try {
      const blob = await openedZip.generateAsync({ type: 'blob' });
      const file = new File([blob], openedZipName || 'uploaded.zip', { type: 'application/zip' });
      const pkg = await ingestZipFile(file, { activate: true });
      setExtractMsg({
        text: `Activated "${pkg.name}" (${pkg.fileCount} files)! Opening Update to run it live…`,
      });
      if (onNavigate) {
        onNavigate('app-update');
      }
    } catch (err) {
      setExtractMsg({
        text: `Could not activate ZIP: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setActivatingPkg(false);
    }
  };

  const handleCreateZip = async () => {
    if (!selectedFiles.length) return;
    setCreatingZip(true);
    setZipMsg(null);
    try {
      const zip = new JSZip();
      for (const f of selectedFiles) {
        const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        zip.file(relPath, f);
      }
      const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `Fayida-Koo-${stamp}.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);

      setJobs((prev) => [
        {
          id: `${Date.now()}`,
          filename,
          sizeBytes: blob.size,
          fileCount: selectedFiles.length,
          createdAt: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      setZipMsg({
        text: `Success! ${filename} created locally and sent to Downloads (${formatBytes(blob.size)}).`,
      });
    } catch (err) {
      setZipMsg({
        text: `Could not create ZIP: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setCreatingZip(false);
    }
  };

  const filteredZipEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    if (!q) return zipEntries;
    return zipEntries.filter((item) => item.safePath.toLowerCase().includes(q));
  }, [zipEntries, entrySearch]);

  const openedZipTotalUncompressed = useMemo(
    () => zipEntries.reduce((sum, item) => sum + item.sizeBytes, 0),
    [zipEntries],
  );

  const handleOpenZip = async (file: File | undefined) => {
    if (!file) return;
    setOpeningZip(true);
    setExtractMsg(null);
    setPreviewItem(null);
    setEntrySearch('');
    try {
      // Read into ArrayBuffer first for reliable support on Android Chrome / WebView
      const buffer = await file.arrayBuffer();
      const loaded = await JSZip.loadAsync(buffer);
      const entries: ZipEntryInfo[] = Object.values(loaded.files)
        .filter((x) => !x.dir)
        .map((x) => {
          const internalData = (x as unknown as { _data?: { uncompressedSize?: number } })._data;
          const sizeBytes = typeof internalData?.uncompressedSize === 'number' ? internalData.uncompressedSize : 0;
          return {
            rawName: x.name,
            safePath: sanitizeZipPath(x.name),
            sizeBytes,
          };
        })
        .filter((x) => Boolean(x.safePath));

      setOpenedZip(loaded);
      setOpenedZipName(file.name);
      setOpenedZipSize(file.size);
      setZipEntries(entries);
      setJobs((prev) => [
        {
          id: `${Date.now()}`,
          filename: file.name,
          sizeBytes: file.size,
          fileCount: entries.length,
          action: 'extracted',
          createdAt: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 29),
      ]);

      // Automatically extract, flatten wrapper folder (e.g. UEMS_GLOBAL_EDITION V9/), and activate for Update/DevOps
      try {
        const pkg = await ingestZipFile(file, { activate: true });
        setAutoExtractedInfo({
          name: pkg.name,
          fileCount: pkg.fileCount,
          strippedRootFolder: pkg.strippedRootFolder,
          hasDockerfile: pkg.hasDockerfile,
          hasDockerCompose: pkg.hasDockerCompose,
          stack: pkg.detectedStack,
        });
        setExtractMsg({
          text: pkg.strippedRootFolder
            ? `Auto-extracted & activated "${pkg.name}" (${pkg.fileCount} files). Wrapper folder "${pkg.strippedRootFolder}/" flattened to root automatically!`
            : `Auto-extracted & activated "${pkg.name}" (${pkg.fileCount} files) — ready in Update and Node.js & Docker.`,
        });
      } catch (ingestErr) {
        setAutoExtractedInfo(null);
        setExtractMsg({
          text: `${file.name} opened (${entries.length} files). Auto-activation skipped: ${ingestErr instanceof Error ? ingestErr.message : 'Exceeds 50 MB live limit'}. You can still inspect & extract files below.`,
          warn: true,
        });
      }
    } catch (err) {
      setOpenedZip(null);
      setOpenedZipName('');
      setOpenedZipSize(0);
      setZipEntries([]);
      setAutoExtractedInfo(null);
      setExtractMsg({
        text: `Could not open this ZIP file. Make sure it is a valid, unencrypted .zip archive (${err instanceof Error ? err.message : 'Unsupported format'}).`,
        warn: true,
      });
    } finally {
      setOpeningZip(false);
    }
  };

  const handleCloseZip = () => {
    setOpenedZip(null);
    setOpenedZipName('');
    setOpenedZipSize(0);
    setZipEntries([]);
    setEntrySearch('');
    setPreviewItem(null);
    setExtractMsg(null);
    setAutoExtractedInfo(null);
  };

  const handleDownloadSingleEntry = async (item: ZipEntryInfo) => {
    if (!openedZip) return;
    try {
      const entry = openedZip.file(item.rawName);
      if (!entry) return;
      const blob = await entry.async('blob');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.safePath.split('/').pop() || 'file';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setExtractMsg({ text: `Downloaded ${item.safePath}.` });
    } catch (err) {
      setExtractMsg({
        text: `Failed to download ${item.safePath}: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    }
  };

  const handlePreviewSingleEntry = async (item: ZipEntryInfo) => {
    if (!openedZip) return;
    try {
      const entry = openedZip.file(item.rawName);
      if (!entry) return;
      const blob = await entry.async('blob');
      if (blob.size > MAX_PREVIEW_BYTES) {
        setExtractMsg({
          text: `${item.safePath} is ${formatBytes(blob.size)}. Use the Download button to inspect large files.`,
          warn: true,
        });
        return;
      }
      const text = await blob.text();
      setPreviewItem({ name: item.safePath, content: text });
    } catch {
      setExtractMsg({ text: `Cannot preview binary file ${item.safePath}. Download it instead.`, warn: true });
    }
  };

  const handleExtractAll = async () => {
    if (!openedZip || !zipEntries.length) return;
    setExtracting(true);
    try {
      const files: Array<{ safePath: string; blob: Blob }> = [];
      let totalExtracted = 0;
      for (let i = 0; i < zipEntries.length; i += 1) {
        const item = zipEntries[i];
        const entry = openedZip.file(item.rawName);
        if (!entry) continue;
        const blob = await entry.async('blob');
        totalExtracted += blob.size;
        if (totalExtracted > MAX_EXTRACT_TOTAL_BYTES) {
          throw new Error('Archive expands beyond the 150 MB browser safety limit. Download individual files instead.');
        }
        files.push({ safePath: item.safePath, blob });
      }
      const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker;
      if (typeof picker === 'function') {
        const dir = await picker({ mode: 'readwrite' });
        for (const item of files) {
          const parts = item.safePath.split('/').filter((p) => p && p !== '..' && p !== '.');
          if (!parts.length) continue;
          let current = dir;
          for (const part of parts.slice(0, -1)) {
            current = await current.getDirectoryHandle(part, { create: true });
          }
          const handle = await current.getFileHandle(parts[parts.length - 1], { create: true });
          const writable = await handle.createWritable();
          await writable.write(item.blob);
          await writable.close();
        }
        setExtractMsg({
          text: `Extracted ${files.length} file(s) from ${openedZipName} into your selected folder.`,
        });
      } else {
        for (let i = 0; i < files.length; i += 1) {
          const item = files[i];
          setExtractMsg({ text: `Downloading ${i + 1} / ${files.length}: ${item.safePath}...` });
          const url = URL.createObjectURL(item.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = item.safePath.split('/').pop() || 'extracted-file';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
          await new Promise((r) => setTimeout(r, 200));
        }
        setExtractMsg({
          text: `Started downloading ${files.length} extracted file(s) from ${openedZipName}. If your phone pauses multiple downloads, tap Download beside any individual file above.`,
        });
      }
      setJobs((prev) => [
        {
          id: `${Date.now()}`,
          filename: openedZipName,
          sizeBytes: totalExtracted,
          fileCount: files.length,
          action: 'extracted',
          createdAt: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 29),
      ]);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setExtractMsg({ text: 'Extraction cancelled.', warn: true });
      } else {
        setExtractMsg({
          text: `Extraction failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
          warn: true,
        });
      }
    } finally {
      setExtracting(false);
    }
  };

  const handleAddZipCode = () => {
    const code = zipCodeInput.trim();
    if (!code) return;
    if (!zipCodes.includes(code)) {
      setZipCodes((prev) => [...prev, code]);
    }
    setZipCodeInput('');
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
    } catch {
      setCopiedCode(code);
    }
    setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1600);
  };

  const grossSales = useMemo(
    () => mkt.sales.reduce((sum, s) => sum + Number(s.amount || 0), 0),
    [mkt.sales],
  );
  const feeEstimate = (grossSales * Number(mkt.feeRate || 0)) / 100;

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return mkt.services;
    return mkt.services.filter((s) =>
      `${s.name} ${s.provider} ${s.desc}`.toLowerCase().includes(q),
    );
  }, [mkt.services, serviceSearch]);

  const showMktNotice = (text: string, warn = false) => {
    setMktNotice({ text, warn });
  };

  const handleAddService = () => {
    if (!sName.trim() || !sProvider.trim()) {
      showMktNotice('Enter service name and provider.', true);
      return;
    }
    setMkt((prev) => ({
      ...prev,
      services: [
        ...prev.services,
        {
          id: `srv-${Date.now()}`,
          name: sName.trim(),
          provider: sProvider.trim(),
          price: Math.max(0, Number(sPrice) || 0),
          desc: sDesc.trim(),
        },
      ],
    }));
    setSName('');
    setSProvider('');
    setSPrice('');
    setSDesc('');
    showMktNotice('Service published locally on this device.');
  };

  const handleAddJob = () => {
    if (!jTitle.trim() || !jOrg.trim()) {
      showMktNotice('Enter job title and organization.', true);
      return;
    }
    setMkt((prev) => ({
      ...prev,
      jobs: [
        ...prev.jobs,
        {
          id: `job-${Date.now()}`,
          title: jTitle.trim(),
          org: jOrg.trim(),
          location: jLocation.trim() || 'Remote / City',
          desc: jDesc.trim(),
        },
      ],
    }));
    setJTitle('');
    setJOrg('');
    setJLocation('');
    setJDesc('');
    showMktNotice('Job opportunity saved locally.');
  };

  const handleAddProduct = () => {
    const parsedPrice = Number(pPrice);
    if (!pName.trim() || !pSeller.trim() || !pPrice.trim() || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      showMktNotice('Enter product name, seller, and a valid price.', true);
      return;
    }
    setMkt((prev) => ({
      ...prev,
      products: [
        ...prev.products,
        {
          id: `prd-${Date.now()}`,
          name: pName.trim(),
          seller: pSeller.trim(),
          price: parsedPrice,
          desc: pDesc.trim(),
        },
      ],
    }));
    setPName('');
    setPSeller('');
    setPPrice('');
    setPDesc('');
    showMktNotice('Product listing added locally.');
  };

  const handleAddSale = () => {
    const amt = Number(saleAmount);
    if (!saleDesc.trim() || !Number.isFinite(amt) || amt <= 0) {
      showMktNotice('Enter sale description and a positive ETB amount.', true);
      return;
    }
    setMkt((prev) => ({
      ...prev,
      sales: [
        ...prev.sales,
        {
          id: `sal-${Date.now()}`,
          desc: saleDesc.trim(),
          amount: amt,
          date: new Date().toLocaleDateString(),
        },
      ],
    }));
    setSaleDesc('');
    setSaleAmount('');
    showMktNotice('Demo sale recorded for bookkeeping only (no real payment processed).');
  };

  const handleAddLead = () => {
    if (!leadName.trim() || !leadNeed.trim()) {
      showMktNotice('Enter customer name and request details.', true);
      return;
    }
    setMkt((prev) => ({
      ...prev,
      leads: [
        ...prev.leads,
        {
          id: `led-${Date.now()}`,
          name: leadName.trim(),
          contact: leadContact.trim(),
          need: leadNeed.trim(),
          date: new Date().toISOString().slice(0, 10),
        },
      ],
    }));
    setLeadName('');
    setLeadContact('');
    setLeadNeed('');
    showMktNotice('Request saved on this device. It has not been sent to a live business inbox.');
  };

  const handleSaveFee = () => {
    const v = Number(feeInput);
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      showMktNotice('Enter a platform fee rate between 0 and 100.', true);
      return;
    }
    setMkt((prev) => ({ ...prev, feeRate: v }));
    showMktNotice(`Illustrative fee rate updated to ${v}%.`);
  };

  const handleSendChat = async () => {
    const text = chatInput.trim();
    if (!text) return;
    setChatMessages((prev) => [...prev, { from: 'me', text }]);
    setChatInput('');
    try {
      const res = await fetch('/api/ai/customer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const d = await res.json();
      if (res.ok && d.reply) {
        setChatMode(d.mode || 'faq-fallback');
        setChatMessages((prev) => [...prev, { from: 'bot', text: d.reply }]);
        return;
      }
    } catch {
      // Fallback to local FAQ helper when offline
    }
    setChatMode('offline-faq');
    setChatMessages((prev) => [...prev, { from: 'bot', text: faqReply(text) }]);
  };

  const handleGenerateBizPlan = async () => {
    if (bizOffer.trim().length < 3) {
      showMktNotice('Describe your skills, product, or service first.', true);
      return;
    }
    try {
      const res = await fetch('/api/ai/business', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: bizGoal,
          market: bizMarket,
          platform: bizPlatform,
          language: bizLang,
          offer: bizOffer.trim(),
        }),
      });
      const d = await res.json();
      if (res.ok && d.plan) {
        setBizPlan(d.plan);
        setBizMode(d.mode || 'starter-template');
        showMktNotice('X BUSINESS 2.0 draft plan generated (no social account accessed).');
      } else {
        showMktNotice(d.error || 'Could not generate business plan.', true);
      }
    } catch {
      showMktNotice('Network error contacting /api/ai/business.', true);
    }
  };

  const handleExportData = () => {
    const blob = new Blob([JSON.stringify(mkt, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fayida-koo-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showMktNotice('Exported local marketplace JSON backup.');
  };

  return (
    <div className="space-y-6">
      {/* Storage Overview */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Archive className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>FAYIDA KOO — ZIP Manager &amp; File Toolkit</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Selected files: {formatBytes(totalSize)} · Local offline working area (zero server uploads).
            </p>
          </div>
          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
            OFFLINE JSZip READY
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-950">
            <b className="block font-mono text-xl text-slate-900 tabular-nums dark:text-slate-100">
              {selectedFiles.length}
            </b>
            <span className="text-xs text-slate-500">Selected files</span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-950">
            <b className="block font-mono text-xl text-slate-900 tabular-nums dark:text-slate-100">
              {jobs.length}
            </b>
            <span className="text-xs text-slate-500">ZIP created</span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-950">
            <b className="block font-mono text-xl text-slate-900 tabular-nums dark:text-slate-100">
              {formatBytes(totalSize)}
            </b>
            <span className="text-xs text-slate-500">Selected size</span>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full bg-emerald-700 transition-all"
            style={{ width: `${barPct}%` }}
          />
        </div>
      </section>

      {/* Files & Folders */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
          <FolderOpen className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <span>Files &amp; Folders</span>
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Choose several files or a folder. Selected items are compressed into your local ZIP archive.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            id={filesInputId}
            ref={filesInputRef}
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            id={folderInputId}
            ref={folderInputRef}
            type="file"
            multiple
            className="sr-only"
            {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <label
            htmlFor={filesInputId}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Choose Files</span>
          </label>
          <label
            htmlFor={folderInputId}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <FolderUp className="h-3.5 w-3.5" />
            <span>Choose Folder</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setSelectedFiles([]);
              setZipMsg(null);
            }}
            disabled={!selectedFiles.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-45 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Selection</span>
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setFilesDragActive(true);
          }}
          onDragLeave={() => setFilesDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setFilesDragActive(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`mt-3 divide-y divide-slate-200 rounded-lg border transition-colors dark:divide-slate-800 ${
            filesDragActive
              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {!selectedFiles.length ? (
            <label
              htmlFor={filesInputId}
              className="flex cursor-pointer flex-col items-center justify-center gap-1.5 px-4 py-6 text-center text-xs transition hover:bg-emerald-50/40 dark:hover:bg-slate-950/60"
            >
              <FilePlus2 className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Tap here to select files or a .zip package
              </span>
              <span className="text-[11px] text-slate-500">
                Asitti tuqii fayiloota (HTML, CSS, JS, JSON, suuraa ykn .zip) filadhu — achumaan ZIP uumuu ykn Update godhee hojjechiisuu dandeessa.
              </span>
            </label>
          ) : (
            selectedFiles.map((f, idx) => {
              const displayName =
                (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
              return (
                <div
                  key={fileKey(f)}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <label className="flex min-w-0 items-center gap-2 text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked
                      onChange={() =>
                        setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                    />
                    <span className="truncate font-medium">{displayName}</span>
                  </label>
                  <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                    {formatBytes(f.size)}
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!selectedFiles.length || creatingZip || activatingPkg}
            onClick={() => void handleCreateZip()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45"
          >
            {creatingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
            <span>{creatingZip ? 'Creating ZIP…' : 'Create & Download ZIP'}</span>
          </button>
          <button
            type="button"
            disabled={!selectedFiles.length || activatingPkg || creatingZip}
            onClick={() => void handleActivateSelectedFiles()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-45 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {activatingPkg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>{activatingPkg ? 'Activating…' : 'Update & Run Live'}</span>
          </button>
        </div>

        {zipMsg && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              zipMsg.warn
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
            }`}
          >
            {zipMsg.text}
          </div>
        )}
      </section>

      {/* === ETHIOPIA SMART NATIONS X — ZIP CODE MENU === */}
      <section
        id="smartNationZip"
        className="rounded-xl border border-emerald-200 bg-white p-5 dark:border-emerald-900/60 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Ethiopia Smart Nations X — ZIP Code Menu</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              ZIP Code menu — galmee koodii kee asitti galchi, dabali, achiis copy godhi.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('xbusiness')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Store className="h-3.5 w-3.5" />
              <span>Open Live X-BUSINESS 2.0</span>
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={zipCodeInput}
            onChange={(e) => setZipCodeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddZipCode();
            }}
            placeholder="ZIP code asitti galchi..."
            autoComplete="off"
            className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleAddZipCode}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Code</span>
          </button>
        </div>

        <div className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {!zipCodes.length ? (
            <div className="p-4 text-center text-xs text-slate-500">ZIP code hin galfamne.</div>
          ) : (
            zipCodes.map((code, index) => (
              <div
                key={`${code}-${index}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <strong className="break-all font-mono text-sm text-slate-900 dark:text-slate-100">
                  {code}
                </strong>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(code)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {copiedCode === code ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setZipCodes((prev) => prev.filter((_, idx) => idx !== index))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          Koodiin galchite browser kana keessatti qofa ni kuufama.
        </p>

        {/* Integrated FAYIDA KOO | Ethiopia Smart Nations X Marketplace (under ZIP Code menu) */}
        <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="rounded-xl bg-gradient-to-r from-[#102a43] to-[#087f73] p-4 text-white">
            <p className="font-mono text-[10px] tracking-widest text-emerald-200 uppercase">
              FAYIDA KOO · Ethiopia Smart Nations X
            </p>
            <h4 className="mt-1 text-lg font-bold">Opportunity. Services. Business.</h4>
            <p className="mt-0.5 text-xs text-emerald-50">
              Local workspace hub added under the ZIP Code menu — discover work, list services, log demo sales, and manage requests.
            </p>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'services', label: 'Services' },
                { id: 'jobs', label: 'Jobs' },
                { id: 'sell', label: 'Sell & Ledger' },
                { id: 'assistant', label: 'AI Customer Desk' },
                { id: 'owner', label: 'Owner Dashboard' },
                { id: 'safety', label: 'Safety' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMktTab(item.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mktTab === item.id
                    ? 'border-[#102a43] bg-[#102a43] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {mktNotice && (
            <div
              className={`mt-3 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                mktNotice.warn
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
              }`}
            >
              <span>{mktNotice.text}</span>
              <button type="button" className="underline" onClick={() => setMktNotice(null)}>
                Dismiss
              </button>
            </div>
          )}

          {mktTab === 'overview' && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-xl tabular-nums">{mkt.services.length}</b>
                  <span className="text-xs text-slate-500">Service offers</span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-xl tabular-nums">{mkt.jobs.length}</b>
                  <span className="text-xs text-slate-500">Job opportunities</span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-xl tabular-nums">{mkt.leads.length}</b>
                  <span className="text-xs text-slate-500">Customer requests</span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-xl tabular-nums">{mkt.sales.length}</b>
                  <span className="text-xs text-slate-500">Recorded sales</span>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Local browser mode: entries below are stored only in this browser and do not collect real payments. No guaranteed earnings. Use <b>X-BUSINESS 2.0</b> for multi-user server records.
                </span>
              </div>
            </div>
          )}

          {mktTab === 'services' && (
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <input
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                  placeholder="Search service or provider..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="space-y-2">
                  {!filteredServices.length ? (
                    <p className="py-4 text-center text-xs text-slate-500">No services listed yet.</p>
                  ) : (
                    filteredServices.map((s) => (
                      <div key={s.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                        <div className="flex justify-between gap-2">
                          <strong className="text-slate-900 dark:text-slate-100">{s.name}</strong>
                          <span className="font-mono text-emerald-700 dark:text-emerald-400">
                            {s.price > 0 ? formatEtb(s.price) : 'Ask for price'}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-500">
                          {s.provider} {s.desc ? `· ${s.desc}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <h5 className="text-xs font-bold">Publish a service</h5>
                <input value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Service name" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input value={sProvider} onChange={(e) => setSProvider(e.target.value)} placeholder="Provider / business name" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input type="number" min="0" value={sPrice} onChange={(e) => setSPrice(e.target.value)} placeholder="Price (ETB, optional)" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <textarea rows={2} value={sDesc} onChange={(e) => setSDesc(e.target.value)} placeholder="Details & contact" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <button type="button" onClick={handleAddService} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                  Publish service
                </button>
              </div>
            </div>
          )}

          {mktTab === 'jobs' && (
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                {!mkt.jobs.length ? (
                  <p className="py-4 text-center text-xs text-slate-500">No job posts yet.</p>
                ) : (
                  mkt.jobs.map((j) => (
                    <div key={j.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <strong className="text-slate-900 dark:text-slate-100">{j.title}</strong>
                      <p className="mt-0.5 text-slate-500">
                        {j.org} · {j.location}
                      </p>
                      {j.desc && <p className="mt-1 text-slate-600 dark:text-slate-300">{j.desc}</p>}
                    </div>
                  ))
                )}
              </div>
              <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <h5 className="text-xs font-bold">Post a job / task</h5>
                <input value={jTitle} onChange={(e) => setJTitle(e.target.value)} placeholder="Job title" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input value={jOrg} onChange={(e) => setJOrg(e.target.value)} placeholder="Organization / employer" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input value={jLocation} onChange={(e) => setJLocation(e.target.value)} placeholder="City / remote" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <textarea rows={2} value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Responsibilities & how to apply" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <button type="button" onClick={handleAddJob} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                  Post opportunity
                </button>
                <p className="text-[11px] text-slate-500">Only post genuine opportunities. Never ask applicants to pay for a job.</p>
              </div>
            </div>
          )}

          {mktTab === 'sell' && (
            <div className="mt-3 space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  {!mkt.products.length ? (
                    <p className="py-4 text-center text-xs text-slate-500">No products listed yet.</p>
                  ) : (
                    mkt.products.map((p) => (
                      <div key={p.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                        <div className="flex justify-between gap-2">
                          <strong className="text-slate-900 dark:text-slate-100">{p.name}</strong>
                          <span className="font-mono text-emerald-700 dark:text-emerald-400">{formatEtb(p.price)}</span>
                        </div>
                        <p className="mt-1 text-slate-500">
                          {p.seller} {p.desc ? `· ${p.desc}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <h5 className="text-xs font-bold">Add a product</h5>
                  <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Product name" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input value={pSeller} onChange={(e) => setPSeller(e.target.value)} placeholder="Seller or shop name" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input type="number" min="0" value={pPrice} onChange={(e) => setPPrice(e.target.value)} placeholder="Price (ETB)" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <textarea rows={2} value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Details & contact" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <button type="button" onClick={handleAddProduct} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                    Add listing
                  </button>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <h5 className="text-xs font-bold">Record a sale (demo bookkeeping ledger)</h5>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input value={saleDesc} onChange={(e) => setSaleDesc(e.target.value)} placeholder="What was sold?" className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input type="number" min="0" value={saleAmount} onChange={(e) => setSaleAmount(e.target.value)} placeholder="Amount (ETB)" className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <button type="button" onClick={handleAddSale} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                    Record sale
                  </button>
                </div>
              </div>
            </div>
          )}

          {mktTab === 'assistant' && (
            <div className="mt-3 space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-xs font-bold">AI Customer Desk</h5>
                    {chatMode && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {chatMode}
                      </span>
                    )}
                  </div>
                  <div className="h-52 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                    {chatMessages.map((m, i) => (
                      <div
                        key={i}
                        className={`max-w-[88%] rounded-lg px-3 py-2 text-xs ${
                          m.from === 'me'
                            ? 'ml-auto bg-emerald-700 text-white'
                            : 'bg-white text-slate-800 border border-slate-200 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSendChat();
                      }}
                      placeholder="Type a customer question..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button type="button" onClick={() => void handleSendChat()} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                      Send
                    </button>
                  </div>
                </div>
                <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <h5 className="text-xs font-bold">Customer request inbox (local)</h5>
                  <input value={leadName} onChange={(e) => setLeadName(e.target.value)} placeholder="Customer name" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input value={leadContact} onChange={(e) => setLeadContact(e.target.value)} placeholder="Phone or email (optional)" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <textarea rows={2} value={leadNeed} onChange={(e) => setLeadNeed(e.target.value)} placeholder="Describe requested service" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <button type="button" onClick={handleAddLead} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                    Save request
                  </button>
                  <div className="max-h-28 space-y-1 overflow-y-auto pt-1">
                    {mkt.leads.slice(-5).reverse().map((l) => (
                      <div key={l.id} className="rounded border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-800">
                        <b>{l.name}</b>: {l.need}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 dark:border-blue-900 dark:bg-blue-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="text-xs font-bold text-[#102a43] dark:text-blue-200">
                      X BUSINESS 2.0 — Jobs &amp; Commerce AI (Draft Planner)
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      Drafts only — does not access social accounts, auto-post, or guarantee income.
                    </p>
                  </div>
                  {bizMode && (
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#0b2d82] border border-blue-200">
                      {bizMode}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <input value={bizGoal} onChange={(e) => setBizGoal(e.target.value)} placeholder="Goal" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input value={bizMarket} onChange={(e) => setBizMarket(e.target.value)} placeholder="Market" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <select value={bizPlatform} onChange={(e) => setBizPlatform(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                    <option value="Telegram">Telegram</option>
                    <option value="TikTok">TikTok</option>
                    <option value="Facebook">Facebook</option>
                    <option value="Instagram">Instagram</option>
                    <option value="LinkedIn">LinkedIn</option>
                  </select>
                  <select value={bizLang} onChange={(e) => setBizLang(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                    <option value="Afaan Oromoo">Afaan Oromoo</option>
                    <option value="English">English</option>
                    <option value="Amharic">Amharic</option>
                  </select>
                </div>
                <textarea rows={2} value={bizOffer} onChange={(e) => setBizOffer(e.target.value)} placeholder="Describe your skills, product, or service..." className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <button type="button" onClick={() => void handleGenerateBizPlan()} className="rounded-lg bg-[#102a43] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0b2d82]">
                  Generate Action Plan &amp; Post Draft
                </button>
                {bizPlan && (
                  <pre className="whitespace-pre-wrap rounded-lg border border-blue-200 bg-white p-3 font-sans text-xs text-slate-900 dark:border-blue-900 dark:bg-slate-950 dark:text-slate-100">
                    {bizPlan}
                  </pre>
                )}
              </div>
            </div>
          )}

          {mktTab === 'owner' && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-sm tabular-nums">{formatEtb(grossSales)}</b>
                  <span className="text-[11px] text-slate-500">Recorded sales (unverified)</span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-sm tabular-nums">{formatEtb(feeEstimate)}</b>
                  <span className="text-[11px] text-slate-500">Illustrative platform fee</span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-sm tabular-nums">{mkt.feeRate}%</b>
                  <span className="text-[11px] text-slate-500">Fee rate estimate</span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <b className="block font-mono text-sm tabular-nums">{mkt.leads.length}</b>
                  <span className="text-[11px] text-slate-500">Customer leads</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold">Platform fee rate (%):</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button type="button" onClick={handleSaveFee} className="rounded-lg bg-[#102a43] px-3 py-1.5 text-xs font-semibold text-white">
                  Save fee rate
                </button>
                <button type="button" onClick={handleExportData} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
                  Export JSON
                </button>
                {!confirmReset ? (
                  <button type="button" onClick={() => setConfirmReset(true)} className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                    Clear demo data
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMkt({ ...EMPTY_MARKETPLACE });
                        setFeeInput('10');
                        setConfirmReset(false);
                        showMktNotice('Local demo marketplace records cleared.');
                      }}
                      className="rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Confirm clear
                    </button>
                    <button type="button" onClick={() => setConfirmReset(false)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Real payment checkout requires contracting a licensed payment provider with server-side webhook verification. No real payments are collected here.
              </p>
            </div>
          )}

          {mktTab === 'safety' && (
            <div className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
              <ul className="list-disc space-y-1 pl-5">
                <li>Never promise guaranteed jobs or income.</li>
                <li>Never request passwords, bank PINs, or one-time verification codes.</li>
                <li>Verify sellers, employers, and payment providers independently before transacting.</li>
                <li>Publish clear fees, refund terms, privacy policies, and complaint channels.</li>
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* ZIP Inspector & Extract */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <FileArchive className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>ZIP Inspector &amp; Extract</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Upload or tap to open any <code className="font-mono">.zip</code> file — inspect, search, preview text/code, and download single files or extract everything locally.
            </p>
          </div>
          {openedZip && (
            <button
              type="button"
              onClick={handleCloseZip}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={zipInputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream,multipart/x-zip"
            className="hidden"
            onChange={(e) => {
              void handleOpenZip(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={openingZip}
            onClick={() => zipInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-700 dark:bg-slate-950 dark:text-emerald-300"
          >
            {openingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderOpen className="h-3.5 w-3.5" />}
            <span>{openingZip ? 'Reading ZIP…' : 'Choose ZIP File'}</span>
          </button>
          <button
            type="button"
            disabled={!openedZip || !zipEntries.length || extracting || openingZip}
            onClick={() => void handleExtractAll()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45"
          >
            {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            <span>{extracting ? 'Extracting…' : 'Extract All Files'}</span>
          </button>
          <button
            type="button"
            disabled={!openedZip || !zipEntries.length || activatingPkg || openingZip}
            onClick={() => void handleActivateOpenedZip()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-200 disabled:opacity-45 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {activatingPkg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>{activatingPkg ? 'Activating…' : 'Update & Run Live'}</span>
          </button>
        </div>

        {openedZip && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
              <div className="min-w-0">
                <p className="truncate font-mono font-semibold text-emerald-900 dark:text-emerald-200">
                  {openedZipName}
                </p>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  {zipEntries.length} file(s) · Archive {formatBytes(openedZipSize)}
                  {openedZipTotalUncompressed > 0 ? ` · Uncompressed ${formatBytes(openedZipTotalUncompressed)}` : ''}
                </p>
              </div>
              {zipEntries.length > 5 && (
                <div className="relative min-w-[180px] flex-1 sm:max-w-[240px]">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={entrySearch}
                    onChange={(e) => setEntrySearch(e.target.value)}
                    placeholder="Search files inside ZIP..."
                    className="w-full rounded-md border border-emerald-300 bg-white py-1 pl-8 pr-2.5 text-xs text-slate-900 dark:border-emerald-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
            {autoExtractedInfo && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs dark:border-blue-900 dark:bg-blue-950/30">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-blue-950 dark:text-blue-100">
                    Auto-Extracted &amp; Active: {autoExtractedInfo.name} ({autoExtractedInfo.stack})
                  </p>
                  <p className="text-[11px] text-blue-900/90 dark:text-blue-200">
                    {autoExtractedInfo.strippedRootFolder
                      ? `Flattened folder "${autoExtractedInfo.strippedRootFolder}/" → repo root. `
                      : 'Root layout ready. '}
                    {autoExtractedInfo.hasDockerfile ? 'Dockerfile detected. ' : ''}
                    {autoExtractedInfo.hasDockerCompose ? 'docker-compose detected.' : ''}
                  </p>
                </div>
                {onNavigate && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onNavigate('app-update')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Open Update</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('devops-center')}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      <span>Node.js &amp; Docker</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleOpenZip(dropped);
          }}
          className={`mt-3 rounded-lg border transition-colors ${
            dragActive
              ? 'border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {!openedZip ? (
            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-1.5 px-4 py-7 text-center text-xs text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-950/50"
            >
              {openingZip ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
                  <span className="font-semibold">Opening ZIP archive…</span>
                </>
              ) : (
                <>
                  <FolderOpen className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Tap here to upload a .zip file (or drag &amp; drop)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    ZIP fayila kee asitti tuqi ykn harkisii buusi — hunduu browser keessatti hojjeta.
                  </span>
                </>
              )}
            </button>
          ) : !filteredZipEntries.length ? (
            <div className="p-4 text-center text-xs text-slate-500">
              {entrySearch.trim() ? 'No files match your search.' : 'This ZIP contains no files.'}
            </div>
          ) : (
            <div className="max-h-80 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
              {filteredZipEntries.slice(0, 200).map((item) => {
                const canPreview = TEXT_EXT_RE.test(item.safePath) && item.sizeBytes <= MAX_PREVIEW_BYTES;
                return (
                  <div
                    key={item.rawName}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-950/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-slate-800 dark:text-slate-200">{item.safePath}</p>
                      {item.sizeBytes > 0 && (
                        <p className="font-mono text-[10px] text-slate-500">{formatBytes(item.sizeBytes)}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {canPreview && (
                        <button
                          type="button"
                          onClick={() => void handlePreviewSingleEntry(item)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDownloadSingleEntry(item)}
                        className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        <Download className="h-3 w-3" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredZipEntries.length > 200 && (
                <div className="p-2.5 text-center text-[11px] text-slate-500">
                  Showing first 200 of {filteredZipEntries.length} files. Use search above to find any specific file.
                </div>
              )}
            </div>
          )}
        </div>

        {previewItem && (
          <div className="mt-3 rounded-lg border border-slate-300 bg-slate-950 text-slate-100 dark:border-slate-700">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs">
              <span className="truncate font-mono text-emerald-300">{previewItem.name}</span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <pre className="max-h-72 overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
              {previewItem.content}
            </pre>
          </div>
        )}

        {extractMsg && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              extractMsg.warn
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
            }`}
          >
            {extractMsg.text}
          </div>
        )}
      </section>

      {/* ZIP Jobs */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">ZIP Jobs</h3>
            <p className="mt-0.5 text-xs text-slate-500">ZIP archives created, opened, or extracted on this device.</p>
          </div>
          {jobs.length > 0 && (
            <button
              type="button"
              onClick={() => setJobs([])}
              className="text-xs font-medium text-slate-500 hover:text-red-600"
            >
              Clear history
            </button>
          )}
        </div>
        <div className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {!jobs.length ? (
            <div className="p-4 text-center text-xs text-slate-500">No ZIP jobs yet.</div>
          ) : (
            jobs.map((job) => (
              <div key={job.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-mono font-medium text-slate-900 dark:text-slate-100">
                    {job.filename}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {(job.action || 'created').toUpperCase()} · {job.fileCount} file(s) · {job.createdAt}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-slate-600 tabular-nums dark:text-slate-300">
                  {formatBytes(job.sizeBytes)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Privacy & Safety */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <span>Privacy &amp; Safety</span>
        </h3>
        <div className="mt-3 space-y-2 text-xs">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
            Selected files are processed entirely inside your browser using the bundled JSZip library. Nothing is uploaded to a server. Keep separate backups of important files.
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
            Large archives may use significant device memory. For best performance on mobile devices, create smaller ZIP files.
          </div>
        </div>
      </section>
    </div>
  );
};
