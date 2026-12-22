import { moduleCatalog } from './modules.js';
import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';

const app = express();
const port = Number(process.env.PORT || 8080);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
const jwtSecret = process.env.JWT_SECRET;
const superAdminEmail = String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();

function effectiveRole(user) {
  return superAdminEmail && String(user.email || '').trim().toLowerCase() === superAdminEmail
    ? 'admin'
    : user.role;
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: (process.env.CORS_ORIGIN || '').split(',').filter(Boolean) }));
app.use(express.json({ limit: '32kb' }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many authentication attempts. Try again later.' } });
app.use('/api/auth', authLimiter);

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'ETHIOPIA SMART NATIONS X API', database: 'connected' });
  } catch {
    res.status(503).json({ ok: false, service: 'ETHIOPIA SMART NATIONS X API', database: 'unavailable' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password, language = 'om' } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.length > 100 ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      typeof password !== 'string' || password.length < 12 || password.length > 128 ||
      !['om', 'am', 'en'].includes(language)) {
    return res.status(400).json({ error: 'Provide a valid name, email, password (12+ characters), and language.' });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash, language) VALUES ($1, lower($2), $3, $4) RETURNING id, name, email, language, created_at',
      [name.trim(), email, hash, language]
    );
    res.status(201).json({ user: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'An account with this email already exists.' });
    res.status(500).json({ error: 'Unable to create account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Email and password are required.' });
  try {
    const result = await pool.query('SELECT id, name, email, password_hash, role, language FROM users WHERE email = lower($1)', [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Invalid email or password.' });
    if (!jwtSecret || jwtSecret.length < 32) return res.status(503).json({ error: 'Authentication is not configured by the operator.' });
    const role = effectiveRole(user);
    const token = jwt.sign({ sub: user.id, role }, jwtSecret, { expiresIn: '2h', issuer: 'esnx-api', audience: 'esnx-client' });
    res.json({ token, expiresIn: 7200, user: { id: user.id, name: user.name, email: user.email, role, isSuperAdmin: role === 'admin' && superAdminEmail === String(user.email).trim().toLowerCase(), language: user.language } });
  } catch {
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || !jwtSecret || jwtSecret.length < 32) return res.status(401).json({ error: 'Authentication required.' });
  try {
    req.auth = jwt.verify(token, jwtSecret, { issuer: 'esnx-api', audience: 'esnx-client' });
    next();
  } catch {
    res.status(401).json({ error: 'Session is invalid or expired.' });
  }
}

app.get('/api/me', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT id, name, email, role, language, created_at FROM users WHERE id = $1', [req.auth.sub]);
  if (!result.rowCount) return res.status(404).json({ error: 'Account not found.' });
  const user = result.rows[0];
  const role = effectiveRole(user);
  res.json({ user: { ...user, role, isSuperAdmin: role === 'admin' && superAdminEmail === String(user.email).trim().toLowerCase() } });
});

app.get('/api/modules', (req, res) => {
  const group = typeof req.query.group === 'string' ? req.query.group : null;
  if (group && !['national', 'system', 'uems'].includes(group)) {
    return res.status(400).json({ error: 'Unsupported module group.' });
  }
  const modules = group ? moduleCatalog.filter(item => item.group === group) : moduleCatalog;
  res.json({
    total: modules.length,
    groups: [
      { id: 'national', name: 'Dameewwan Biyyaalessaa A–Z', total: 28 },
      { id: 'system', name: 'Bulchiinsa Sirnaa', total: 22 },
      { id: 'uems', name: 'Meeshaalee Barnootaa UEMS X', total: 23 }
    ],
    modules
  });
});


// Parent portal: only administrator-approved guardian/student links are visible.
app.get('/api/parent/dashboard', requireAuth, async (req, res) => {
  try {
    const linked = await pool.query(
      `SELECT s.id, s.student_code, s.full_name, s.grade, s.class_name, s.status,
              i.name AS institution_name, sg.relationship
       FROM student_guardians sg
       JOIN students s ON s.id=sg.student_id
       LEFT JOIN institutions i ON i.id=s.institution_id
       WHERE sg.guardian_user_id=$1 AND sg.status='approved'
       ORDER BY s.full_name`,
      [req.auth.sub]
    );
    const studentIds = linked.rows.map(student => student.id);
    if (!studentIds.length) return res.json({ students: [], attendance: [], grades: [], conduct: [] });
    const [attendance, grades, conduct] = await Promise.all([
      pool.query(
        `SELECT student_id, attendance_date, session, status, note
         FROM attendance_records WHERE student_id=ANY($1::uuid[])
         ORDER BY attendance_date DESC LIMIT 300`, [studentIds]
      ),
      pool.query(
        `SELECT sc.student_id, a.subject, a.title, a.term, a.academic_year,
                sc.score, a.max_score,
                round((sc.score / a.max_score) * 100, 2) AS percentage
         FROM assessment_scores sc
         JOIN assessments a ON a.id=sc.assessment_id
         WHERE sc.student_id=ANY($1::uuid[])
         ORDER BY a.academic_year DESC, a.assessment_date DESC NULLS LAST
         LIMIT 500`, [studentIds]
      ),
      pool.query(
        `SELECT student_id, academic_year, term, record_type, category, description, event_date, source, created_at
         FROM student_conduct_records WHERE student_id=ANY($1::uuid[]) AND review_status='approved'
         ORDER BY academic_year DESC, event_date DESC, created_at DESC LIMIT 500`, [studentIds]
      )
    ]);
    res.json({ students: linked.rows, attendance: attendance.rows, grades: grades.rows, conduct: conduct.rows });
  } catch {
    res.status(500).json({ error: 'Unable to load the parent dashboard.' });
  }
});

