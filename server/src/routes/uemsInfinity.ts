import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, CROSS_SCHOOL_ROLES, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb } from '../db.ts';
import type {
  EmployeeActivityEntry,
  EmployeeMovementRecord,
  InfinityApprovalRequest,
  IntelligenceInsight,
  NationalInstitutionRecord,
  School,
  SmartScoreBoxEntry,
  SmartScoreIndicator,
  Teacher,
  TerritorialUnit,
  UniversalEmployeeRecord,
} from '../../../src/types/uems.ts';

export const uemsInfinityRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 180): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function canManageSchool(req: AuthRequest, schoolId?: string): boolean {
  if (!req.user) return false;
  if (req.user.role === 'national_admin' || CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  if (!schoolId || !req.user.schoolId) return true;
  return req.user.schoolId === schoolId;
}

export function computeEthiopianGradeLetter(pct: number, complete: boolean): string {
  if (!complete) return 'INC';
  if (pct >= 90) return 'A+';
  if (pct >= 85) return 'A';
  if (pct >= 75) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

function parseOptionalScore(raw: unknown): { missing: boolean; value: number | null; numericError?: boolean } {
  if (raw === null || raw === undefined || raw === '') {
    return { missing: true, value: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return { missing: false, value: null, numericError: true };
  }
  return { missing: false, value: Number(num.toFixed(2)) };
}

function recordEmployeeActivity(
  db: ReturnType<typeof readDb>,
  employeeRecordId: string,
  action: string,
  detail: string,
  actorName: string,
  actorRole: Exclude<AuthRequest['user'], undefined>['role'],
) {
  const entry: EmployeeActivityEntry = {
    id: makeId('empact'),
    employeeRecordId,
    action,
    detail,
    actorName,
    actorRole,
    recordedAt: new Date().toISOString(),
  };
  db.employeeActivities = [entry, ...(db.employeeActivities || [])];
  return entry;
}

// =========================================================================
// 1. OVERVIEW, TERRITORIAL HIERARCHY & NATIONAL INSTITUTION REGISTRATION
// =========================================================================

uemsInfinityRouter.get('/infinity/overview', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const territorialUnits = db.territorialUnits || [];
  const nationalInstitutions = (db.nationalInstitutions || []).filter((inst) =>
    req.user!.role === 'national_admin' || CROSS_SCHOOL_ROLES.has(req.user!.role)
      ? true
      : !inst.schoolId || !req.user!.schoolId || inst.schoolId === req.user!.schoolId,
  );
  const employees = (db.universalEmployees || []).filter((e) => canManageSchool(req, e.schoolId));
  const pendingApprovals = (db.infinityApprovals || []).filter((a) => a.status === 'pending');

  res.json({
    brandStatement: 'ITOOPHIYAA TOKKO – DIRREE DIJITAALAA TOKKO – CARRAALEE DAANGAA HIN QABNE.',
    territorialUnits,
    nationalInstitutions,
    employeeCount: employees.length,
    studentCount: db.students.length,
    smartScoreCount: (db.smartScoreBoxes || []).length,
    pendingApprovalCount: pendingApprovals.length,
    approvals: db.infinityApprovals || [],
  });
});

uemsInfinityRouter.get('/infinity/territorial-units', authenticate, (_req: AuthRequest, res) => {
  const db = readDb();
  res.json({ territorialUnits: db.territorialUnits || [] });
});

uemsInfinityRouter.post(
  '/infinity/territorial-units',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const level = req.body?.level as TerritorialUnit['level'];
    if (!['federal', 'region', 'zone', 'woreda'].includes(level)) {
      res.status(400).json({ error: 'Valid territorial level (federal, region, zone, woreda) is required.' });
      return;
    }
    const unitName = sanitizeText(req.body?.unitName, 140);
    const parentUnitId = sanitizeText(req.body?.parentUnitId, 60) || undefined;
    const rawCode = sanitizeText(req.body?.unitCode, 40).toUpperCase();
    const unitCode =
      rawCode || `ETH-${level.slice(0, 3).toUpperCase()}-${crypto.randomInt(100, 999)}`;

    if (!unitName) {
      res.status(400).json({ error: 'Territorial unit name is required.' });
      return;
    }
    const units = db.territorialUnits || [];
    if (
      units.some(
        (u) =>
          u.unitCode.toLowerCase() === unitCode.toLowerCase() ||
          (u.level === level && u.unitName.toLowerCase() === unitName.toLowerCase()),
      )
    ) {
      res.status(409).json({ error: `Duplicate territorial unit blocked: ${unitCode} / ${unitName} already exists.` });
      return;
    }

    const isSuper = req.user!.role === 'national_admin';
    const today = new Date().toISOString().slice(0, 10);
    const unit: TerritorialUnit = {
      id: makeId('tu'),
      unitCode,
      unitName,
      level,
      parentUnitId,
      status: isSuper ? 'active' : 'pending_approval',
      createdBy: req.user!.name,
      approvedBy: isSuper ? req.user!.name : undefined,
      createdAt: today,
    };

    db.territorialUnits = [...units, unit];
    let approvalRequest: InfinityApprovalRequest | undefined;
    if (!isSuper) {
      approvalRequest = {
        id: makeId('infapr'),
        entityType: 'territorial_unit',
        entityId: unit.id,
        entityLabel: `${unit.unitName} (${unit.unitCode})`,
        requestedBy: req.user!.name,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      db.infinityApprovals = [approvalRequest, ...(db.infinityApprovals || [])];
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'infinity.territorial_unit_registered',
      'territorial_unit',
      unit.id,
      `${unit.unitName} (${unit.unitCode})`,
    );
    writeDb(db);
    res.status(201).json({ unit, approvalRequest });
  },
);

uemsInfinityRouter.get('/infinity/institutions', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const list = (db.nationalInstitutions || []).filter((inst) =>
    req.user!.role === 'national_admin' || CROSS_SCHOOL_ROLES.has(req.user!.role)
      ? true
      : !inst.schoolId || !req.user!.schoolId || inst.schoolId === req.user!.schoolId,
  );
  res.json({ institutions: list });
});

uemsInfinityRouter.post(
  '/infinity/institutions',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const institutionName = sanitizeText(req.body?.institutionName, 180);
    const region = sanitizeText(req.body?.region, 100);
    const zone = sanitizeText(req.body?.zone, 100);
    const woreda = sanitizeText(req.body?.woreda, 100) || 'Central';
    const institutionLevel = (
      ['federal', 'regional', 'zonal', 'woreda', 'school', 'university', 'tvet'].includes(
        req.body?.institutionLevel,
      )
        ? req.body.institutionLevel
        : 'school'
    ) as NationalInstitutionRecord['institutionLevel'];
    const ownershipType = (
      ['government', 'private', 'public_partner'].includes(req.body?.ownershipType)
        ? req.body.ownershipType
        : 'government'
    ) as NationalInstitutionRecord['ownershipType'];
    const territorialUnitId = sanitizeText(req.body?.territorialUnitId, 60) || undefined;

    if (!institutionName || !region || !zone) {
      res.status(400).json({ error: 'Institution name, region, and zone are required.' });
      return;
    }

    const prefix = region.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'X').padEnd(3, 'X');
    const rawCode = sanitizeText(req.body?.institutionCode, 40).toUpperCase();
    const institutionCode = rawCode || `INST-${prefix}-${crypto.randomInt(1000, 9999)}`;

    const existingInsts = db.nationalInstitutions || [];
    if (
      existingInsts.some((i) => i.institutionCode.toLowerCase() === institutionCode.toLowerCase()) ||
      db.schools.some((s) => s.schoolCode.toLowerCase() === institutionCode.toLowerCase())
    ) {
      res.status(409).json({ error: `Duplicate institution code blocked: ${institutionCode} already exists.` });
      return;
    }

    const isSuper = req.user!.role === 'national_admin';
    const today = new Date().toISOString().slice(0, 10);

    let linkedSchoolId: string | undefined;
    if (['school', 'university', 'tvet'].includes(institutionLevel)) {
      const schId = makeId('sch');
      linkedSchoolId = schId;
      const newSchool: School = {
        id: schId,
        schoolCode: institutionCode,
        name: institutionName,
        institutionTier:
          institutionLevel === 'university' ? 'university' : institutionLevel === 'tvet' ? 'tvet' : 'secondary',
        region,
        zone,
        woreda,
        address: `${woreda}, ${zone}, ${region}`,
        status: isSuper ? 'active' : 'inactive',
      };
      db.schools.push(newSchool);
    }

    const institution: NationalInstitutionRecord = {
      id: makeId('inst'),
      institutionCode,
      institutionName,
      institutionLevel,
      territorialUnitId,
      region,
      zone,
      woreda,
      schoolId: linkedSchoolId,
      ownershipType,
      approvalStatus: isSuper ? 'approved' : 'pending_super_admin',
      registeredBy: req.user!.name,
      approvedBy: isSuper ? req.user!.name : undefined,
      createdAt: today,
      updatedAt: today,
    };

    db.nationalInstitutions = [institution, ...existingInsts];
    let approvalRequest: InfinityApprovalRequest | undefined;
    if (!isSuper) {
      approvalRequest = {
        id: makeId('infapr'),
        entityType: 'institution',
        entityId: institution.id,
        entityLabel: `${institution.institutionName} (${institution.institutionCode})`,
        requestedBy: req.user!.name,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      db.infinityApprovals = [approvalRequest, ...(db.infinityApprovals || [])];
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'infinity.institution_registered',
      'national_institution',
      institution.id,
      `${institution.institutionName} (${institution.institutionCode}) · ${institution.approvalStatus}`,
      linkedSchoolId,
    );
    writeDb(db);
    res.status(201).json({ institution, approvalRequest });
  },
);

