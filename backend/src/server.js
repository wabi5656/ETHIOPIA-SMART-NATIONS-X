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
    const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '2h', issuer: 'esnx-api', audience: 'esnx-client' });
    res.json({ token, expiresIn: 7200, user: { id: user.id, name: user.name, email: user.email, role: user.role, language: user.language } });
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
  res.json({ user: result.rows[0] });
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


function requireUemsAdmin(req, res, next) {
  if (!['admin', 'moderator'].includes(req.auth?.role)) {
    return res.status(403).json({ error: 'UEMS administrator permission required.' });
  }
  next();
}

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
