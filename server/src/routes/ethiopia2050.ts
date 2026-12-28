import express from 'express';
import { allow, authenticate, extractSessionFromRequest, type AuthRequest } from '../auth.ts';
import { makeId, readDb, writeDb } from '../db.ts';
import {
  buildDefaultEthiopia2050Data,
  ETHIOPIA_2050_MASTER_MODULES,
} from '../behaviourBusiness2050Defaults.ts';
import type {
  DevCitizenFeedbackRecord,
  DevGapRecord,
  DevProjectRecord,
  Ethiopia2050Data,
} from '../../../src/types/behaviourBusiness2050.ts';

export const ethiopia2050Router = express.Router();

const ADMIN_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
] as const;

function sanitize(v: unknown, maxLen = 400): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function get2050(db: ReturnType<typeof readDb>): Ethiopia2050Data {
  if (!db.ethiopia2050) {
    const created = buildDefaultEthiopia2050Data();
    db.ethiopia2050 = created;
    return created;
  }
  return db.ethiopia2050;
}

function computeProjectAlerts(p: DevProjectRecord): string[] {
  const alerts: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  if (p.completionDate < today && p.physicalProgressPct < 100) {
    alerts.push('DELAYED: Target completion date passed with <100% physical progress.');
  }
  if (p.financialProgressPct - p.physicalProgressPct > 20) {
    alerts.push('BUDGET DEVIATION: Financial expenditure exceeds physical progress by >20%.');
  }
  if (p.verificationDocsStatus === 'pending_documents') {
    alerts.push('UNVERIFIED ACHIEVEMENT: Supporting verification documents pending review.');
  }
  return alerts;
}

// 1. Unified Overview (17 Master Modules + Live Honest Indicators + Alerts)
ethiopia2050Router.get('/ethiopia2050/overview', (_req, res) => {
  const db = readDb();
  const data = get2050(db);
  const activeJobsCount = (db.xbusiness?.jobs || []).filter(
    (j) => j.status === 'active' && j.applicationDeadline >= new Date().toISOString().slice(0, 10),
  ).length;

  const indicators = data.indicators.map((ind) => {
    if (ind.id === 'ind-edu-1') {
      return { ...ind, verifiedValue: String(db.students.length) };
    }
    if (ind.id === 'ind-emp-1') {
      return { ...ind, verifiedValue: String(activeJobsCount) };
    }
    return {
      ...ind,
      verifiedValue: ind.verifiedValue ?? 'DATA NOT AVAILABLE',
      actualAchievement: ind.verifiedValue ? ind.actualAchievement : 'DATA NOT AVAILABLE',
    };
  });

  const projectsWithAlerts = data.projects.map((p) => ({
    ...p,
    alerts: computeProjectAlerts(p),
  }));

  res.json({
    masterModules: ETHIOPIA_2050_MASTER_MODULES,
    indicators,
    gaps: data.gaps,
    projects: projectsWithAlerts,
    citizenFeedback: data.citizenFeedback,
    performanceDimensions: data.performanceDimensions,
    methodologyNotice:
      'National development indicators display "DATA NOT AVAILABLE" until connected to authorized institutional APIs. Composite scores are never substituted for individual sector dimensions.',
  });
});