// =========================================================================
// 2. UNIVERSAL EMPLOYEE IDENTITY ENGINE (17 FIELDS, LOOKUP, MOVEMENTS)
// =========================================================================

uemsInfinityRouter.get('/infinity/employees', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  const employees = (db.universalEmployees || []).filter((emp) => {
    if (!canManageSchool(req, emp.schoolId)) return false;
    if (!q) return true;
    return (
      emp.employeeId.toLowerCase().includes(q) ||
      emp.employeeCode.toLowerCase().includes(q) ||
      emp.fullName.toLowerCase().includes(q) ||
      emp.department.toLowerCase().includes(q) ||
      emp.institutionName.toLowerCase().includes(q)
    );
  });
  res.json({
    employees,
    movements: db.employeeMovements || [],
    activities: db.employeeActivities || [],
  });
});

uemsInfinityRouter.get('/infinity/employees/lookup/:code', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const target = sanitizeText(req.params.code, 64).toLowerCase();
  const employee = (db.universalEmployees || []).find(
    (e) => e.employeeId.toLowerCase() === target || e.employeeCode.toLowerCase() === target,
  );
  if (!employee) {
    res.status(404).json({ error: 'No universal employee matched that ID or code.' });
    return;
  }
  if (!canManageSchool(req, employee.schoolId)) {
    res.status(403).json({ error: 'Cannot view employee details outside your institutional scope.' });
    return;
  }

  const institution = (db.nationalInstitutions || []).find(
    (inst) => inst.id === employee.institutionId || inst.institutionCode === employee.institutionCode,
  );
  const linkedStudents = db.students.filter(
    (st) => employee.linkedStudentIds.includes(st.id) || st.schoolId === employee.schoolId,
  );
  const movements = (db.employeeMovements || []).filter((m) => m.employeeRecordId === employee.id);
  const priorActivities = (db.employeeActivities || []).filter((a) => a.employeeRecordId === employee.id);

  const lookupActivity = recordEmployeeActivity(
    db,
    employee.id,
    'employee.identity_lookup',
    `Auto-identified ${employee.institutionName} · ${employee.department}`,
    req.user!.name,
    req.user!.role,
  );
  writeDb(db);

  res.json({
    employee,
    institution: institution || null,
    linkedStudents: linkedStudents.slice(0, 20),
    movements,
    activities: [lookupActivity, ...priorActivities],
  });
});