function requireUemsAdmin(req, res, next) {
  if (!['admin', 'moderator', 'director'].includes(req.auth?.role)) {
    return res.status(403).json({ error: 'UEMS administrator permission required.' });
  }
  next();
}

app.post('/api/uems/guardians/link', requireAuth, requireUemsAdmin, async (req, res) => {
  const { parentEmail, studentId, relationship = 'parent' } = req.body ?? {};
  if (typeof parentEmail !== 'string' || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(parentEmail) ||
      typeof studentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(studentId) ||
      typeof relationship !== 'string' || relationship.trim().length < 2 || relationship.length > 40) {
    return res.status(400).json({ error: 'Provide a valid parent email, student ID and relationship.' });
  }
  try {
    const guardian = await pool.query('SELECT id FROM users WHERE email=lower($1)', [parentEmail.trim()]);
    if (!guardian.rowCount) return res.status(404).json({ error: 'Parent account not found. Ask the parent to create an account first.' });
    const student = await pool.query('SELECT id FROM students WHERE id=$1', [studentId]);
    if (!student.rowCount) return res.status(404).json({ error: 'Student not found.' });
    const result = await pool.query(
      `INSERT INTO student_guardians (guardian_user_id, student_id, relationship, status, approved_by)
       VALUES ($1,$2,$3,'approved',$4)
       ON CONFLICT (guardian_user_id, student_id)
       DO UPDATE SET relationship=EXCLUDED.relationship, status='approved', approved_by=EXCLUDED.approved_by, updated_at=now()
       RETURNING guardian_user_id, student_id, relationship, status`,
      [guardian.rows[0].id, studentId, relationship.trim(), req.auth.sub]
    );
    await pool.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_guardian_link_approved', JSON.stringify({ guardianUserId: guardian.rows[0].id, studentId })]
    );
    res.status(201).json({ link: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to link parent and student.' });
  }
});

// Student conduct: verified records are visible to approved guardians and school administrators.
app.post('/api/uems/conduct', requireAuth, requireUemsAdmin, async (req, res) => {
  const { studentId, academicYear, term, recordType, category, description, eventDate } = req.body ?? {};
  if (typeof studentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(studentId) ||
      typeof academicYear !== 'string' || academicYear.trim().length < 2 || academicYear.length > 20 ||
      typeof term !== 'string' || term.trim().length < 1 || term.length > 30 ||
      !['positive','concern'].includes(recordType) ||
      typeof category !== 'string' || category.trim().length < 2 || category.length > 80 ||
      typeof description !== 'string' || description.trim().length < 5 || description.length > 1200 ||
      (eventDate !== undefined && eventDate !== null && (typeof eventDate !== 'string' || !isValidIsoDate(eventDate)))) {
    return res.status(400).json({ error: 'Provide valid student, academic year, term, conduct type, category and factual description.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const student = await client.query('SELECT id FROM students WHERE id=$1 FOR KEY SHARE', [studentId]);
    if (!student.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Student not found.' });
    }

    const result = await client.query(
      `INSERT INTO student_conduct_records
       (student_id, academic_year, term, record_type, category, description, event_date, source, recorded_by, review_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'staff',$8,'approved')
       RETURNING id, student_id, academic_year, term, record_type, category, description, event_date, source, created_at, review_status`,
      [studentId, academicYear.trim(), term.trim(), recordType, category.trim(), description.trim(), eventDate || null, req.auth.sub]
    );

    if (recordType === 'concern') {
      await client.query(
        `DELETE FROM student_conduct_records
         WHERE student_id=$1 AND academic_year=$2 AND term=$3
           AND record_type='positive' AND source='system'`,
        [studentId, academicYear.trim(), term.trim()]
      );
    }

    await client.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_student_conduct_recorded', JSON.stringify({ studentId, academicYear, term, recordType, category })]
    );
    await client.query('COMMIT');
    res.status(201).json({ record: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23503') return res.status(400).json({ error: 'Student or recording account reference is invalid.' });
    res.status(500).json({ error: 'Unable to save student conduct record.' });
  } finally {
    client.release();
  }
});

app.patch('/api/uems/conduct/:id/review', requireAuth, requireUemsAdmin, async (req, res) => {
  const { decision, note = '' } = req.body ?? {};
  if (!['approved','rejected'].includes(decision) ||
      typeof note !== 'string' || note.length > 800) {
    return res.status(400).json({ error: 'Choose approved or rejected and provide an optional note under 800 characters.' });
  }
  try {
    const result = await pool.query(
      `UPDATE student_conduct_records
       SET review_status=$1, reviewed_by=$2, reviewed_at=now(), review_note=$3
       WHERE id=$4 AND source='staff' AND review_status='pending'
       RETURNING id, student_id, academic_year, term, record_type, review_status, review_note`,
      [decision, req.auth.sub, note.trim(), req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Pending staff conduct record not found.' });
    await pool.query(
      'INSERT INTO audit_events (actor_user_id,event_type,details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_conduct_reviewed', JSON.stringify({ recordId: req.params.id, decision })]
    );
    res.json({ record: result.rows[0] });
  } catch { res.status(500).json({ error: 'Unable to review conduct record.' }); }
});

app.get('/api/uems/conduct', requireAuth, requireUemsAdmin, async (req, res) => {
  const institutionId = typeof req.query.institutionId === 'string' ? req.query.institutionId : null;
  try {
    const result = await pool.query(
      `SELECT c.id, c.student_id, s.student_code, s.full_name, s.grade, s.class_name,
              c.academic_year, c.term, c.record_type, c.category, c.description,
              c.event_date, c.source, c.created_at, c.review_status, u.name AS recorded_by_name
       FROM student_conduct_records c JOIN students s ON s.id=c.student_id
       LEFT JOIN users u ON u.id=c.recorded_by
       WHERE ($1::uuid IS NULL OR s.institution_id=$1)
       ORDER BY c.review_status, c.academic_year DESC, c.event_date DESC NULLS LAST, s.full_name LIMIT 1000`,
      [institutionId]
    );
    res.json({ records: result.rows, total: result.rowCount });
  } catch {
    res.status(500).json({ error: 'Unable to load student conduct records.' });
  }
});

// Build a term report card and add a transparent system note only when no concern is recorded.
app.get('/api/uems/report-card/:studentId', requireAuth, requireUemsAdmin, async (req, res) => {
  const { academicYear, term } = req.query;
  if (!/^[0-9a-f-]{36}$/i.test(req.params.studentId) ||
      typeof academicYear !== 'string' || academicYear.length < 2 || academicYear.length > 20 ||
      typeof term !== 'string' || term.length < 1 || term.length > 30) {
    return res.status(400).json({ error: 'Student ID, academic year and term are required.' });
  }
  try {
    const student = await pool.query(
      `SELECT s.id, s.student_code, s.full_name, s.grade, s.class_name, i.name AS institution_name
       FROM students s LEFT JOIN institutions i ON i.id=s.institution_id WHERE s.id=$1`,
      [req.params.studentId]
    );
    if (!student.rowCount) return res.status(404).json({ error: 'Student not found.' });
    await pool.query(
      `INSERT INTO student_conduct_records
       (student_id, academic_year, term, record_type, category, description, source)
       SELECT $1,$2,$3,'positive','conduct_status',
              'No negative conduct incident has been recorded for this term.',
              'system'
       WHERE NOT EXISTS (
         SELECT 1 FROM student_conduct_records
         WHERE student_id=$1 AND academic_year=$2 AND term=$3 AND record_type='concern'
       )
       ON CONFLICT DO NOTHING`,
      [req.params.studentId, academicYear, term]
    );
    const [grades, conduct] = await Promise.all([
      pool.query(
        `SELECT a.subject, a.title, a.term, a.academic_year, sc.score, a.max_score,
                round((sc.score/a.max_score)*100,2) AS percentage
         FROM assessment_scores sc JOIN assessments a ON a.id=sc.assessment_id
         WHERE sc.student_id=$1 AND a.academic_year=$2 AND a.term=$3
         ORDER BY a.subject, a.title`,
        [req.params.studentId, academicYear, term]
      ),
      pool.query(
        `SELECT record_type, category, description, event_date, source, created_at
         FROM student_conduct_records
         WHERE student_id=$1 AND academic_year=$2 AND term=$3 AND review_status='approved'
         ORDER BY event_date DESC NULLS LAST, created_at DESC`,
        [req.params.studentId, academicYear, term]
      )
    ]);
    res.json({ student: student.rows[0], academicYear, term, grades: grades.rows, conduct: conduct.rows });
  } catch {
    res.status(500).json({ error: 'Unable to build student report card.' });
  }
});

// Admin-managed per-student access for teachers and other approved school staff.
app.get('/api/uems/conduct-access', requireAuth, requireUemsAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT a.id, a.user_id, u.name AS staff_name, u.email, s.id AS student_id,
              s.student_code, s.full_name AS student_name, a.granted_at
       FROM student_conduct_access a
       JOIN users u ON u.id=a.user_id JOIN students s ON s.id=a.student_id
       WHERE s.institution_id=$1 ORDER BY s.full_name, u.name LIMIT 1000`,
      [req.query.institutionId]
    );
    res.json({ access: result.rows, total: result.rowCount });
  } catch { res.status(500).json({ error: 'Unable to load approved staff access.' }); }
});

app.post('/api/uems/conduct-access', requireAuth, requireUemsAdmin, async (req, res) => {
  const { email, studentId } = req.body ?? {};
  if (typeof email !== 'string' || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
      typeof studentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(studentId)) {
    return res.status(400).json({ error: 'Provide a valid staff email and student ID.' });
  }
  try {
    const [staff, student] = await Promise.all([
      pool.query('SELECT id, name, email FROM users WHERE email=lower($1)', [email.trim()]),
      pool.query('SELECT id, institution_id FROM students WHERE id=$1', [studentId])
    ]);
    if (!staff.rowCount) return res.status(404).json({ error: 'Staff account not found. The staff member must register first.' });
    if (!student.rowCount) return res.status(404).json({ error: 'Student not found.' });
    const result = await pool.query(
      `INSERT INTO student_conduct_access (user_id, student_id, granted_by)
       VALUES ($1,$2,$3) ON CONFLICT (user_id, student_id)
       DO UPDATE SET granted_by=EXCLUDED.granted_by, granted_at=now()
       RETURNING id, user_id, student_id, granted_at`,
      [staff.rows[0].id, studentId, req.auth.sub]
    );
    await pool.query(
      'INSERT INTO audit_events (actor_user_id,event_type,details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_conduct_access_granted', JSON.stringify({ userId: staff.rows[0].id, studentId })]
    );
    res.status(201).json({ access: result.rows[0], staff: staff.rows[0] });
  } catch { res.status(500).json({ error: 'Unable to grant staff access.' }); }
});

app.delete('/api/uems/conduct-access/:id', requireAuth, requireUemsAdmin, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM student_conduct_access WHERE id=$1 RETURNING id, user_id, student_id', [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Access grant not found.' });
    await pool.query(
      'INSERT INTO audit_events (actor_user_id,event_type,details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_conduct_access_revoked', JSON.stringify(result.rows[0])]
    );
    res.json({ revoked: true });
  } catch { res.status(500).json({ error: 'Unable to revoke staff access.' }); }
});

app.get('/api/teacher/conduct-students', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT s.id, s.student_code, s.full_name, s.grade, s.class_name,
              i.name AS institution_name
       FROM student_conduct_access a JOIN students s ON s.id=a.student_id
       LEFT JOIN institutions i ON i.id=s.institution_id
       WHERE a.user_id=$1 AND s.status='active'
       ORDER BY s.grade, s.class_name, s.full_name LIMIT 500`,
      [req.auth.sub]
    );
    res.json({ students: result.rows, total: result.rowCount });
  } catch { res.status(500).json({ error: 'Unable to load students assigned to this account.' }); }
});

app.post('/api/teacher/conduct', requireAuth, async (req, res) => {
  const { studentId, academicYear, term, recordType, category, description, eventDate } = req.body ?? {};
  if (typeof studentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(studentId) ||
      typeof academicYear !== 'string' || academicYear.trim().length < 2 || academicYear.length > 20 ||
      typeof term !== 'string' || term.trim().length < 1 || term.length > 30 ||
      !['positive','concern'].includes(recordType) ||
      typeof category !== 'string' || category.trim().length < 2 || category.length > 80 ||
      typeof description !== 'string' || description.trim().length < 5 || description.length > 1200 ||
      (eventDate && (typeof eventDate !== 'string' || !isValidIsoDate(eventDate)))) {
    return res.status(400).json({ error: 'Complete all required conduct fields with a factual description.' });
  }
  try {
    const allowed = await pool.query(
      'SELECT 1 FROM student_conduct_access WHERE user_id=$1 AND student_id=$2',
      [req.auth.sub, studentId]
    );
    if (!allowed.rowCount) return res.status(403).json({ error: 'Admin has not granted this account access to this student.' });
    const result = await pool.query(
      `INSERT INTO student_conduct_records
       (student_id, academic_year, term, record_type, category, description, event_date, source, recorded_by, review_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'staff',$8,'pending')
       RETURNING id, student_id, academic_year, term, record_type, category, description, event_date, source, created_at, review_status`,
      [studentId, academicYear.trim(), term.trim(), recordType, category.trim(), description.trim(), eventDate || null, req.auth.sub]
    );
    if (recordType === 'concern') {
      await pool.query(
        `DELETE FROM student_conduct_records
         WHERE student_id=$1 AND academic_year=$2 AND term=$3
           AND record_type='positive' AND source='system'`,
        [studentId, academicYear.trim(), term.trim()]
      );
    }
    await pool.query(
      'INSERT INTO audit_events (actor_user_id,event_type,details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_teacher_conduct_recorded', JSON.stringify({ studentId, academicYear, term, recordType, category })]
    );
    res.status(201).json({ record: result.rows[0] });
  } catch { res.status(500).json({ error: 'Unable to save teacher conduct entry.' }); }
});

app.get('/api/uems/institutions', requireAuth, requireUemsAdmin, async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, institution_code, name, region, city, institution_type, status, created_at FROM institutions ORDER BY name LIMIT 500'
    );
    res.json({ institutions: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to load institutions.' });
  }
});