// 2. Automated Quality Control & System Health Audit
ethiopia2050Router.get('/ethiopia2050/quality-control', (_req, res) => {
  const db = readDb();
  const studentCodes = new Set<string>();
  let duplicateStudentCodes = 0;
  for (const s of db.students) {
    if (studentCodes.has(s.studentCode)) duplicateStudentCodes += 1;
    else studentCodes.add(s.studentCode);
  }
  const studentIdSet = new Set(db.students.map((s) => s.id));
  const orphanMarks = db.marks.filter((m) => !studentIdSet.has(m.studentId)).length;
  const pendingBehaviour = (db.studentBehaviourSuite?.records || []).filter((r) => r.status === 'pending').length;
  const disputedBehaviour = (db.studentBehaviourSuite?.records || []).filter((r) => r.status === 'disputed').length;

  res.json({
    checkedAt: new Date().toISOString(),
    checks: [
      { id: 'qc-dup-stu', name: 'Duplicate Student ID Integrity', status: duplicateStudentCodes === 0 ? 'passed' : 'warning', value: `${duplicateStudentCodes} duplicate(s)` },
      { id: 'qc-orph-mark', name: 'Orphaned Mark Records Check', status: orphanMarks === 0 ? 'passed' : 'warning', value: `${orphanMarks} orphaned record(s)` },
      { id: 'qc-beh-pending', name: 'Behaviour Records Awaiting Review', status: pendingBehaviour > 25 ? 'warning' : 'passed', value: `${pendingBehaviour} pending` },
      { id: 'qc-beh-dispute', name: 'Open Behaviour Disputes', status: disputedBehaviour > 0 ? 'warning' : 'passed', value: `${disputedBehaviour} disputed` },
      { id: 'qc-schools', name: 'Registered Institutions Reachable', status: db.schools.length > 0 ? 'passed' : 'warning', value: `${db.schools.length} institution(s)` },
      { id: 'qc-external-feeds', name: 'External Ministry Feeds (MoH / MoPD / EPA)', status: 'info', value: 'Awaiting external API authorization (DATA NOT AVAILABLE)' },
    ],
  });
});

// 3. Development Gap Detection Entry
ethiopia2050Router.post('/ethiopia2050/gaps', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const data = get2050(db);
  const b = req.body || {};
  const sector = sanitize(b.sector, 80);
  const evidence = sanitize(b.evidence, 400);
  if (!sector || !evidence) {
    res.status(400).json({ error: 'Sector and supporting evidence are required.' });
    return;
  }
  const gap: DevGapRecord = {
    id: makeId('gap'),
    gapCode: `ETH-GAP-${String(data.gaps.length + 1).padStart(3, '0')}`,
    sector,
    location: sanitize(b.location, 120) || 'National',
    evidence,
    severity: (['critical', 'high', 'medium', 'low'].includes(b.severity) ? b.severity : 'medium') as DevGapRecord['severity'],
    rootCauseHypotheses: sanitize(b.rootCauseHypotheses, 300) || 'Pending qualified specialist investigation.',
    responsibleInstitution: sanitize(b.responsibleInstitution, 120) || 'Assigned Sector Authority',
    recommendedIntervention: sanitize(b.recommendedIntervention, 300) || 'Human review required prior to action.',
    estimatedResources: sanitize(b.estimatedResources, 160) || 'Pending budget verification',
    timeline: sanitize(b.timeline, 80) || 'TBD',
    expectedResult: sanitize(b.expectedResult, 240) || 'Measurable service coverage improvement',
    monitoringIndicators: sanitize(b.monitoringIndicators, 200) || 'Verified coverage & SLA metrics',
    humanReviewStatus: 'awaiting_review',
    createdAt: new Date().toISOString().slice(0, 10),
  };
  data.gaps.unshift(gap);
  writeDb(db);
  res.status(201).json({ gap });
});

// 4. Smart Project Management Engine
ethiopia2050Router.post('/ethiopia2050/projects', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const data = get2050(db);
  const b = req.body || {};
  const name = sanitize(b.name, 140);
  if (!name) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }
  const project: DevProjectRecord = {
    id: makeId('proj'),
    projectCode: `ETH-PRJ-${new Date().getFullYear()}-${String(data.projects.length + 1).padStart(2, '0')}`,
    name,
    location: sanitize(b.location, 120) || 'Multi-Region',
    implementingInstitution: sanitize(b.implementingInstitution, 120) || 'Public Agency',
    projectManager: sanitize(b.projectManager, 100) || req.user!.name,
    approvedBudgetEtb: Math.max(0, Number(b.approvedBudgetEtb) || 0),
    fundingSource: sanitize(b.fundingSource, 120) || 'Approved Allocation',
    startDate: sanitize(b.startDate, 20) || new Date().toISOString().slice(0, 10),
    completionDate: sanitize(b.completionDate, 20) || '2027-12-31',
    milestones: sanitize(b.milestones, 300)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    physicalProgressPct: Math.min(100, Math.max(0, Number(b.physicalProgressPct) || 0)),
    financialProgressPct: Math.min(100, Math.max(0, Number(b.financialProgressPct) || 0)),
    risks: sanitize(b.risks, 240) || 'Monitoring active',
    challenges: sanitize(b.challenges, 240) || 'None reported yet',
    performanceIndicators: sanitize(b.performanceIndicators, 240) || 'Verified delivery against milestones',
    verificationDocsStatus: b.verificationDocsStatus === 'verified' ? 'verified' : 'pending_documents',
    lastReportDate: new Date().toISOString().slice(0, 10),
  };
  data.projects.unshift(project);
  writeDb(db);
  res.status(201).json({ project: { ...project, alerts: computeProjectAlerts(project) } });
});