uemsInfinityRouter.post(
  '/infinity/employees',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const fullName = sanitizeText(req.body?.fullName, 140);
    const gender = req.body?.gender === 'Female' ? 'Female' : 'Male';
    const positionTitle = sanitizeText(req.body?.positionTitle, 100) || 'Teacher / Educator';
    const department = sanitizeText(req.body?.department, 100) || 'Academic Affairs';
    const phoneNumber = sanitizeText(req.body?.phoneNumber, 40) || '+251 911 000 000';
    const email = sanitizeText(req.body?.email, 160).toLowerCase();

    const instParam = sanitizeText(req.body?.institutionId, 64) || sanitizeText(req.body?.institutionCode, 64);
    const matchedInst = (db.nationalInstitutions || []).find(
      (i) => i.id === instParam || i.institutionCode.toLowerCase() === instParam.toLowerCase() || i.schoolId === instParam,
    );
    const fallbackSchool =
      db.schools.find((s) => s.id === (sanitizeText(req.body?.schoolId, 64) || req.user!.schoolId)) ||
      db.schools[0];

    const institutionId = matchedInst?.id || `inst-${fallbackSchool.id}`;
    const institutionCode = sanitizeText(req.body?.institutionCode, 40).toUpperCase() || matchedInst?.institutionCode || fallbackSchool.schoolCode;
    const institutionName = sanitizeText(req.body?.institutionName, 180) || matchedInst?.institutionName || fallbackSchool.name;
    const region = sanitizeText(req.body?.region, 100) || matchedInst?.region || fallbackSchool.region;
    const zone = sanitizeText(req.body?.zone, 100) || matchedInst?.zone || fallbackSchool.zone;
    const woreda = sanitizeText(req.body?.woreda, 100) || matchedInst?.woreda || fallbackSchool.woreda;
    const schoolId = matchedInst?.schoolId || sanitizeText(req.body?.schoolId, 64) || fallbackSchool.id;
    const schoolName = sanitizeText(req.body?.schoolName, 180) || fallbackSchool.name;

    if (!canManageSchool(req, schoolId)) {
      res.status(403).json({ error: 'Cannot register employees outside your school or authority scope.' });
      return;
    }
    if (!fullName || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Full name and valid email address are required for employee registration.' });
      return;
    }

    const employees = db.universalEmployees || [];
    const requestedEmployeeId = sanitizeText(req.body?.employeeId, 48).toUpperCase();
    const requestedEmployeeCode = sanitizeText(req.body?.employeeCode, 48).toUpperCase();
    const employeeId = requestedEmployeeId || `EMP-ETH-${crypto.randomInt(10000, 99999)}`;
    const employeeCode = requestedEmployeeCode || `FAC-${101 + employees.length + crypto.randomInt(1, 99)}`;

    if (
      employees.some(
        (e) =>
          e.employeeId.toLowerCase() === employeeId.toLowerCase() ||
          e.employeeCode.toLowerCase() === employeeCode.toLowerCase(),
      )
    ) {
      res.status(409).json({
        error: `Duplicate Employee ID or Code blocked: ${employeeId} / ${employeeCode} is already registered.`,
      });
      return;
    }

    const assignedClasses: string[] = Array.isArray(req.body?.assignedClasses)
      ? req.body.assignedClasses.map((c: unknown) => sanitizeText(c, 60)).filter(Boolean)
      : sanitizeText(req.body?.assignedClasses, 240)
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
    const assignedSubjects: string[] = Array.isArray(req.body?.assignedSubjects)
      ? req.body.assignedSubjects.map((s: unknown) => sanitizeText(s, 80)).filter(Boolean)
      : sanitizeText(req.body?.assignedSubjects, 240)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const linkedStudentIds = db.students
      .filter((st) => st.schoolId === schoolId && (!assignedClasses.length || assignedClasses.some((cls: string) => cls.includes(st.gradeLevel))))
      .map((st) => st.id);

    const today = new Date().toISOString().slice(0, 10);
    const isSuper = req.user!.role === 'national_admin' || !req.body?.requireApproval;

    const employee: UniversalEmployeeRecord = {
      id: makeId('uemp'),
      employeeId,
      employeeCode,
      fullName,
      gender,
      positionTitle,
      department,
      institutionId,
      institutionName,
      institutionCode,
      region,
      zone,
      woreda,
      schoolId,
      schoolName,
      phoneNumber,
      email,
      employmentStatus: (
        ['active', 'on_leave', 'transferred', 'retired', 'suspended'].includes(req.body?.employmentStatus)
          ? req.body.employmentStatus
          : 'active'
      ) as UniversalEmployeeRecord['employmentStatus'],
      registrationDate: sanitizeText(req.body?.registrationDate, 20) || today,
      accountStatus: isSuper ? 'active' : 'pending_approval',
      assignedClasses: assignedClasses.length ? assignedClasses : ['Grade 10-A'],
      assignedSubjects: assignedSubjects.length ? assignedSubjects : ['General Studies'],
      linkedStudentIds,
      approvedBy: isSuper ? req.user!.name : undefined,
      approvedAt: isSuper ? today : undefined,
      createdAt: today,
      updatedAt: today,
    };

    db.universalEmployees = [employee, ...employees];

    // Maintain synchronization with legacy Teachers directory
    if (
      positionTitle.toLowerCase().includes('teacher') ||
      positionTitle.toLowerCase().includes('instructor') ||
      positionTitle.toLowerCase().includes('lecturer')
    ) {
      const legacyTeacher: Teacher = {
        id: makeId('tch'),
        schoolId,
        staffCode: employee.employeeCode,
        fullName: employee.fullName,
        department: employee.department,
        subjects: employee.assignedSubjects,
        assignedClasses: employee.assignedClasses,
        qualification: sanitizeText(req.body?.qualification, 80) || 'B.Ed. / M.Sc.',
        email: employee.email,
        phone: employee.phoneNumber,
        weeklyHours: 18,
        status: 'Active',
        approvedBy: employee.approvedBy,
        approvedAt: today,
      };
      db.teachers.unshift(legacyTeacher);
    }

    if (!isSuper) {
      const apr: InfinityApprovalRequest = {
        id: makeId('infapr'),
        entityType: 'employee',
        entityId: employee.id,
        entityLabel: `${employee.fullName} (${employee.employeeId})`,
        requestedBy: req.user!.name,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      db.infinityApprovals = [apr, ...(db.infinityApprovals || [])];
    }

    recordEmployeeActivity(
      db,
      employee.id,
      'employee.registered',
      `Registered under ${employee.institutionName} (${employee.department})`,
      req.user!.name,
      req.user!.role,
    );
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'infinity.employee_registered',
      'universal_employee',
      employee.id,
      `${employee.employeeId} · ${employee.fullName}`,
      schoolId,
    );
    writeDb(db);
    res.status(201).json({ employee });
  },
);

