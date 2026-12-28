import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  FileText,
  FolderSearch,
  HelpCircle,
  Layers,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { AuthState, Language } from '../../types/uems.ts';

interface TechCheckResult {
  id: string;
  name: string;
  category: string;
  status: 'confirmed' | 'not_detected' | 'unavailable';
  evidenceFiles: string[];
  summaryEn: string;
  summaryOm: string;
}

interface FeatureExplanationItem {
  id: string;
  menuOrModule: string;
  whatItDoesEn: string;
  whatItDoesOm: string;
  howItWorksEn: string;
  howItWorksOm: string;
  whyImportantEn: string;
  whyImportantOm: string;
  howUsersOperateEn: string;
  howUsersOperateOm: string;
  supportingTech: string[];
  connectedModules: string[];
}

interface SecurityCheckItem {
  domain: string;
  status: 'verified' | 'partial' | 'unavailable';
  findingEn: string;
  findingOm: string;
  recommendationEn: string;
  recommendationOm: string;
}

interface PerformanceMetricItem {
  metric: string;
  measuredValue: string;
  status: 'verified' | 'advisory' | 'unavailable';
  detailEn: string;
  detailOm: string;
}

interface CompleteAppAnalysisReport {
  systemName: string;
  inspectionMode: 'workspace_live' | 'custom_bundle';
  analyzedAt: string;
  identification: {
    applicationName: string;
    purposeEn: string;
    purposeOm: string;
    category: string;
    mainFunctions: string[];
    targetUsers: string[];
    supportedDevices: string[];
    operatingSystems: string[];
    onlineCapabilitiesEn: string;
    offlineCapabilitiesEn: string;
    onlineCapabilitiesOm: string;
    offlineCapabilitiesOm: string;
    unavailableFields: string[];
  };
  architecture: {
    totalFilesScanned: number;
    totalLinesScanned: number;
    sourceTreeGroups: Array<{ folder: string; fileCount: number; sampleFiles: string[] }>;
    frontendSummaryEn: string;
    frontendSummaryOm: string;
    backendSummaryEn: string;
    backendSummaryOm: string;
    databaseTablesDetected: string[];
    apiEndpointsDetected: string[];
    serverPortsAndConfigs: string[];
    authAndPermissionsSummaryEn: string;
    authAndPermissionsSummaryOm: string;
  };
  techInspection: TechCheckResult[];
  featureExplanations: FeatureExplanationItem[];
  securityAudit: SecurityCheckItem[];
  performanceEvaluation: PerformanceMetricItem[];
  identifiedProblems: Array<{
    severity: 'high' | 'medium' | 'info';
    titleEn: string;
    titleOm: string;
    recommendationEn: string;
    recommendationOm: string;
  }>;
  documentationPack: {
    applicationDescription: string;
    technicalDocumentation: string;
    userGuide: string;
    developerGuide: string;
    databaseDocumentation: string;
    apiDocumentation: string;
    systemArchitecture: string;
    installationGuide: string;
    deploymentGuide: string;
    maintenanceGuide: string;
  };
  finalReport13Sections: Array<{
    index: number;
    titleEn: string;
    titleOm: string;
    bodyEn: string;
    bodyOm: string;
  }>;
}

interface AppAnalyzerProViewProps {
  auth: AuthState;
  token: string | null;
  lang: Language;
  onRequestAuth: () => void;
}

