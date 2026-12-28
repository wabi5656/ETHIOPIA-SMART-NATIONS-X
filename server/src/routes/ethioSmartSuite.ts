import crypto from 'crypto';
import express from 'express';
import { authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb, type PersistedDatabase } from '../db.ts';
import type {
  BusinessPlanDraft,
  ClimateAlertItem,
  InnovationProjectItem,
  LifeCommandTask,
  OneClickServiceBundle,
  SignedDocumentRecord,
  SmartQueueTicket,
  SmartSuiteState,
  SupplyChainBatch,
  WalletDocumentItem,
} from '../../../src/types/ethioSmartSuite.ts';

export const ethioSmartSuiteRouter = express.Router();

function sanitize(value: unknown, maxLen = 280): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function nowIso(): string {
  return new Date().toISOString();
}

function buildInitialSmartSuite(): SmartSuiteState {
  const ts = nowIso();
  return {
    walletDocuments: [
      {
        id: 'wal-demo-1',
        title: 'Digital School/Student Reference Card',
        docType: 'Identity Card',
        issuer: 'UEMS X Institutional Directory',
        referenceNumber: 'ESN-REF-2026-001',
        verifiedByGovernment: false,
        notes: 'Local wallet record — government verification mark activates only through authorized Fayda/agency APIs.',
        syncStatus: 'synced',
        createdAt: ts,
      },
    ],
    queueTickets: [
      {
        id: 'q-1',
        ticketNumber: 'A-014',
        centerName: 'Regional One-Stop Service Center',
        serviceType: 'Document Review & Guidance',
        appointmentDate: ts.slice(0, 10),
        estimatedWaitMin: 18,
        status: 'waiting',
        createdBy: 'Directory Sample',
        createdAt: ts,
      },
    ],
    supplyBatches: [
      {
        id: 'sup-1',
        batchCode: 'ETH-COF-2026-01',
        productName: 'Yirgacheffe Washed Coffee Lot',
        originFarmOrFactory: 'Gedeb Cooperative, SNNPR/Sidama',
        currentLocation: 'Adama Dry Warehouse',
        stage: 'warehouse',
        quantityLabel: '120 bags (60 kg)',
        updatedAt: ts,
      },
    ],
    businessPlans: [],
    lifeTasks: [
      {
        id: 'lt-1',
        title: 'Review weekly work plan & sync offline records',
        category: 'Daily Task',
        dueDate: ts.slice(0, 10),
        completed: false,
        createdAt: ts,
      },
    ],
    oneClickBundles: [],
    climateAlerts: [
      {
        id: 'clm-1',
        region: 'Oromia & Central Highlands',
        alertType: 'Preparedness',
        severity: 'info',
        sourceAgency: 'Ethiopian Meteorology Institute (Agreement Pending)',
        officialVerified: false,
        summary: 'Prepare rainwater drainage and store emergency contact numbers offline. Official live alerts require EMI feed agreement.',
        issuedAt: ts,
      },
    ],
    signedDocuments: [],
    innovationProjects: [
      {
        id: 'inv-1',
        title: 'ESN-X Offline Rural Sync Toolkit',
        builderName: 'ESN-X Platform Team',
        category: 'Civic Tool',
        summary: 'Local-first IndexedDB action queue allowing citizens and schools to work without internet and sync securely when online.',
        apiOrDemoLink: '/system/national-ecosystem',
        createdAt: ts,
      },
    ],
  };
}

function ensureState(db: PersistedDatabase): SmartSuiteState {
  if (!db.smartSuiteState) {
    db.smartSuiteState = buildInitialSmartSuite();
  }
  return db.smartSuiteState;
}

// Public offline-cacheable catalog (no private citizen docs)
ethioSmartSuiteRouter.get('/smart-suite/public', (_req, res) => {
  const db = readDb();
  const s = ensureState(db);
  res.json({
    walletDocuments: [],
    queueTickets: s.queueTickets,
    supplyBatches: s.supplyBatches,
    businessPlans: [],
    lifeTasks: [],
    oneClickBundles: [],
    climateAlerts: s.climateAlerts,
    signedDocuments: s.signedDocuments.map(({ signatureHash, ...rest }) => ({
      ...rest,
      signatureHash: signatureHash.slice(0, 16) + '…',
    })),
    innovationProjects: s.innovationProjects,
    predictiveStats: {
      students: db.students.length,
      teachers: db.teachers.length,
      schools: db.schools.length,
      serviceRequests: db.esnxServiceRequests.length,
      feedbackTickets: db.citizenFeedback.length,
      auditEvents: db.auditLogs.length,
    },
  });
});