uemsInfinityRouter.patch(
  '/infinity/employees/:id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.universalEmployees || [];
    const idx = list.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Universal employee record not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchool(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot edit employees outside your school scope.' });
      return;
    }

    const updated: UniversalEmployeeRecord = {
      ...existing,
      fullName: sanitizeText(req.body?.fullName, 140) || existing.fullName,
      positionTitle: sanitizeText(req.body?.positionTitle, 100) || existing.positionTitle,
      department: sanitizeText(req.body?.department, 100) || existing.department,
      phoneNumber: sanitizeText(req.body?.phoneNumber, 40) || existing.phoneNumber,
      email: sanitizeText(req.body?.email, 160).toLowerCase() || existing.email,
      employmentStatus: (
        ['active', 'on_leave', 'transferred', 'retired', 'suspended'].includes(req.body?.employmentStatus)
          ? req.body.employmentStatus
          : existing.employmentStatus
      ) as UniversalEmployeeRecord['employmentStatus'],
      accountStatus: (
        ['pending_approval', 'active', 'locked', 'disabled'].includes(req.body?.accountStatus)
          ? req.body.accountStatus
          : existing.accountStatus
      ) as UniversalEmployeeRecord['accountStatus'],
      assignedClasses: Array.isArray(req.body?.assignedClasses)
        ? req.body.assignedClasses.map((c: unknown) => sanitizeText(c, 60)).filter(Boolean)
        : existing.assignedClasses,
      assignedSubjects: Array.isArray(req.body?.assignedSubjects)
        ? req.body.assignedSubjects.map((s: unknown) => sanitizeText(s, 80)).filter(Boolean)
        : existing.assignedSubjects,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    list[idx] = updated;
    db.universalEmployees = list;
    recordEmployeeActivity(
      db,
      existing.id,
      'employee.updated',
      sanitizeText(req.body?.reason, 180) || 'Updated universal employee profile',
      req.user!.name,
      req.user!.role,
    );
    appendAudit(db, req.user!.name, req.user!.role, 'infinity.employee_updated', 'universal_employee', existing.id, updated.fullName, existing.schoolId);
    writeDb(db);
    res.json({ employee: updated });
  },
);

uemsInfinityRouter.post(
  '/infinity/employees/:id/movements',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.universalEmployees || [];
    const idx = list.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Universal employee record not found.' });
      return;
    }
    const existing = list[idx];
    const movementType = (
      ['transfer', 'promotion', 'reassignment'].includes(req.body?.movementType)
        ? req.body.movementType
        : 'promotion'
    ) as EmployeeMovementRecord['movementType'];
    const newPosition = sanitizeText(req.body?.newPosition, 100) || existing.positionTitle;
    const newDepartment = sanitizeText(req.body?.newDepartment, 100) || existing.department;
    const newInstitutionCode = sanitizeText(req.body?.newInstitutionCode, 40).toUpperCase() || existing.institutionCode;
    const matchedInst = (db.nationalInstitutions || []).find(
      (i) => i.institutionCode.toUpperCase() === newInstitutionCode,
    );
    const newInstitutionName = sanitizeText(req.body?.newInstitutionName, 180) || matchedInst?.institutionName || existing.institutionName;
    const reason = sanitizeText(req.body?.reason, 220);
    const effectiveDate = sanitizeText(req.body?.effectiveDate, 20) || new Date().toISOString().slice(0, 10);

    if (!reason) {
      res.status(400).json({ error: 'A movement or promotion reason is required.' });
      return;
    }

    const movement: EmployeeMovementRecord = {
      id: makeId('mov'),
      employeeRecordId: existing.id,
      employeeCode: existing.employeeCode,
      employeeName: existing.fullName,
      movementType,
      previousInstitutionCode: existing.institutionCode,
      previousInstitutionName: existing.institutionName,
      previousPosition: existing.positionTitle,
      previousDepartment: existing.department,
      newInstitutionCode,
      newInstitutionName,
      newPosition,
      newDepartment,
      effectiveDate,
      reason,
      recordedBy: req.user!.name,
      approvedBy: req.user!.role === 'national_admin' ? req.user!.name : undefined,
      createdAt: new Date().toISOString(),
    };

    const nextEmp: UniversalEmployeeRecord = {
      ...existing,
      positionTitle: newPosition,
      department: newDepartment,
      institutionCode: newInstitutionCode,
      institutionName: newInstitutionName,
      institutionId: matchedInst?.id || existing.institutionId,
      schoolId: matchedInst?.schoolId || existing.schoolId,
      employmentStatus: movementType === 'transfer' ? 'transferred' : existing.employmentStatus,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    list[idx] = nextEmp;
    db.universalEmployees = list;
    db.employeeMovements = [movement, ...(db.employeeMovements || [])];
    recordEmployeeActivity(
      db,
      existing.id,
      `employee.${movementType}`,
      `${existing.positionTitle} -> ${newPosition} (${newInstitutionName}): ${reason}`,
      req.user!.name,
      req.user!.role,
    );
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `infinity.employee_${movementType}`,
      'universal_employee',
      existing.id,
      `${existing.employeeCode}: ${newPosition} @ ${newInstitutionCode}`,
      nextEmp.schoolId,
    );
    writeDb(db);
    res.status(201).json({ movement, employee: nextEmp });
  },
);