type AnalyzerTab = 'report' | 'tech' | 'features' | 'security' | 'docs' | 'ai';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AppAnalyzerProView: React.FC<AppAnalyzerProViewProps> = ({
  auth,
  token,
  lang,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [reportLang, setReportLang] = useState<'en' | 'om'>(lang === 'om' ? 'om' : 'en');
  const [activeTab, setActiveTab] = useState<AnalyzerTab>('report');
  const [inspectMode, setInspectMode] = useState<'workspace_live' | 'custom_bundle'>('workspace_live');
  const [report, setReport] = useState<CompleteAppAnalysisReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Custom inspection inputs
  const [customName, setCustomName] = useState('');
  const [customPlatform, setCustomPlatform] = useState('Web / Android / Cloud');
  const [customDesc, setCustomDesc] = useState('');
  const [customFilePath, setCustomFilePath] = useState('src/App.tsx');
  const [customFileContent, setCustomFileContent] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<Array<{ path: string; content: string }>>([]);

  // AI Synthesis
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState('');

  const isOm = reportLang === 'om';

  const handleRunWorkspaceInspection = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/analyzer/inspect-workspace', {
        headers: {
          Authorization: `Bearer ${token}`,
          'Accept-Language': reportLang,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || t('common.error'));
        return;
      }
      setReport(data.report as CompleteAppAnalysisReport);
      setAiOutput('');
      setAiNotice('');
    } catch {
      setErrorMsg(t('common.networkError'));
    } finally {
      setLoading(false);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const loaded: Array<{ path: string; content: string }> = [];
    const maxCount = Math.min(fileList.length, 60);
    for (let i = 0; i < maxCount; i++) {
      const f = fileList[i];
      if (f.size > 150_000) continue;
      const text = await f.text().catch(() => '');
      const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      loaded.push({ path: relPath, content: text });
    }
    setUploadedFiles((prev) => [...prev, ...loaded].slice(0, 100));
  };

  const handleRunCustomInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    const bundle = [...uploadedFiles];
    if (customFileContent.trim()) {
      bundle.unshift({
        path: customFilePath.trim() || 'snippet.txt',
        content: customFileContent,
      });
    }
    if (bundle.length === 0) {
      setErrorMsg(t('analyzer.emptyBundleError'));
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/analyzer/inspect-custom', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Accept-Language': reportLang,
        },
        body: JSON.stringify({
          projectName: customName.trim(),
          targetPlatform: customPlatform,
          description: customDesc.trim(),
          files: bundle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || t('common.error'));
        return;
      }
      setReport(data.report as CompleteAppAnalysisReport);
      setAiOutput('');
      setAiNotice('');
    } catch {
      setErrorMsg(t('common.networkError'));
    } finally {
      setLoading(false);
    }
  };

  const handleRunAiSynthesis = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    if (!report) return;
    setAiBusy(true);
    setAiNotice('');
    try {
      const res = await fetch('/api/analyzer/ai-synthesize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Accept-Language': reportLang,
        },
        body: JSON.stringify({
          language: reportLang,
          report,
          question: aiQuestion.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiNotice(data.error || t('common.error'));
        return;
      }
      setAiOutput(data.synthesisText || '');
    } catch {
      setAiNotice(t('common.networkError'));
    } finally {
      setAiBusy(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!report) return;
    const sections = report.finalReport13Sections
      .map((s) => `## ${isOm ? s.titleOm : s.titleEn}\n\n${isOm ? s.bodyOm : s.bodyEn}`)
      .join('\n\n');
    const docs = Object.entries(report.documentationPack)
      .map(([k, v]) => `### ${k}\n\n${v}`)
      .join('\n\n');
    const md = `# ${report.systemName}\n\n- Application: ${report.identification.applicationName}\n- Analyzed At: ${report.analyzedAt}\n- Files Verified: ${report.architecture.totalFilesScanned}\n\n${sections}\n\n---\n\n# 10-Part Documentation Pack\n\n${docs}\n`;
    triggerDownload(`app-analysis-pro-${reportLang}.md`, md, 'text/markdown');
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {t('analyzer.kicker')}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t('analyzer.title')}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t('analyzer.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setReportLang('om')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                reportLang === 'om'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Afaan Oromoo
            </button>
            <button
              type="button"
              onClick={() => setReportLang('en')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                reportLang === 'en'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              English
            </button>
          </div>

          {report && (
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('analyzer.exportMdBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inspection Target Selector */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full min-w-0 flex-col gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto sm:flex-row sm:items-center dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setInspectMode('workspace_live')}
              className={`flex min-w-0 w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-center text-xs font-semibold leading-snug transition-colors sm:w-auto sm:text-left ${
                inspectMode === 'workspace_live'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              <FolderSearch className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{t('analyzer.modeLiveWorkspace')}</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectMode('custom_bundle')}
              className={`flex min-w-0 w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-center text-xs font-semibold leading-snug transition-colors sm:w-auto sm:text-left ${
                inspectMode === 'custom_bundle'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{t('analyzer.modeCustomBundle')}</span>
            </button>
          </div>

          {!auth.authenticated && (
            <button
              type="button"
              onClick={onRequestAuth}
              className="max-w-full rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500"
            >
              {t('common.signInUnlock')}
            </button>
          )}
        </div>

        {inspectMode === 'workspace_live' ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="min-w-0 max-w-2xl text-xs font-medium leading-relaxed text-slate-800 dark:text-slate-200">
              {t('analyzer.liveWorkspaceDesc')}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleRunWorkspaceInspection}
              className="inline-flex max-w-full items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold leading-snug text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              <Cpu className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">{loading ? t('common.loading') : t('analyzer.runLiveScanBtn')}</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleRunCustomInspection}
            className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={t('analyzer.customNamePlaceholder')}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <select
                value={customPlatform}
                onChange={(e) => setCustomPlatform(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="Android Application">Android (Kotlin / Java / Gradle)</option>
                <option value="iOS Application">iOS (Swift / Xcode)</option>
                <option value="Web Application">Web (React / HTML / Node.js)</option>
                <option value="Desktop Application">Desktop (Python / C++ / Electron)</option>
                <option value="Cloud Service">Cloud (FastAPI / Postgres / Docker / Firebase)</option>
              </select>
              <label className="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadedFiles.length > 0
                    ? `${uploadedFiles.length} ${t('analyzer.filesReadyLabel')}`
                    : t('analyzer.uploadFilesLabel')}
                </span>
                <input type="file" multiple onChange={handleFilesSelected} className="hidden" />
              </label>
            </div>
            <input
              type="text"
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
              placeholder={t('analyzer.customDescPlaceholder')}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <input
                type="text"
                value={customFilePath}
                onChange={(e) => setCustomFilePath(e.target.value)}
                placeholder="e.g. app/MainActivity.kt"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <textarea
                rows={3}
                value={customFileContent}
                onChange={(e) => setCustomFileContent(e.target.value)}
                placeholder={t('analyzer.pasteCodePlaceholder')}
                className="rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-3"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">{t('analyzer.privacyGuaranteeNote')}</span>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>{loading ? t('common.loading') : t('analyzer.runCustomScanBtn')}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {!report && !loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('analyzer.emptyStateTitle')}
          </p>
          <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t('analyzer.emptyStateDesc')}
          </p>
          <button
            type="button"
            onClick={handleRunWorkspaceInspection}
            className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
          >
            <FolderSearch className="h-3.5 w-3.5" />
            <span>{t('analyzer.runLiveScanBtn')}</span>
          </button>
        </div>
      )}

      {report && (
        <>
          {/* Verified Summary Strip (Flat hairline cards, tabular-nums, zero pills) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('analyzer.kpiAppName')}</p>
              <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {report.identification.applicationName}
              </p>
              <p className="mt-1 text-xs text-slate-500">{report.identification.category}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('analyzer.kpiVerifiedFiles')}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {report.architecture.totalFilesScanned}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
                {report.architecture.totalLinesScanned.toLocaleString()} {t('analyzer.linesLabel')}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('analyzer.kpiConfirmedTech')}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {report.techInspection.filter((x) => x.status === 'confirmed').length} / {report.techInspection.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">{t('analyzer.confirmedVsMissingNote')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('analyzer.kpiDbAndApi')}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {report.architecture.databaseTablesDetected.length} · {report.architecture.apiEndpointsDetected.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">{t('analyzer.tablesAndRoutesLabel')}</p>
            </div>
          </div>

          {/* Sub-Tab Bar */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                ['report', FileText, t('analyzer.tabReport')],
                ['tech', Cpu, t('analyzer.tabTech')],
                ['features', Layers, t('analyzer.tabFeatures')],
                ['security', ShieldCheck, t('analyzer.tabSecurityPerf')],
                ['docs', HelpCircle, t('analyzer.tabDocs')],
                ['ai', Bot, t('analyzer.tabAiSynthesis')],
              ] as const
            ).map(([key, Icon, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  activeTab === key
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* TAB 1: Identification + 13-Section Final Report */}
          {activeTab === 'report' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t('analyzer.identificationHeading')}
                </h3>
                <div className="mt-4 grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{t('analyzer.purposeLabel')}</p>
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                      {isOm ? report.identification.purposeOm : report.identification.purposeEn}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{t('analyzer.devicesOsLabel')}</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      {report.identification.supportedDevices.join(' · ')} / {report.identification.operatingSystems.join(' · ')}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{t('analyzer.onlineOfflineLabel')}</p>
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                      {isOm
                        ? `${report.identification.onlineCapabilitiesOm} | ${report.identification.offlineCapabilitiesOm}`
                        : `${report.identification.onlineCapabilitiesEn} | ${report.identification.offlineCapabilitiesEn}`}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-amber-700 dark:text-amber-400">{t('analyzer.unavailableLabel')}</p>
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                      {report.identification.unavailableFields.join(' · ')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
                {report.finalReport13Sections.map((sec) => (
                  <div key={sec.index} className="p-5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {isOm ? sec.titleOm : sec.titleEn}
                    </h4>
                    <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {isOm ? sec.bodyOm : sec.bodyEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: Technical Inspection (Confirmed vs Not Detected / Unavailable) */}
          {activeTab === 'tech' && (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('analyzer.techChecklistTitle')}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t('analyzer.techChecklistDesc')}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">{t('analyzer.colTechnology')}</th>
                      <th className="px-5 py-3 font-medium">{t('analyzer.colStatus')}</th>
                      <th className="px-5 py-3 font-medium">{t('analyzer.colVerifiedFinding')}</th>
                      <th className="px-5 py-3 font-medium">{t('analyzer.colEvidenceFiles')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.techInspection.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </td>
                        <td className="px-5 py-3 font-mono whitespace-nowrap">
                          <span
                            className={
                              item.status === 'confirmed'
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : item.status === 'unavailable'
                                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {item.status === 'confirmed'
                              ? t('analyzer.statusConfirmed')
                              : item.status === 'unavailable'
                                ? t('analyzer.statusUnavailable')
                                : t('analyzer.statusNotDetected')}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                          {isOm ? item.summaryOm : item.summaryEn}
                        </td>
                        <td className="px-5 py-3 font-mono text-[11px] text-slate-500">
                          {item.evidenceFiles.length > 0 ? item.evidenceFiles.slice(0, 3).join(', ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Feature & Menu Explanations (1–6) */}
          {activeTab === 'features' && (
            <div className="space-y-4">
              {report.featureExplanations.map((feat, idx) => (
                <div
                  key={feat.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {String(idx + 1).padStart(2, '0')}. {feat.menuOrModule}
                    </h3>
                    <span className="text-xs text-slate-500">
                      {feat.supportingTech.join(' · ')}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-4 text-xs md:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{t('analyzer.f1What')}</p>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {isOm ? feat.whatItDoesOm : feat.whatItDoesEn}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{t('analyzer.f2How')}</p>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {isOm ? feat.howItWorksOm : feat.howItWorksEn}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{t('analyzer.f3Why')}</p>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {isOm ? feat.whyImportantOm : feat.whyImportantEn}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{t('analyzer.f4Operate')}</p>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {isOm ? feat.howUsersOperateOm : feat.howUsersOperateEn}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{t('analyzer.f5Tech')}</p>
                      <p className="mt-1 font-mono text-slate-600 dark:text-slate-300">
                        {feat.supportingTech.join(', ')}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{t('analyzer.f6Links')}</p>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">
                        {feat.connectedModules.join(' · ')}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: Security & Performance */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
                <div className="flex items-center justify-between px-5 py-4">
                  <div className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-emerald-700" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t('analyzer.securitySectionTitle')}
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">{t('analyzer.zeroSecretLeakNote')}</span>
                </div>
                {report.securityAudit.map((sec) => (
                  <div key={sec.domain} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{sec.domain}</p>
                      <span
                        className={`font-mono text-xs font-semibold uppercase ${
                          sec.status === 'verified'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {sec.status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {isOm ? sec.findingOm : sec.findingEn}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {t('analyzer.recommendationPrefix')}: {isOm ? sec.recommendationOm : sec.recommendationEn}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
                <div className="flex items-center gap-2 px-5 py-4">
                  <Activity className="h-4 w-4 text-emerald-700" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('analyzer.performanceSectionTitle')}
                  </h3>
                </div>
                {report.performanceEvaluation.map((perf) => (
                  <div key={perf.metric} className="flex flex-wrap items-start justify-between gap-3 p-5 text-xs">
                    <div className="max-w-2xl">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{perf.metric}</p>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">
                        {isOm ? perf.detailOm : perf.detailEn}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {perf.measuredValue}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: 10-Part Automatic Documentation */}
          {activeTab === 'docs' && (
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('analyzer.docsTitle')}
                </h3>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-600"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('analyzer.exportMdBtn')}</span>
                </button>
              </div>
              {Object.entries(report.documentationPack).map(([key, body], i) => (
                <div key={key} className="p-5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                    {String(i + 1).padStart(2, '0')}. {key.replace(/([A-Z])/g, ' $1').trim()}
                  </h4>
                  <pre className="mt-2 whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {body}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {/* TAB 6: AI Synthesis & Verified Improvement Plan */}
          {activeTab === 'ai' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Bot className="h-4 w-4 text-emerald-700" />
                  <span>{t('analyzer.aiSynthesisTitle')}</span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {t('analyzer.aiSynthesisDesc')}
                </p>
                <textarea
                  rows={3}
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder={t('analyzer.aiQuestionPlaceholder')}
                  className="mt-3 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={handleRunAiSynthesis}
                  className="mt-3 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{aiBusy ? t('common.loading') : t('analyzer.runAiSynthesisBtn')}</span>
                </button>
                {aiNotice && (
                  <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    {aiNotice}
                  </p>
                )}
                {aiOutput && (
                  <div className="mt-4 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                    {aiOutput}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
                <div className="px-5 py-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('analyzer.recommendationsTitle')}
                  </h3>
                </div>
                {report.identifiedProblems.map((prob, i) => (
                  <div key={i} className="p-5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {isOm ? prob.titleOm : prob.titleEn}
                      </p>
                      <span className="font-mono uppercase text-amber-700 dark:text-amber-400">
                        {prob.severity}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-slate-300">
                      {isOm ? prob.recommendationOm : prob.recommendationEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