ethioSmartSuiteRouter.get('/smart-suite/state', authenticate, (_req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  res.json({
    ...s,
    predictiveStats: {
      students: db.students.length,
      teachers: db.teachers.length,
      schools: db.schools.length,
      serviceRequests: db.esnxServiceRequests.length,
      feedbackTickets: db.citizenFeedback.length,
      auditEvents: db.auditLogs.length,
    },
  });
});

// 3. Digital Life Wallet
ethioSmartSuiteRouter.post('/smart-suite/wallet', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = sanitize(req.body?.title, 160);
  if (!title) {
    res.status(400).json({ error: 'Document title is required.' });
    return;
  }
  const item: WalletDocumentItem = {
    id: makeId('wal'),
    title,
    docType: (sanitize(req.body?.docType, 40) as WalletDocumentItem['docType']) || 'Other',
    issuer: sanitize(req.body?.issuer, 140) || 'Self-Uploaded Record',
    referenceNumber: sanitize(req.body?.referenceNumber, 80) || `REF-${Date.now().toString(36).toUpperCase()}`,
    // Never falsely mark as government-verified without an official agency API check
    verifiedByGovernment: false,
    notes: sanitize(req.body?.notes, 400),
    syncStatus: 'synced',
    createdAt: nowIso(),
  };
  s.walletDocuments.unshift(item);
  appendAudit(db, req.user!.name, req.user!.role, 'wallet.document_saved', 'wallet', item.id);
  writeDb(db);
  res.status(201).json(item);
});

// 6. One-Click Life Services Bundle
ethioSmartSuiteRouter.post('/smart-suite/one-click', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const bundleName = sanitize(req.body?.bundleName, 140);
  if (!bundleName) {
    res.status(400).json({ error: 'Service workflow name is required.' });
    return;
  }
  const stepsCompleted = Array.isArray(req.body?.stepsCompleted)
    ? req.body.stepsCompleted.map((v: unknown) => sanitize(v, 100)).filter(Boolean)
    : [];
  const bundle: OneClickServiceBundle = {
    id: makeId('ocl'),
    bundleName,
    stepsCompleted,
    totalSteps: Math.max(1, Number(req.body?.totalSteps) || 4),
    status: 'submitted_pending_agency',
    applicantName: req.user!.name,
    createdAt: nowIso(),
  };
  s.oneClickBundles.unshift(bundle);
  writeDb(db);
  res.status(201).json(bundle);
});

// 10. Business Launchpad
ethioSmartSuiteRouter.post('/smart-suite/business-plans', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const businessName = sanitize(req.body?.businessName, 140);
  if (!businessName) {
    res.status(400).json({ error: 'Business name is required.' });
    return;
  }
  const plan: BusinessPlanDraft = {
    id: makeId('bp'),
    businessName,
    sector: sanitize(req.body?.sector, 80) || 'Retail & Commerce',
    startupBudgetEtb: Math.max(0, Number(req.body?.startupBudgetEtb) || 0),
    monthlyRevenueTargetEtb: Math.max(0, Number(req.body?.monthlyRevenueTargetEtb) || 0),
    monthlyCostEstimateEtb: Math.max(0, Number(req.body?.monthlyCostEstimateEtb) || 0),
    marketStrategy: sanitize(req.body?.marketStrategy, 500),
    createdAt: nowIso(),
  };
  s.businessPlans.unshift(plan);
  writeDb(db);
  res.status(201).json(plan);
});

// 14. Trust & E-Sign
ethioSmartSuiteRouter.post('/smart-suite/esign', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const documentTitle = sanitize(req.body?.documentTitle, 180);
  if (!documentTitle) {
    res.status(400).json({ error: 'Document title is required.' });
    return;
  }
  const signedAt = nowIso();
  const hash = crypto
    .createHash('sha256')
    .update(`${documentTitle}|${req.user!.name}|${signedAt}`)
    .digest('hex');
  const rec: SignedDocumentRecord = {
    id: makeId('sig'),
    documentTitle,
    signerName: req.user!.name,
    signatureHash: hash,
    qrCodeRef: `ESN-SIGN-${hash.slice(0, 10).toUpperCase()}`,
    legalScope: 'internal_draft',
    signedAt,
  };
  s.signedDocuments.unshift(rec);
  appendAudit(db, req.user!.name, req.user!.role, 'trust.document_signed', 'esign', rec.id, rec.qrCodeRef);
  writeDb(db);
  res.status(201).json(rec);
});

// 17. Smart Queue
ethioSmartSuiteRouter.post('/smart-suite/queue', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const centerName = sanitize(req.body?.centerName, 140);
  const serviceType = sanitize(req.body?.serviceType, 120);
  if (!centerName || !serviceType) {
    res.status(400).json({ error: 'Service center and service type are required.' });
    return;
  }
  const nextNum = s.queueTickets.length + 1;
  const ticket: SmartQueueTicket = {
    id: makeId('q'),
    ticketNumber: `E-${String(nextNum).padStart(3, '0')}`,
    centerName,
    serviceType,
    appointmentDate: sanitize(req.body?.appointmentDate, 30) || nowIso().slice(0, 10),
    estimatedWaitMin: Math.max(5, 10 + (nextNum % 6) * 7),
    status: 'waiting',
    createdBy: req.user!.name,
    createdAt: nowIso(),
  };
  s.queueTickets.unshift(ticket);
  writeDb(db);
  res.status(201).json(ticket);
});