uemsInfinityRouter.post(
  '/infinity/employees/:id/approve',
  authenticate,
  allow('national_admin', 'regional_admin', 'director'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.universalEmployees || [];
    const idx = list.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    list[idx] = {
      ...list[idx],
      accountStatus: 'active',
      employmentStatus: 'active',
      approvedBy: req.user!.name,
      approvedAt: today,
      updatedAt: today,
    };
    db.universalEmployees = list;
    recordEmployeeActivity(db, list[idx].id, 'employee.approved', 'Account & registration approved', req.user!.name, req.user!.role);
    appendAudit(db, req.user!.name, req.user!.role, 'infinity.employee_approved', 'universal_employee', list[idx].id, list[idx].employeeCode, list[idx].schoolId);
    writeDb(db);
    res.json({ employee: list[idx] });
  },
);

// =========================================================================
// 3. ADVANCED SMART MARK ENTRY BOXES (NON-SILENT VALIDATION & RECORD SYNC)
// =========================================================================

uemsInfinityRouter.get('/infinity/smart-marks', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolId = sanitizeText(req.query.schoolId, 60);
  const gradeLevel = sanitizeText(req.query.gradeLevel, 40);
  const section = sanitizeText(req.query.section, 20);
  const subjectId = sanitizeText(req.query.subjectId, 40);

  const filtered = (db.smartScoreBoxes || []).filter((box) => {
    if (!canManageSchool(req, box.schoolId)) return false;
    if (schoolId && box.schoolId !== schoolId) return false;
    if (gradeLevel && box.gradeLevel !== gradeLevel) return false;
    if (section && box.section !== section) return false;
    if (subjectId && box.subjectId !== subjectId) return false;
    return true;
  });

  res.json({ smartScoreBoxes: filtered });
});

uemsInfinityRouter.post(
  '/infinity/smart-marks/save-batch',
  authenticate,
  allow('teacher', 'exam_officer', 'director', 'school_admin', 'national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'registrar'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const subjectId = sanitizeText(req.body?.subjectId, 48);
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 40);
    const section = sanitizeText(req.body?.section, 20) || 'A';
    const academicYear = sanitizeText(req.body?.academicYear, 30) || db.academicYear;
    const term = sanitizeText(req.body?.term, 40) || 'Semester 1';
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];

    const subject = db.subjects.find((s) => s.id === subjectId);
    if (!subject || rows.length === 0) {
      res.status(400).json({ error: 'Valid subjectId and at least one student score box are required.' });
      return;
    }

    const existingBoxes = [...(db.smartScoreBoxes || [])];
    const savedBoxes: SmartScoreBoxEntry[] = [];
    const today = new Date().toISOString().slice(0, 10);

    for (const rawRow of rows) {
      const studentId = sanitizeText(rawRow?.studentId, 48);
      const stu = db.students.find((s) => s.id === studentId);
      if (!stu) {
        res.status(404).json({ error: `Student ${studentId} not found.` });
        return;
      }
      if (!canManageSchool(req, stu.schoolId)) {
        res.status(403).json({ error: `Cannot enter marks outside your assigned school for ${stu.fullName}.` });
        return;
      }

      const existingIdx = existingBoxes.findIndex(
        (b) =>
          b.studentId === stu.id &&
          b.subjectId === subject.id &&
          b.academicYear === academicYear &&
          b.term === term,
      );
      if (existingIdx >= 0 && existingBoxes[existingIdx].locked && req.user!.role !== 'national_admin') {
        res.status(403).json({
          error: `Result for ${stu.fullName} is approved & locked. Authorized correction required before modifying.`,
          code: 'ERR_MARK_LOCKED',
        });
        return;
      }

      const assmt = parseOptionalScore(rawRow?.assessmentScore);
      const quiz = parseOptionalScore(rawRow?.quizScore);
      const med = parseOptionalScore(rawRow?.medScore);
      const fin = parseOptionalScore(rawRow?.finalScore);

      // Strict non-silent validation: reject negative or > max instead of mutating teacher's marks
      if (assmt.numericError || quiz.numericError || med.numericError || fin.numericError) {
        res.status(400).json({ error: `Non-numeric score entered for ${stu.fullName}.` });
        return;
      }
      if (assmt.value !== null && (assmt.value < 0 || assmt.value > 20)) {
        res.status(400).json({ error: `Assessment score for ${stu.fullName} must be between 0 and 20.` });
        return;
      }
      if (quiz.value !== null && (quiz.value < 0 || quiz.value > 10)) {
        res.status(400).json({ error: `Quiz score for ${stu.fullName} must be between 0 and 10.` });
        return;
      }
      if (med.value !== null && (med.value < 0 || med.value > 30)) {
        res.status(400).json({ error: `MED score for ${stu.fullName} must be between 0 and 30.` });
        return;
      }
      if (fin.value !== null && (fin.value < 0 || fin.value > 40)) {
        res.status(400).json({ error: `Final score for ${stu.fullName} must be between 0 and 40.` });
        return;
      }

      const isComplete =
        !assmt.missing && !quiz.missing && !med.missing && !fin.missing;
      const totalScore = Number(
        ((assmt.value ?? 0) + (quiz.value ?? 0) + (med.value ?? 0) + (fin.value ?? 0)).toFixed(2),
      );
      const percentage = Number(totalScore.toFixed(1));
      const gradeLetter = computeEthiopianGradeLetter(percentage, isComplete);
      const resultStatus: SmartScoreBoxEntry['resultStatus'] = !isComplete
        ? 'Incomplete'
        : percentage >= 50
          ? 'Pass'
          : 'Fail';
      const validationIndicator: SmartScoreIndicator = isComplete ? 'green' : 'yellow';

      const entry: SmartScoreBoxEntry = {
        id: existingIdx >= 0 ? existingBoxes[existingIdx].id : makeId('smb'),
        schoolId: stu.schoolId,
        studentId: stu.id,
        studentCode: stu.studentCode,
        studentName: stu.fullName,
        subjectId: subject.id,
        subjectName: subject.name,
        gradeLevel: gradeLevel || stu.gradeLevel,
        section: section || stu.section,
        academicYear,
        term,
        assessmentScore: assmt.value,
        quizScore: quiz.value,
        medScore: med.value,
        finalScore: fin.value,
        totalScore,
        percentage,
        gradeLetter,
        resultStatus,
        validationIndicator,
        approvalState: existingIdx >= 0 && existingBoxes[existingIdx].locked && req.user!.role === 'national_admin' ? 'approved' : 'saved',
        locked: existingIdx >= 0 && existingBoxes[existingIdx].locked && req.user!.role === 'national_admin',
        updatedBy: req.user!.name,
        updatedAt: today,
      };

      if (existingIdx >= 0) {
        existingBoxes[existingIdx] = entry;
      } else {
        existingBoxes.unshift(entry);
      }
      savedBoxes.push(entry);

      // Sync automatically into student's academic marks when saved
      const continuousScore = Number(((assmt.value ?? 0) + (quiz.value ?? 0) + (med.value ?? 0)).toFixed(2));
      const examScore = Number((fin.value ?? 0).toFixed(2));
      const markIdx = db.marks.findIndex(
        (m) =>
          m.studentId === stu.id &&
          m.subjectId === subject.id &&
          m.term === term &&
          m.assessment === 'Smart Mark Entry Total',
      );
      const prevScore = markIdx >= 0 ? db.marks[markIdx].score : null;
      const syncedMarkId = markIdx >= 0 ? db.marks[markIdx].id : makeId('mrk');
      const nextMark = {
        id: syncedMarkId,
        schoolId: stu.schoolId,
        studentId: stu.id,
        subjectId: subject.id,
        subjectName: subject.name,
        academicYear,
        term,
        assessment: 'Smart Mark Entry Total',
        continuousScore,
        examScore,
        score: totalScore,
        maxScore: 100,
        weight: 100,
        enteredBy: req.user!.name,
        submissionStatus: (entry.locked ? 'approved' : 'draft') as 'approved' | 'draft',
        updatedAt: today,
      };
      if (markIdx >= 0) {
        db.marks[markIdx] = nextMark;
      } else {
        db.marks.unshift(nextMark);
      }

      db.markChangeHistory = [
        {
          id: makeId('mch'),
          markId: syncedMarkId,
          schoolId: stu.schoolId,
          studentId: stu.id,
          studentName: stu.fullName,
          subjectId: subject.id,
          subjectName: subject.name,
          academicYear,
          term,
          assessment: 'Smart Mark Entry Total',
          previousScore: prevScore,
          newScore: totalScore,
          maxScore: 100,
          submissionStatus: nextMark.submissionStatus,
          changedBy: req.user!.name,
          changedByRole: req.user!.role,
          changedAt: new Date().toISOString(),
          reason: 'Saved via UEMS ∞ Smart Mark Entry Box',
        },
        ...(db.markChangeHistory || []),
      ];
    }

    db.smartScoreBoxes = existingBoxes;
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'infinity.smart_marks_saved',
      'smart_score_box',
      subject.id,
      `Saved ${savedBoxes.length} score box(es) for ${subject.name} (${gradeLevel || 'All'}-${section})`,
    );
    writeDb(db);
    res.json({ savedCount: savedBoxes.length, smartScoreBoxes: savedBoxes });
  },
);

