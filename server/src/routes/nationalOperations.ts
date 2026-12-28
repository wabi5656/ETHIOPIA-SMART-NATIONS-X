import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb } from '../db.ts';
import type {
  NationalOperationPriority,
  NationalOperationRecord,
  NationalOperationSector,
  NationalOperationStatus,
} from '../../../src/types/uems.ts';

export const nationalOperationsRouter = express.Router();

export const NATIONAL_OPERATION_SECTORS: NationalOperationSector[] = [
  'education',
  'health',
  'agriculture',
  'finance',
  'trade',
  'transport',
  'energy',
  'water',
  'justice',
  'public-safety',
  'infrastructure',
  'employment',
  'tourism',
  'environment',
  'technology',
  'public-service',
  'industry',
  'disaster-response',
];

const SECTOR_SET = new Set<string>(NATIONAL_OPERATION_SECTORS);

const PRIORITIES: NationalOperationPriority[] = ['low', 'normal', 'high', 'critical'];
const PRIORITY_SET = new Set<string>(PRIORITIES);

const ALL_STATUSES: NationalOperationStatus[] = [
  'submitted',
  'under_review',
  'approved',
  'in_progress',
  'completed',
  'rejected',
];
const ALL_STATUS_SET = new Set<string>(ALL_STATUSES);

const TRANSITION_STATUSES: NationalOperationStatus[] = [
  'under_review',
  'approved',
  'in_progress',
  'completed',
  'rejected',
];
const TRANSITION_STATUS_SET = new Set<string>(TRANSITION_STATUSES);

const REVIEWER_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
]);

const BOUNDARY_NOTICE =
  'Operational coordination register only. Does not make automatic legal, medical, financial, justice, or public-safety decisions; live ministry integrations require authorized institutional APIs and acceptance testing.';

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

nationalOperationsRouter.get('/national-operations', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const records: NationalOperationRecord[] = Array.isArray(db.nationalOperations)
    ? db.nationalOperations
    : [];

  const sectorQuery = sanitizeText(req.query.sector, 40).toLowerCase();
  const statusQuery = sanitizeText(req.query.status, 40).toLowerCase();

  if (sectorQuery && !SECTOR_SET.has(sectorQuery)) {
    res.status(400).json({
      error: `Invalid sector filter. Supported sectors: ${NATIONAL_OPERATION_SECTORS.join(', ')}`,
    });
    return;
  }

  if (statusQuery && !ALL_STATUS_SET.has(statusQuery)) {
    res.status(400).json({
      error: `Invalid status filter. Supported statuses: ${ALL_STATUSES.join(', ')}`,
    });
    return;
  }

  const isReviewer = REVIEWER_ROLES.has(req.user!.role);
  const accessible = isReviewer
    ? records
    : records.filter((rec) => rec.submittedByUserId === req.user!.sub);

  const filtered = accessible.filter((rec) => {
    if (sectorQuery && rec.sector !== sectorQuery) return false;
    if (statusQuery && rec.status !== statusQuery) return false;
    return true;
  });

  const byStatus: Record<NationalOperationStatus, number> = {
    submitted: 0,
    under_review: 0,
    approved: 0,
    in_progress: 0,
    completed: 0,
    rejected: 0,
  };
  const bySector: Record<string, number> = {};
  for (const rec of accessible) {
    byStatus[rec.status] = (byStatus[rec.status] || 0) + 1;
    bySector[rec.sector] = (bySector[rec.sector] || 0) + 1;
  }

  res.json({
    records: filtered,
    summary: {
      total: accessible.length,
      filtered: filtered.length,
      byStatus,
      bySector,
    },
    sectors: NATIONAL_OPERATION_SECTORS,
    boundaryNotice: BOUNDARY_NOTICE,
  });
});

nationalOperationsRouter.post('/national-operations', authenticate, (req: AuthRequest, res) => {
  const sectorRaw = sanitizeText(req.body?.sector, 40).toLowerCase();
  const title = sanitizeText(req.body?.title, 180);
  const description = sanitizeText(req.body?.description, 2000);
  const region = sanitizeText(req.body?.region, 120);
  const location = sanitizeText(req.body?.location, 180);
  const priorityRaw = sanitizeText(req.body?.priority, 20).toLowerCase() || 'normal';

  if (!sectorRaw || !SECTOR_SET.has(sectorRaw)) {
    res.status(400).json({
      error: `Valid sector is required. Supported sectors: ${NATIONAL_OPERATION_SECTORS.join(', ')}`,
    });
    return;
  }
  if (!title || !description || !region || !location) {
    res.status(400).json({
      error: 'Fields sector, title, description, region, and location are required.',
    });
    return;
  }
  if (!PRIORITY_SET.has(priorityRaw)) {
    res.status(400).json({
      error: `Invalid priority. Supported priorities: ${PRIORITIES.join(', ')}`,
    });
    return;
  }

  const now = new Date().toISOString();
  const record: NationalOperationRecord = {
    id: makeId('nop'),
    sector: sectorRaw as NationalOperationSector,
    title,
    description,
    region,
    location,
    priority: priorityRaw as NationalOperationPriority,
    status: 'submitted',
    submittedByUserId: req.user!.sub,
    submittedByName: req.user!.name,
    submittedByRole: req.user!.role,
    createdAt: now,
    updatedAt: now,
    history: [
      {
        status: 'submitted',
        actorName: req.user!.name,
        actorRole: req.user!.role,
        note: 'Initial operational coordination request submitted.',
        at: now,
      },
    ],
  };

  const db = readDb();
  if (!Array.isArray(db.nationalOperations)) {
    db.nationalOperations = [];
  }
  db.nationalOperations.unshift(record);
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'national_operations.created',
    'national_operation',
    record.id,
    `sector=${record.sector}; priority=${record.priority}; region=${record.region}`,
    req.user!.schoolId,
  );
  writeDb(db);

  res.status(201).json({
    record,
    boundaryNotice: BOUNDARY_NOTICE,
  });
});

nationalOperationsRouter.patch(
  '/national-operations/:id/status',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin'),
  (req: AuthRequest, res) => {
    const id = sanitizeText(req.params.id, 64);
    const nextStatus = sanitizeText(req.body?.status, 40).toLowerCase();
    const note = sanitizeText(req.body?.note, 500);

    if (!nextStatus || !TRANSITION_STATUS_SET.has(nextStatus)) {
      res.status(400).json({
        error: `Invalid status. Accepted states: ${TRANSITION_STATUSES.join(', ')}`,
      });
      return;
    }

    const db = readDb();
    if (!Array.isArray(db.nationalOperations)) {
      db.nationalOperations = [];
    }
    const record = db.nationalOperations.find((item) => item.id === id);
    if (!record) {
      res.status(404).json({ error: 'National operation record not found.' });
      return;
    }

    const previousStatus = record.status;
    const now = new Date().toISOString();
    record.status = nextStatus as NationalOperationStatus;
    record.updatedAt = now;
    record.reviewedByName = req.user!.name;
    record.reviewedByRole = req.user!.role;
    record.reviewNote = note || undefined;
    record.history = [
      ...(record.history || []),
      {
        status: record.status,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        note: note || `Status updated from ${previousStatus} to ${record.status}.`,
        at: now,
      },
    ];

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'national_operations.status_changed',
      'national_operation',
      record.id,
      `from=${previousStatus}; to=${record.status}; sector=${record.sector}`,
      req.user!.schoolId,
    );
    writeDb(db);

    res.json({
      record,
      boundaryNotice: BOUNDARY_NOTICE,
    });
  },
);