// 19. Supply Chain
ethioSmartSuiteRouter.post('/smart-suite/supply-chain', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const productName = sanitize(req.body?.productName, 140);
  const originFarmOrFactory = sanitize(req.body?.originFarmOrFactory, 140);
  if (!productName || !originFarmOrFactory) {
    res.status(400).json({ error: 'Product name and origin are required.' });
    return;
  }
  const batch: SupplyChainBatch = {
    id: makeId('sup'),
    batchCode: `ETH-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    productName,
    originFarmOrFactory,
    currentLocation: sanitize(req.body?.currentLocation, 120) || originFarmOrFactory,
    stage: (sanitize(req.body?.stage, 30) as SupplyChainBatch['stage']) || 'production',
    quantityLabel: sanitize(req.body?.quantityLabel, 60) || '1 lot',
    updatedAt: nowIso(),
  };
  s.supplyBatches.unshift(batch);
  writeDb(db);
  res.status(201).json(batch);
});

ethioSmartSuiteRouter.patch('/smart-suite/supply-chain/:id', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const batch = s.supplyBatches.find((b) => b.id === req.params.id);
  if (!batch) {
    res.status(404).json({ error: 'Batch not found.' });
    return;
  }
  const valid = new Set<SupplyChainBatch['stage']>(['production', 'warehouse', 'transport', 'retail', 'delivered']);
  const nextStage = req.body?.stage as SupplyChainBatch['stage'];
  if (valid.has(nextStage)) batch.stage = nextStage;
  if (typeof req.body?.currentLocation === 'string') {
    batch.currentLocation = sanitize(req.body.currentLocation, 120) || batch.currentLocation;
  }
  batch.updatedAt = nowIso();
  writeDb(db);
  res.json(batch);
});

// 20. Climate & Disaster Info
ethioSmartSuiteRouter.post('/smart-suite/climate', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const region = sanitize(req.body?.region, 100);
  const summary = sanitize(req.body?.summary, 400);
  if (!region || !summary) {
    res.status(400).json({ error: 'Region and advisory summary are required.' });
    return;
  }
  const alert: ClimateAlertItem = {
    id: makeId('clm'),
    region,
    alertType: (sanitize(req.body?.alertType, 40) as ClimateAlertItem['alertType']) || 'Preparedness',
    severity: req.body?.severity === 'urgent' || req.body?.severity === 'watch' ? req.body.severity : 'info',
    sourceAgency: sanitize(req.body?.sourceAgency, 140) || `${req.user!.name} (Community Report — Unverified)`,
    officialVerified: false,
    summary,
    issuedAt: nowIso(),
  };
  s.climateAlerts.unshift(alert);
  writeDb(db);
  res.status(201).json(alert);
});

// 24. Innovation Market
ethioSmartSuiteRouter.post('/smart-suite/innovation', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = sanitize(req.body?.title, 160);
  if (!title) {
    res.status(400).json({ error: 'Project title is required.' });
    return;
  }
  const item: InnovationProjectItem = {
    id: makeId('inv'),
    title,
    builderName: sanitize(req.body?.builderName, 120) || req.user!.name,
    category: (sanitize(req.body?.category, 40) as InnovationProjectItem['category']) || 'App',
    summary: sanitize(req.body?.summary, 400),
    apiOrDemoLink: sanitize(req.body?.apiOrDemoLink, 240),
    createdAt: nowIso(),
  };
  s.innovationProjects.unshift(item);
  writeDb(db);
  res.status(201).json(item);
});

// 25. Life Command Center
ethioSmartSuiteRouter.post('/smart-suite/life-tasks', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = sanitize(req.body?.title, 180);
  if (!title) {
    res.status(400).json({ error: 'Task title is required.' });
    return;
  }
  const task: LifeCommandTask = {
    id: makeId('lt'),
    title,
    category: (sanitize(req.body?.category, 40) as LifeCommandTask['category']) || 'Daily Task',
    dueDate: sanitize(req.body?.dueDate, 30) || nowIso().slice(0, 10),
    completed: false,
    createdAt: nowIso(),
  };
  s.lifeTasks.unshift(task);
  writeDb(db);
  res.status(201).json(task);
});

ethioSmartSuiteRouter.patch('/smart-suite/life-tasks/:id', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const task = s.lifeTasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  task.completed = Boolean(req.body?.completed);
  writeDb(db);
  res.json(task);
});