// 5. National Citizen Participation Portal (Multilingual + Anonymous option)
ethiopia2050Router.post('/ethiopia2050/citizen-feedback', (req, res) => {
  const db = readDb();
  const data = get2050(db);
  const session = extractSessionFromRequest(req);
  const b = req.body || {};
  const summary = sanitize(b.summary, 600);
  if (summary.length < 8) {
    res.status(400).json({ error: 'Please provide at least 8 characters describing your feedback or proposal.' });
    return;
  }
  const anonymous = Boolean(b.anonymous);
  const rec: DevCitizenFeedbackRecord = {
    id: makeId('cfb'),
    trackingCode: `ETH-CFB-${Date.now().toString().slice(-6)}`,
    feedbackType: (['feedback', 'proposal', 'complaint', 'survey', 'needs_assessment'].includes(b.feedbackType)
      ? b.feedbackType
      : 'feedback') as DevCitizenFeedbackRecord['feedbackType'],
    sector: sanitize(b.sector, 80) || 'Public Services',
    language: (['en', 'om', 'am', 'ti', 'so', 'aa'].includes(b.language) ? b.language : 'en') as DevCitizenFeedbackRecord['language'],
    anonymous,
    submitterName: anonymous ? 'Anonymous Citizen' : sanitize(b.submitterName, 100) || session?.name || 'Citizen',
    region: sanitize(b.region, 80) || 'Ethiopia',
    summary,
    status: 'received',
    createdAt: new Date().toISOString().slice(0, 10),
  };
  data.citizenFeedback.unshift(rec);
  writeDb(db);
  res.status(201).json({ feedback: rec });
});

// 6. Smart Nations AI Command Centre (evidence-cited, uncertainty notes, human review required)
ethiopia2050Router.post('/ethiopia2050/ai-command', (req, res) => {
  const db = readDb();
  const data = get2050(db);
  const question = sanitize(req.body?.question, 400);
  const activeJobs = (db.xbusiness?.jobs || []).filter(
    (j) => j.status === 'active' && j.applicationDeadline >= new Date().toISOString().slice(0, 10),
  ).length;
  const openGaps = data.gaps.length;
  const delayedProjects = data.projects.filter((p) => computeProjectAlerts(p).length > 0).length;

  res.json({
    question,
    answer:
      `Evidence-Grounded Summary (Verified Platform Snapshot — ${new Date().toISOString().slice(0, 10)}):\n` +
      `• Live Education Records: ${db.students.length} students across ${db.schools.length} registered institutions (Source: UEMS DB).\n` +
      `• Live Employment Opportunities: ${activeJobs} active non-expired vacancies (Source: X-BUSINESS 2.0 DB).\n` +
      `• Detected Development Gaps: ${openGaps} logged gap(s) awaiting/under human review.\n` +
      `• Projects with Active Alerts: ${delayedProjects}/${data.projects.length} project(s) flagged for review or pending verification documents.\n` +
      `• External Macro Indicators (GDP, MoH Health, EPA Climate): DATA NOT AVAILABLE until authorized ministry APIs are connected.`,
    citations: ['UEMS Platform Database', 'X-BUSINESS 2.0 Database', 'Ethiopia 2050 Gap & Project Registry'],
    confidence: 'HIGH for internal platform records; UNAVAILABLE for unconnected external ministry datasets.',
    humanReviewNotice: 'Analytical guidance only — qualified human officials retain all institutional decision-making authority.',
  });
});
