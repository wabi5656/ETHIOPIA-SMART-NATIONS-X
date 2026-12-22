import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const app = express();
const port = Number(process.env.PORT || 8080);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
const jwtSecret = process.env.JWT_SECRET;

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: (process.env.CORS_ORIGIN || '').split(',').filter(Boolean) }));
app.use(express.json({ limit: '32kb' }));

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

app.get('/api/modules', (_req, res) => {
  res.json({ modules: [
    { id: 'business', name: 'Business & Marketplace', status: 'planned' },
    { id: 'employment', name: 'Employment & Skills', status: 'planned' },
    { id: 'education', name: 'Education', status: 'planned' },
    { id: 'health', name: 'Health Information', status: 'planned' },
    { id: 'agriculture', name: 'Agriculture', status: 'planned' },
    { id: 'government', name: 'Digital Government', status: 'planned' }
  ] });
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

app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err.message);
  res.status(500).json({ error: 'Unexpected server error.' });
});

if (!jwtSecret || jwtSecret.length < 32) console.warn('JWT_SECRET is not configured; login is disabled until an operator configures it.');
app.listen(port, () => console.log(`ESNX API listening on port ${port}`));