uemsInfinityRouter.post(
  '/infinity/smart-marks/approve',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const scoreBoxIds = Array.isArray(req.body?.scoreBoxIds)
      ? req.body.scoreBoxIds.map((id: unknown) => sanitizeText(id, 60)).filter(Boolean)
      : [];
    const today = new Date().toISOString().slice(0, 10);
    let approvedCount = 0;
    const updatedBoxes: SmartScoreBoxEntry[] = [];

    db.smartScoreBoxes = (db.smartScoreBoxes || []).map((box) => {
      if (scoreBoxIds.length > 0 && !scoreBoxIds.includes(box.id)) return box;
      if (!canManageSchool(req, box.schoolId)) return box;
      if (box.validationIndicator === 'yellow' || box.resultStatus === 'Incomplete') return box;

      approvedCount += 1;
      const next: SmartScoreBoxEntry = {
        ...box,
        validationIndicator: 'blue',
        approvalState: 'approved',
        locked: true,
        approvedBy: req.user!.name,
        approvedAt: today,
        updatedAt: today,
      };
      updatedBoxes.push(next);

      // Mark synced academic marks as approved
      db.marks = db.marks.map((m) =>
        m.studentId === box.studentId && m.subjectId === box.subjectId && m.assessment === 'Smart Mark Entry Total'
          ? { ...m, submissionStatus: 'approved', approvedBy: req.user!.name, approvedAt: today }
          : m,
      );
      return next;
    });

    if (approvedCount === 0) {
      res.status(400).json({ error: 'No complete smart mark entries matched approval.' });
      return;
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'infinity.smart_marks_approved',
      'smart_score_box',
      updatedBoxes[0]?.id,
      `Approved & locked ${approvedCount} score box(es)`,
    );
    writeDb(db);
    res.json({ approvedCount, smartScoreBoxes: updatedBoxes });
  },
);