app.post('/api/uems/institutions', requireAuth, requireUemsAdmin, async (req, res) => {
  const { code, name, region = null, city = null, type = 'school' } = req.body ?? {};
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{2,40}$/.test(code) ||
      typeof name !== 'string' || name.trim().length < 2 || name.length > 180 ||
      !['school', 'college', 'university', 'training_center', 'office'].includes(type) ||
      (region !== null && (typeof region !== 'string' || region.length > 100)) ||
      (city !== null && (typeof city !== 'string' || city.length > 100))) {
    return res.status(400).json({ error: 'Provide a valid institution code, name, type, region and city.' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO institutions (institution_code, name, region, city, institution_type) VALUES ($1,$2,$3,$4,$5) RETURNING id, institution_code, name, region, city, institution_type, status, created_at',
      [code.trim(), name.trim(), region?.trim() || null, city?.trim() || null, type]
    );
    await pool.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_institution_created', JSON.stringify({ institutionId: result.rows[0].id, code })]
    );
    res.status(201).json({ institution: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Institution code already exists.' });
    res.status(500).json({ error: 'Unable to create institution.' });
  }
});

app.get('/api/uems/students', requireAuth, requireUemsAdmin, async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const institutionId = typeof req.query.institutionId === 'string' ? req.query.institutionId : null;
  try {
    const result = await pool.query(
      `SELECT s.id, s.student_code, s.full_name, s.institution_id,
              i.name AS institution_name, s.grade, s.class_name,
              s.guardian_name, s.guardian_phone, s.status, s.created_at
       FROM students s LEFT JOIN institutions i ON i.id = s.institution_id
       WHERE ($1::text = '' OR s.full_name ILIKE '%' || $1 || '%' OR s.student_code ILIKE '%' || $1 || '%')
         AND ($2::uuid IS NULL OR s.institution_id = $2)
       ORDER BY s.created_at DESC LIMIT 500`,
      [search, institutionId]
    );
    res.json({ students: result.rows, total: result.rowCount });
  } catch {
    res.status(500).json({ error: 'Unable to load student registry.' });
  }
});

app.post('/api/uems/students', requireAuth, requireUemsAdmin, async (req, res) => {
  const { studentCode, fullName, institutionId = null, grade = null, className = null, guardianName = null, guardianPhone = null } = req.body ?? {};
  if (typeof studentCode !== 'string' || !/^[A-Za-z0-9_-]{2,40}$/.test(studentCode) ||
      typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 180 ||
      (institutionId !== null && (typeof institutionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(institutionId))) ||
      (grade !== null && (typeof grade !== 'string' || grade.length > 30)) ||
      (className !== null && (typeof className !== 'string' || className.length > 80)) ||
      (guardianName !== null && (typeof guardianName !== 'string' || guardianName.length > 160)) ||
      (guardianPhone !== null && (typeof guardianPhone !== 'string' || guardianPhone.length > 40))) {
    return res.status(400).json({ error: 'Provide valid student code, full name and optional school/class/guardian details.' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO students (student_code, full_name, institution_id, grade, class_name, guardian_name, guardian_phone, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, student_code, full_name, institution_id, grade, class_name, guardian_name, guardian_phone, status, created_at`,
      [studentCode.trim(), fullName.trim(), institutionId, grade?.trim() || null, className?.trim() || null, guardianName?.trim() || null, guardianPhone?.trim() || null, req.auth.sub]
    );
    await pool.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_student_created', JSON.stringify({ studentId: result.rows[0].id, studentCode })]
    );
    res.status(201).json({ student: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Student code already exists.' });
    if (error.code === '23503') return res.status(400).json({ error: 'Selected institution does not exist.' });
    res.status(500).json({ error: 'Unable to register student.' });
  }
});

app.patch('/api/uems/students/:id/status', requireAuth, requireUemsAdmin, async (req, res) => {
  const { status } = req.body ?? {};
  if (!['active', 'transferred', 'graduated', 'inactive'].includes(status)) {
    return res.status(400).json({ error: 'Unsupported student status.' });
  }
  try {
    const result = await pool.query(
      'UPDATE students SET status=$1, updated_at=now() WHERE id=$2 RETURNING id, student_code, full_name, status, updated_at',
      [status, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Student not found.' });
    await pool.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_student_status_changed', JSON.stringify({ studentId: req.params.id, status })]
    );
    res.json({ student: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to update student status.' });
  }
});


app.post('/api/uems/attendance/bulk', requireAuth, requireUemsAdmin, async (req, res) => {
  const { attendanceDate, session = 'daily', records } = req.body ?? {};
  if (typeof attendanceDate !== 'string' || !isValidIsoDate(attendanceDate) ||
      typeof session !== 'string' || !/^[A-Za-z0-9_-]{2,30}$/.test(session) ||
      !Array.isArray(records) || records.length < 1 || records.length > 300) {
    return res.status(400).json({ error: 'Provide a valid date, session and 1–300 attendance records.' });
  }
  const allowedStatuses = new Set(['present', 'absent', 'late', 'excused']);
  const seen = new Set();
  for (const item of records) {
    if (!item || typeof item.studentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(item.studentId) ||
        !allowedStatuses.has(item.status) ||
        (item.note !== undefined && (typeof item.note !== 'string' || item.note.length > 500))) {
      return res.status(400).json({ error: 'Each record needs a valid studentId, status and optional short note.' });
    }
    if (seen.has(item.studentId)) return res.status(400).json({ error: 'A student may appear only once in one attendance batch.' });
    seen.add(item.studentId);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const saved = [];
    for (const item of records) {
      const result = await client.query(
        `INSERT INTO attendance_records (student_id, attendance_date, session, status, note, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (student_id, attendance_date, session)
         DO UPDATE SET status=EXCLUDED.status, note=EXCLUDED.note, recorded_by=EXCLUDED.recorded_by, updated_at=now()
         RETURNING id, student_id, attendance_date, session, status, note`,
        [item.studentId, attendanceDate, session, item.status, item.note?.trim() || null, req.auth.sub]
      );
      saved.push(result.rows[0]);
    }
    await client.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_attendance_batch_saved', JSON.stringify({ attendanceDate, session, count: saved.length })]
    );
    await client.query('COMMIT');
    res.status(201).json({ saved: saved.length, records: saved });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23503') return res.status(400).json({ error: 'One or more student IDs do not exist.' });
    res.status(500).json({ error: 'Unable to save attendance batch.' });
  } finally {
    client.release();
  }
});

app.get('/api/uems/attendance', requireAuth, requireUemsAdmin, async (req, res) => {
  const date = typeof req.query.date === 'string' ? req.query.date : null;
  const institutionId = typeof req.query.institutionId === 'string' ? req.query.institutionId : null;
  if (date && !isValidIsoDate(date)) return res.status(400).json({ error: 'Date must be a real calendar date in YYYY-MM-DD format.' });
  try {
    const result = await pool.query(
      `SELECT a.id, a.student_id, s.student_code, s.full_name, s.institution_id,
              i.name AS institution_name, a.attendance_date, a.session, a.status, a.note
       FROM attendance_records a
       JOIN students s ON s.id=a.student_id
       LEFT JOIN institutions i ON i.id=s.institution_id
       WHERE ($1::date IS NULL OR a.attendance_date=$1)
         AND ($2::uuid IS NULL OR s.institution_id=$2)
       ORDER BY a.attendance_date DESC, s.full_name LIMIT 1000`,
      [date, institutionId]
    );
    res.json({ records: result.rows, total: result.rowCount });
  } catch {
    res.status(500).json({ error: 'Unable to load attendance records.' });
  }
});


// UEMS Phase 2: teacher, class, assessment and gradebook services.
app.get('/api/uems/teachers', requireAuth, requireUemsAdmin, async (req, res) => {
  const institutionId = typeof req.query.institutionId === 'string' ? req.query.institutionId : null;
  try {
    const result = await pool.query(
      `SELECT t.id, t.employee_code, t.full_name, t.institution_id, i.name AS institution_name,
              t.phone, t.email, t.subject, t.status, t.created_at
       FROM teachers t JOIN institutions i ON i.id=t.institution_id
       WHERE ($1::uuid IS NULL OR t.institution_id=$1)
       ORDER BY t.full_name LIMIT 500`,
      [institutionId]
    );
    res.json({ teachers: result.rows, total: result.rowCount });
  } catch { res.status(500).json({ error: 'Unable to load teachers.' }); }
});

app.post('/api/uems/teachers', requireAuth, requireUemsAdmin, async (req, res) => {
  const { employeeCode, fullName, institutionId, phone = null, email = null, subject = null } = req.body ?? {};
  if (typeof employeeCode !== 'string' || !/^[A-Za-z0-9_-]{2,40}$/.test(employeeCode) ||
      typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 180 ||
      typeof institutionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(institutionId) ||
      (phone !== null && (typeof phone !== 'string' || phone.length > 40)) ||
      (email !== null && (typeof email !== 'string' || email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))) ||
      (subject !== null && (typeof subject !== 'string' || subject.length > 120))) {
    return res.status(400).json({ error: 'Provide valid employee code, name, institution and optional contact/subject details.' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO teachers (employee_code, full_name, institution_id, phone, email, subject)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING id, employee_code, full_name, institution_id, phone, email, subject, status, created_at`,
      [employeeCode.trim(), fullName.trim(), institutionId, phone?.trim() || null, email?.trim().toLowerCase() || null, subject?.trim() || null]
    );
    await pool.query('INSERT INTO audit_events (actor_user_id,event_type,details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_teacher_created', JSON.stringify({ teacherId: result.rows[0].id, employeeCode })]);
    res.status(201).json({ teacher: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Employee code already exists.' });
    if (error.code === '23503') return res.status(400).json({ error: 'Selected institution does not exist.' });
    res.status(500).json({ error: 'Unable to create teacher.' });
  }
});

app.get('/api/uems/classes', requireAuth, requireUemsAdmin, async (req, res) => {
  const institutionId = typeof req.query.institutionId === 'string' ? req.query.institutionId : null;
  const academicYear = typeof req.query.academicYear === 'string' ? req.query.academicYear : null;
  try {
    const result = await pool.query(
      `SELECT c.id, c.institution_id, i.name AS institution_name, c.grade, c.class_name,
              c.academic_year, c.homeroom_teacher_id, t.full_name AS teacher_name, c.created_at
       FROM class_groups c JOIN institutions i ON i.id=c.institution_id
       LEFT JOIN teachers t ON t.id=c.homeroom_teacher_id
       WHERE ($1::uuid IS NULL OR c.institution_id=$1)
         AND ($2::text IS NULL OR c.academic_year=$2)
       ORDER BY c.grade, c.class_name LIMIT 500`,
      [institutionId, academicYear]
    );
    res.json({ classes: result.rows, total: result.rowCount });
  } catch { res.status(500).json({ error: 'Unable to load classes.' }); }
});

app.post('/api/uems/classes', requireAuth, requireUemsAdmin, async (req, res) => {
  const { institutionId, grade, className, academicYear, homeroomTeacherId = null } = req.body ?? {};
  if (typeof institutionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(institutionId) ||
      typeof grade !== 'string' || !grade.trim() || grade.length > 30 ||
      typeof className !== 'string' || !className.trim() || className.length > 80 ||
      typeof academicYear !== 'string' || !/^[0-9]{4}([/-][0-9]{2,4})?$/.test(academicYear) ||
      (homeroomTeacherId !== null && (typeof homeroomTeacherId !== 'string' || !/^[0-9a-f-]{36}$/i.test(homeroomTeacherId)))) {
    return res.status(400).json({ error: 'Provide valid institution, grade, class name, academic year and optional teacher.' });
  }
  try {
    if (homeroomTeacherId) {
      const teacher = await pool.query('SELECT id FROM teachers WHERE id=$1 AND institution_id=$2 AND status=\'active\'', [homeroomTeacherId, institutionId]);
      if (!teacher.rowCount) return res.status(400).json({ error: 'Homeroom teacher must be active in the selected institution.' });
    }
    const result = await pool.query(
      `INSERT INTO class_groups (institution_id, grade, class_name, academic_year, homeroom_teacher_id)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, institution_id, grade, class_name, academic_year, homeroom_teacher_id, created_at`,
      [institutionId, grade.trim(), className.trim(), academicYear, homeroomTeacherId]
    );
    res.status(201).json({ class: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'This class already exists for that academic year.' });
    if (error.code === '23503') return res.status(400).json({ error: 'Institution or teacher does not exist.' });
    res.status(500).json({ error: 'Unable to create class.' });
  }
});

app.get('/api/uems/assessments', requireAuth, requireUemsAdmin, async (req, res) => {
  const institutionId = typeof req.query.institutionId === 'string' ? req.query.institutionId : null;
  try {
    const result = await pool.query(
      `SELECT a.id, a.institution_id, i.name AS institution_name, a.grade, a.class_name,
              a.subject, a.title, a.term, a.academic_year, a.max_score, a.assessment_date,
              count(s.id)::int AS scored_students
       FROM assessments a JOIN institutions i ON i.id=a.institution_id
       LEFT JOIN assessment_scores s ON s.assessment_id=a.id
       WHERE ($1::uuid IS NULL OR a.institution_id=$1)
       GROUP BY a.id, i.name ORDER BY a.created_at DESC LIMIT 500`,
      [institutionId]
    );
    res.json({ assessments: result.rows, total: result.rowCount });
  } catch { res.status(500).json({ error: 'Unable to load assessments.' }); }
});

app.post('/api/uems/assessments', requireAuth, requireUemsAdmin, async (req, res) => {
  const { institutionId, grade, className, subject, title, term, academicYear, maxScore, assessmentDate = null } = req.body ?? {};
  const scoreLimit = Number(maxScore);
  if (typeof institutionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(institutionId) ||
      ![grade, className, subject, title, term, academicYear].every(v => typeof v === 'string' && v.trim().length > 0) ||
      grade.length > 30 || className.length > 80 || subject.length > 120 || title.length > 160 ||
      term.length > 30 || !/^[0-9]{4}([/-][0-9]{2,4})?$/.test(academicYear) ||
      !Number.isFinite(scoreLimit) || scoreLimit <= 0 || scoreLimit > 10000 ||
      (assessmentDate !== null && !isValidIsoDate(assessmentDate))) {
    return res.status(400).json({ error: 'Check institution, class, subject, title, term, academic year, maximum score and date.' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO assessments (institution_id, grade, class_name, subject, title, term, academic_year, max_score, assessment_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, institution_id, grade, class_name, subject, title, term, academic_year, max_score, assessment_date`,
      [institutionId, grade.trim(), className.trim(), subject.trim(), title.trim(), term.trim(), academicYear, scoreLimit, assessmentDate, req.auth.sub]
    );
    res.status(201).json({ assessment: result.rows[0] });
  } catch (error) {
    if (error.code === '23503') return res.status(400).json({ error: 'Selected institution does not exist.' });
    res.status(500).json({ error: 'Unable to create assessment.' });
  }
});

app.post('/api/uems/assessments/:id/scores', requireAuth, requireUemsAdmin, async (req, res) => {
  const { records } = req.body ?? {};
  if (!Array.isArray(records) || records.length < 1 || records.length > 300) {
    return res.status(400).json({ error: 'Provide 1–300 student scores.' });
  }
  const seen = new Set();
  for (const item of records) {
    if (!item || typeof item.studentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(item.studentId) ||
        typeof item.score !== 'number' || !Number.isFinite(item.score) || item.score < 0) {
      return res.status(400).json({ error: 'Each score needs a valid student ID and non-negative numeric score.' });
    }
    if (seen.has(item.studentId)) return res.status(400).json({ error: 'A student may appear only once in a score batch.' });
    seen.add(item.studentId);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const assessment = await client.query('SELECT institution_id, grade, class_name, max_score FROM assessments WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!assessment.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Assessment not found.' }); }
    const a = assessment.rows[0];
    if (records.some(item => item.score > Number(a.max_score))) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'A score cannot exceed the assessment maximum.' });
    }
    const validStudents = await client.query(
      `SELECT id FROM students WHERE id = ANY($1::uuid[]) AND institution_id=$2
       AND grade=$3 AND class_name=$4 AND status='active'`,
      [records.map(item => item.studentId), a.institution_id, a.grade, a.class_name]
    );
    if (validStudents.rowCount !== records.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Every student must be active and belong to this assessment institution, grade and class.' });
    }
    const saved = [];
    for (const item of records) {
      const result = await client.query(
        `INSERT INTO assessment_scores (assessment_id, student_id, score, entered_by)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (assessment_id, student_id)
         DO UPDATE SET score=EXCLUDED.score, entered_by=EXCLUDED.entered_by, updated_at=now()
         RETURNING id, assessment_id, student_id, score`,
        [req.params.id, item.studentId, item.score, req.auth.sub]
      );
      saved.push(result.rows[0]);
    }
    await client.query('INSERT INTO audit_events (actor_user_id,event_type,details) VALUES ($1,$2,$3::jsonb)',
      [req.auth.sub, 'uems_assessment_scores_saved', JSON.stringify({ assessmentId: req.params.id, count: saved.length })]);
    await client.query('COMMIT');
    res.status(201).json({ saved: saved.length, scores: saved });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to save assessment scores.' });
  } finally { client.release(); }
});

app.get('/api/uems/assessments/:id/scores', requireAuth, requireUemsAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT sc.id, sc.student_id, s.student_code, s.full_name, sc.score, a.max_score,
              round((sc.score / a.max_score) * 100, 2) AS percentage
       FROM assessment_scores sc JOIN students s ON s.id=sc.student_id
       JOIN assessments a ON a.id=sc.assessment_id
       WHERE sc.assessment_id=$1 ORDER BY s.full_name LIMIT 1000`,
      [req.params.id]
    );
    res.json({ scores: result.rows, total: result.rowCount });
  } catch { res.status(500).json({ error: 'Unable to load gradebook.' }); }
});

const allowedModules = new Set(['business', 'employment', 'education', 'health', 'agriculture', 'government']);

app.post('/api/requests', requireAuth, async (req, res) => {
  const { moduleId, title, description } = req.body ?? {};
  if (!allowedModules.has(moduleId) || typeof title !== 'string' || title.trim().length < 3 ||
      title.length > 160 || typeof description !== 'string' || description.trim().length < 10 ||
      description.length > 5000) {
    return res.status(400).json({ error: 'Provide a valid module, title (3–160 characters), and description (10–5000 characters).' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO service_requests (user_id, module_id, title, description) VALUES ($1, $2, $3, $4) RETURNING id, module_id, title, description, status, created_at',
      [req.auth.sub, moduleId, title.trim(), description.trim()]
    );
    res.status(201).json({ request: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to submit service request.' });
  }
});

app.get('/api/requests', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.auth.role === 'admin' || req.auth.role === 'moderator';
    const result = isAdmin
      ? await pool.query('SELECT r.id, r.user_id, u.name AS user_name, r.module_id, r.title, r.description, r.status, r.created_at, r.updated_at FROM service_requests r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 200')
      : await pool.query('SELECT id, module_id, title, description, status, created_at, updated_at FROM service_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [req.auth.sub]);
    res.json({ requests: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to load service requests.' });
  }
});

app.patch('/api/requests/:id/review', requireAuth, async (req, res) => {
  if (req.auth.role !== 'admin' && req.auth.role !== 'moderator') {
    return res.status(403).json({ error: 'Administrator permission required.' });
  }
  const { status } = req.body ?? {};
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be approved or rejected.' });
  }
  try {
    const result = await pool.query(
      "UPDATE service_requests SET status = $1, reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $3 RETURNING id, module_id, title, status, reviewed_at",
      [status, req.auth.sub, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Service request not found.' });
    await pool.query(
      'INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1, $2, $3::jsonb)',
      [req.auth.sub, 'service_request_reviewed', JSON.stringify({ requestId: req.params.id, status })]
    );
    res.json({ request: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to review service request.' });
  }
});


const opportunityKinds = new Set(['business', 'job', 'training', 'education', 'agriculture']);

app.get('/api/opportunities', async (req, res) => {
  const kind = req.query.kind;
  if (kind && !opportunityKinds.has(kind)) return res.status(400).json({ error: 'Unsupported opportunity kind.' });
  try {
    const result = await pool.query(
      "SELECT id, kind, title, organization, location, description, contact_email, created_at FROM opportunities WHERE status = 'approved' AND ($1::text IS NULL OR kind = $1) ORDER BY created_at DESC LIMIT 100",
      [kind || null]
    );
    res.json({ opportunities: result.rows });
  } catch { res.status(500).json({ error: 'Unable to load opportunities.' }); }
});

app.post('/api/opportunities', requireAuth, async (req, res) => {
  const { kind, title, organization = null, location = null, description, contactEmail = null } = req.body ?? {};
  if (!opportunityKinds.has(kind) || typeof title !== 'string' || title.trim().length < 3 || title.length > 180 ||
      typeof description !== 'string' || description.trim().length < 20 || description.length > 6000 ||
      (organization !== null && (typeof organization !== 'string' || organization.length > 160)) ||
      (location !== null && (typeof location !== 'string' || location.length > 160)) ||
      (contactEmail !== null && (typeof contactEmail !== 'string' || contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)))) {
    return res.status(400).json({ error: 'Check the opportunity fields and try again.' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO opportunities (owner_user_id, kind, title, organization, location, description, contact_email) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, kind, title, status, created_at',
      [req.auth.sub, kind, title.trim(), organization?.trim() || null, location?.trim() || null, description.trim(), contactEmail]
    );
    res.status(201).json({ opportunity: result.rows[0] });
  } catch { res.status(500).json({ error: 'Unable to submit opportunity.' }); }
});

app.get('/api/admin/opportunities', requireAuth, async (req, res) => {
  if (req.auth.role !== 'admin' && req.auth.role !== 'moderator') return res.status(403).json({ error: 'Administrator permission required.' });
  try {
    const result = await pool.query(
      "SELECT o.id, o.kind, o.title, o.organization, o.location, o.description, o.contact_email, o.status, o.created_at, u.name AS owner_name FROM opportunities o JOIN users u ON u.id = o.owner_user_id ORDER BY o.created_at DESC LIMIT 200"
    );
    res.json({ opportunities: result.rows });
  } catch { res.status(500).json({ error: 'Unable to load moderation queue.' }); }
});

app.patch('/api/admin/opportunities/:id/review', requireAuth, async (req, res) => {
  if (req.auth.role !== 'admin' && req.auth.role !== 'moderator') return res.status(403).json({ error: 'Administrator permission required.' });
  const { status } = req.body ?? {};
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected.' });
  try {
    const result = await pool.query(
      'UPDATE opportunities SET status=$1, reviewed_by=$2, reviewed_at=now(), updated_at=now() WHERE id=$3 RETURNING id, kind, title, status',
      [status, req.auth.sub, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Opportunity not found.' });
    await pool.query('INSERT INTO audit_events (actor_user_id, event_type, details) VALUES ($1,$2,$3::jsonb)', [req.auth.sub, 'opportunity_reviewed', JSON.stringify({ opportunityId: req.params.id, status })]);
    res.json({ opportunity: result.rows[0] });
  } catch { res.status(500).json({ error: 'Unable to review opportunity.' }); }
});

app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err.message);
  res.status(500).json({ error: 'Unexpected server error.' });
});

if (!jwtSecret || jwtSecret.length < 32) console.warn('JWT_SECRET is not configured; login is disabled until an operator configures it.');
app.listen(port, () => console.log(`ESNX API listening on port ${port}`));