uemsInfinityRouter.post(
  '/infinity/smart-marks/:id/correct',
  authenticate,
  allow('national_admin', 'director', 'exam_officer', 'teacher'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.smartScoreBoxes || [];
    const idx = list.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Smart mark score box not found.' });
      return;
    }
    const existing = list[idx];
    if (existing.locked && req.user!.role === 'teacher') {
      res.status(403).json({ error: 'Locked results can only be reopened or corrected by Director, Exam Officer, or Super Admin.' });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 200);
    if (!reason) {
      res.status(400).json({ error: 'Correction audit reason is required.' });
      return;
    }

    const assmt = parseOptionalScore(req.body?.assessmentScore ?? existing.assessmentScore);
    const quiz = parseOptionalScore(req.body?.quizScore ?? existing.quizScore);
    const med = parseOptionalScore(req.body?.medScore ?? existing.medScore);
    const fin = parseOptionalScore(req.body?.finalScore ?? existing.finalScore);

    if (
      (assmt.value !== null && (assmt.value < 0 || assmt.value > 20)) ||
      (quiz.value !== null && (quiz.value < 0 || quiz.value > 10)) ||
      (med.value !== null && (med.value < 0 || med.value > 30)) ||
      (fin.value !== null && (fin.value < 0 || fin.value > 40))
    ) {
      res.status(400).json({ error: 'Corrected score components must stay within permitted limits (20/10/30/40).' });
      return;
    }

    const complete = !assmt.missing && !quiz.missing && !med.missing && !fin.missing;
    const totalScore = Number(((assmt.value ?? 0) + (quiz.value ?? 0) + (med.value ?? 0) + (fin.value ?? 0)).toFixed(2));
    const percentage = Number(totalScore.toFixed(1));
    const gradeLetter = computeEthiopianGradeLetter(percentage, complete);
    const resultStatus: SmartScoreBoxEntry['resultStatus'] = !complete ? 'Incomplete' : percentage >= 50 ? 'Pass' : 'Fail';
    const nextLocked = Boolean(req.body?.reopen ? false : existing.locked && req.user!.role === 'national_admin');

    list[idx] = {
      ...existing,
      assessmentScore: assmt.value,
      quizScore: quiz.value,
      medScore: med.value,
      finalScore: fin.value,
      totalScore,
      percentage,
      gradeLetter,
      resultStatus,
      validationIndicator: nextLocked ? 'blue' : complete ? 'green' : 'yellow',
      approvalState: nextLocked ? 'approved' : 'saved',
      locked: nextLocked,
      updatedBy: req.user!.name,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    db.smartScoreBoxes = list;

    db.markChangeHistory = [
      {
        id: makeId('mch'),
        markId: existing.id,
        schoolId: existing.schoolId,
        studentId: existing.studentId,
        studentName: existing.studentName,
        subjectId: existing.subjectId,
        subjectName: existing.subjectName,
        academicYear: existing.academicYear,
        term: existing.term,
        assessment: 'Smart Mark Box Correction',
        previousScore: existing.totalScore,
        newScore: totalScore,
        maxScore: 100,
        submissionStatus: nextLocked ? 'approved' : 'draft',
        changedBy: req.user!.name,
        changedByRole: req.user!.role,
        changedAt: new Date().toISOString(),
        reason,
      },
      ...(db.markChangeHistory || []),
    ];

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'infinity.smart_mark_corrected',
      'smart_score_box',
      existing.id,
      `${existing.studentName}: ${existing.totalScore} -> ${totalScore} (${reason})`,
      existing.schoolId,
    );
    writeDb(db);
    res.json({ smartScoreBox: list[idx] });
  },
);

// =========================================================================
// 4. UNIVERSAL ACADEMIC PERFORMANCE & ADVANCED INTELLIGENCE ENGINE
// =========================================================================

uemsInfinityRouter.get('/infinity/analytics/overview', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const boxes = (db.smartScoreBoxes || []).filter((b) => canManageSchool(req, b.schoolId));
  const completeBoxes = boxes.filter((b) => b.resultStatus !== 'Incomplete');
  const scores = completeBoxes.map((b) => b.percentage);
  const highestScore = scores.length ? Math.max(...scores) : 0;
  const lowestScore = scores.length ? Math.min(...scores) : 0;
  const classAverage = scores.length
    ? Number((scores.reduce((acc, s) => acc + s, 0) / scores.length).toFixed(1))
    : 0;
  const passCount = completeBoxes.filter((b) => b.percentage >= 50).length;
  const failCount = completeBoxes.filter((b) => b.percentage < 50).length;
  const passRate = completeBoxes.length ? Number(((passCount / completeBoxes.length) * 100).toFixed(1)) : 0;

  const subjectMap = new Map<string, { subjectName: string; scores: number[]; passes: number }>();
  for (const b of completeBoxes) {
    const entry = subjectMap.get(b.subjectName) || { subjectName: b.subjectName, scores: [], passes: 0 };
    entry.scores.push(b.percentage);
    if (b.percentage >= 50) entry.passes += 1;
    subjectMap.set(b.subjectName, entry);
  }
  const subjectReports = Array.from(subjectMap.values()).map((s) => ({
    subjectName: s.subjectName,
    count: s.scores.length,
    highest: Math.max(...s.scores),
    lowest: Math.min(...s.scores),
    average: Number((s.scores.reduce((a, b) => a + b, 0) / s.scores.length).toFixed(1)),
    passRate: Number(((s.passes / s.scores.length) * 100).toFixed(1)),
  }));

  const schoolComparisons = db.schools.map((sch) => {
    const schMarks = db.marks.filter((m) => m.schoolId === sch.id && m.maxScore > 0);
    const avgPct = schMarks.length
      ? Number(((schMarks.reduce((acc, m) => acc + (m.score / m.maxScore) * 100, 0) / schMarks.length)).toFixed(1))
      : 0;
    const stuCount = db.students.filter((st) => st.schoolId === sch.id).length;
    return {
      schoolId: sch.id,
      schoolCode: sch.schoolCode,
      schoolName: sch.name,
      region: sch.region,
      studentCount: stuCount,
      averagePercent: avgPct,
    };
  });

  const teacherReports = (db.universalEmployees || [])
    .filter((e) => canManageSchool(req, e.schoolId))
    .map((e) => ({
      employeeId: e.employeeId,
      fullName: e.fullName,
      department: e.department,
      institutionName: e.institutionName,
      assignedClassCount: e.assignedClasses.length,
      linkedStudentCount: e.linkedStudentIds.length,
      accountStatus: e.accountStatus,
    }));

  res.json({
    summary: {
      totalEvaluated: completeBoxes.length,
      incompleteCount: boxes.length - completeBoxes.length,
      highestScore,
      lowestScore,
      classAverage,
      passCount,
      failCount,
      passRate,
    },
    subjectReports,
    schoolComparisons,
    teacherReports,
  });
});

uemsInfinityRouter.get('/infinity/intelligence/insights', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const insights: IntelligenceInsight[] = [];

  // 1. Detect duplicate student name/phone candidates
  const nameGroups = new Map<string, typeof db.students>();
  for (const st of db.students) {
    if (!canManageSchool(req, st.schoolId)) continue;
    const key = st.fullName.trim().toLowerCase();
    nameGroups.set(key, [...(nameGroups.get(key) || []), st]);
  }
  for (const [, group] of nameGroups.entries()) {
    if (group.length > 1) {
      insights.push({
        id: `ins-dup-${group[0].id}`,
        category: 'duplicate_student',
        severity: 'high',
        title: `Possible Duplicate Student Name (${group[0].fullName})`,
        detail: `${group.length} records share "${group[0].fullName}" (${group.map((g) => g.studentCode).join(', ')}).`,
        recommendation: 'Review guardian National ID/birth documentation and merge or mark twin exception via Identity Appeals.',
        entityId: group[0].id,
        entityLabel: group[0].studentCode,
        humanDecisionRequired: true,
      });
    }
  }

  // 2. Identify missing / incomplete examination marks
  const incompleteBoxes = (db.smartScoreBoxes || []).filter(
    (b) => canManageSchool(req, b.schoolId) && b.validationIndicator === 'yellow',
  );
  if (incompleteBoxes.length > 0) {
    insights.push({
      id: 'ins-missing-marks',
      category: 'missing_marks',
      severity: 'warning',
      title: `${incompleteBoxes.length} Incomplete Examination Score Box(es)`,
      detail: `Students pending final or CA entries: ${incompleteBoxes.slice(0, 3).map((b) => `${b.studentName} (${b.subjectName})`).join(', ')}.`,
      recommendation: 'Notify subject teachers to complete missing component scores before final director approval.',
      humanDecisionRequired: true,
    });
  }

  // 3. Unusual score jumps (>= 25 pts delta in MarkChangeHistory)
  const jumps = (db.markChangeHistory || []).filter(
    (h) => h.previousScore !== null && Math.abs(h.newScore - h.previousScore) >= 25,
  );
  for (const j of jumps.slice(0, 3)) {
    insights.push({
      id: `ins-jump-${j.id}`,
      category: 'unusual_score_change',
      severity: 'high',
      title: `Large Score Revision Detected (${j.studentName})`,
      detail: `${j.subjectName} moved from ${j.previousScore} to ${j.newScore} (modified by ${j.changedBy}).`,
      recommendation: 'Exam Officer or Director verification recommended to confirm paper remarking script.',
      entityId: j.studentId,
      entityLabel: j.studentName,
      humanDecisionRequired: true,
    });
  }

  // 4. Attendance irregularities & learning difficulty predictions
  for (const stu of db.students) {
    if (!canManageSchool(req, stu.schoolId)) continue;
    const stuAtt = db.attendance.filter((a) => a.studentId === stu.id);
    const absences = stuAtt.filter((a) => a.status === 'Absent' || a.status === 'Late').length;
    const stuMarks = db.marks.filter((m) => m.studentId === stu.id && m.maxScore > 0);
    const avg = stuMarks.length
      ? stuMarks.reduce((a, m) => a + (m.score / m.maxScore) * 100, 0) / stuMarks.length
      : null;

    if (absences >= 2) {
      insights.push({
        id: `ins-att-${stu.id}`,
        category: 'attendance_irregularity',
        severity: 'warning',
        title: `Attendance Irregularity (${stu.fullName})`,
        detail: `${absences} recorded absence/late event(s) in recent attendance registers.`,
        recommendation: 'Schedule parent/guardian counseling check-in through Parent Communication.',
        entityId: stu.id,
        entityLabel: stu.studentCode,
        humanDecisionRequired: true,
      });
    }
    if (avg !== null && avg < 55) {
      insights.push({
        id: `ins-learn-${stu.id}`,
        category: 'learning_difficulty_prediction',
        severity: 'high',
        title: `Academic Support Advisory (${stu.fullName})`,
        detail: `Current average stands at ${avg.toFixed(1)}% across ${stuMarks.length} recorded evaluation(s).`,
        recommendation: 'Assign peer-tutoring sessions and targeted formative revision guides.',
        entityId: stu.id,
        entityLabel: stu.studentCode,
        humanDecisionRequired: true,
      });
    }
  }

  res.json({
    advisoryNotice: 'Intelligence insights support human educators and administrators and never execute automatic grading or disciplinary actions.',
    insights: insights.slice(0, 20),
  });
});

// =========================================================================
// 5. SUPER ADMINISTRATOR APPROVAL QUEUE
// =========================================================================

uemsInfinityRouter.get(
  '/infinity/approvals',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director'),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({ approvals: db.infinityApprovals || [] });
  },
);

uemsInfinityRouter.post(
  '/infinity/approvals/:id/decision',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.infinityApprovals || [];
    const idx = list.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Approval request not found.' });
      return;
    }
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const note = sanitizeText(req.body?.note, 220) || `Super Admin ${decision}`;
    const target = list[idx];
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    list[idx] = {
      ...target,
      status: decision,
      decisionNote: note,
      reviewedBy: req.user!.name,
      reviewedAt: nowIso,
    };
    db.infinityApprovals = list;

    if (target.entityType === 'institution') {
      db.nationalInstitutions = (db.nationalInstitutions || []).map((inst) =>
        inst.id === target.entityId
          ? {
              ...inst,
              approvalStatus: decision === 'approved' ? 'approved' : 'rejected',
              approvedBy: req.user!.name,
              updatedAt: today,
            }
          : inst,
      );
      const matchedInst = (db.nationalInstitutions || []).find((i) => i.id === target.entityId);
      if (matchedInst?.schoolId && decision === 'approved') {
        db.schools = db.schools.map((sch) =>
          sch.id === matchedInst.schoolId ? { ...sch, status: 'active' } : sch,
        );
      }
    } else if (target.entityType === 'territorial_unit') {
      db.territorialUnits = (db.territorialUnits || []).map((u) =>
        u.id === target.entityId
          ? { ...u, status: decision === 'approved' ? 'active' : 'inactive', approvedBy: req.user!.name }
          : u,
      );
    } else if (target.entityType === 'employee') {
      db.universalEmployees = (db.universalEmployees || []).map((e) =>
        e.id === target.entityId
          ? {
              ...e,
              accountStatus: decision === 'approved' ? 'active' : 'disabled',
              approvedBy: req.user!.name,
              approvedAt: today,
              updatedAt: today,
            }
          : e,
      );
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `infinity.approval_${decision}`,
      target.entityType,
      target.entityId,
      `${target.entityLabel}: ${note}`,
    );
    writeDb(db);
    res.json({ approval: list[idx] });
  },
);
