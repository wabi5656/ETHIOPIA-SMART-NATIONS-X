import { execFile } from 'child_process';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { authenticate, type AuthRequest } from '../auth.ts';
import { DATA_DIR, appendAudit, readDb, writeDb } from '../db.ts';

const execFileAsync = promisify(execFile);

export const devStudioRouter = express.Router();

const OLLAMA_LOCAL_URL = 'http://127.0.0.1:11434';

interface LocalToolchainItem {
  id: string;
  name: string;
  category: 'ide' | 'language' | 'database' | 'build' | 'ai';
  installedOnHost: boolean;
  versionOrNote: string;
  offlineCapable: boolean;
  freeOpenSource: boolean;
  installHint: string;
}

const BINARY_PROBES: Array<{
  id: string;
  name: string;
  category: LocalToolchainItem['category'];
  bin: string;
  args: string[];
  installHint: string;
}> = [
  { id: 'node', name: 'Node.js', category: 'language', bin: 'node', args: ['--version'], installHint: 'Pre-installed (free MIT/OpenJS runtime)' },
  { id: 'npm', name: 'npm CLI', category: 'build', bin: 'npm', args: ['--version'], installHint: 'Bundled with Node.js (offline cache via --offline)' },
  { id: 'python3', name: 'Python 3 (FastAPI / Flask)', category: 'language', bin: 'python3', args: ['--version'], installHint: 'pkg install python (Termux) / apt install python3' },
  { id: 'gcc', name: 'GCC (C Compiler)', category: 'language', bin: 'gcc', args: ['--version'], installHint: 'pkg install clang (Termux) / apt install build-essential' },
  { id: 'gpp', name: 'G++ (C++ Compiler)', category: 'language', bin: 'g++', args: ['--version'], installHint: 'pkg install clang (Termux) / apt install g++' },
  { id: 'git', name: 'Git (Offline VCS)', category: 'build', bin: 'git', args: ['--version'], installHint: 'pkg install git / https://git-scm.com' },
  { id: 'javac', name: 'OpenJDK (Java / Android)', category: 'language', bin: 'javac', args: ['-version'], installHint: 'pkg install openjdk-17 / Temurin OpenJDK 17' },
  { id: 'kotlinc', name: 'Kotlin Compiler (kotlinc)', category: 'language', bin: 'kotlinc', args: ['-version'], installHint: 'sdk install kotlin or bundled in Android Studio' },
  { id: 'flutter', name: 'Flutter & Dart SDK', category: 'build', bin: 'flutter', args: ['--version'], installHint: 'https://docs.flutter.dev (extract SDK locally for offline builds)' },
  { id: 'sqlite3', name: 'SQLite CLI', category: 'database', bin: 'sqlite3', args: ['--version'], installHint: 'Built into Python sqlite3 module & Android Room' },
  { id: 'psql', name: 'PostgreSQL CLI (psql)', category: 'database', bin: 'psql', args: ['--version'], installHint: 'pkg install postgresql / apt install postgresql' },
  { id: 'mysql', name: 'MySQL / MariaDB CLI', category: 'database', bin: 'mysql', args: ['--version'], installHint: 'pkg install mariadb / apt install mysql-client' },
  { id: 'ollama', name: 'Ollama (Local Offline LLM)', category: 'ai', bin: 'ollama', args: ['--version'], installHint: 'https://ollama.com (runs local models on 127.0.0.1:11434)' },
];

const EXTERNAL_FREE_TOOLS: LocalToolchainItem[] = [
  {
    id: 'android_studio',
    name: 'Android Studio (Official Free IDE)',
    category: 'ide',
    installedOnHost: false,
    versionOrNote: 'Desktop IDE (Linux / Windows / macOS) — not a server binary; use with exported Gradle ZIP + offline Gradle cache.',
    offlineCapable: true,
    freeOpenSource: true,
    installHint: 'Download Android Studio + SDK once, enable Gradle Offline Work for APK/AAB builds without internet.',
  },
  {
    id: 'aide',
    name: 'AIDE (Android On-Device IDE)',
    category: 'ide',
    installedOnHost: false,
    versionOrNote: 'Android on-device Java/Kotlin APK compiler — export source files into AIDE project directory.',
    offlineCapable: true,
    freeOpenSource: false,
    installHint: 'Run offline directly on Android phones/tablets for Java/XML/APK compilation.',
  },
  {
    id: 'termux',
    name: 'Termux (Android Linux Terminal)',
    category: 'ide',
    installedOnHost: false,
    versionOrNote: 'Free Android terminal supporting Python, Clang C/C++, Node.js, Git, OpenJDK & SQLite offline.',
    offlineCapable: true,
    freeOpenSource: true,
    installHint: 'pkg install python clang nodejs git openjdk-17 sqlite',
  },
  {
    id: 'vscode',
    name: 'Visual Studio Code / VSCodium',
    category: 'ide',
    installedOnHost: false,
    versionOrNote: 'Free desktop code editor — open any exported ZIP project folder offline.',
    offlineCapable: true,
    freeOpenSource: true,
    installHint: 'Open extracted studio ZIP folder locally in VS Code (works 100% offline).',
  },
];

async function probeBinary(item: (typeof BINARY_PROBES)[number]): Promise<LocalToolchainItem> {
  try {
    const { stdout, stderr } = await execFileAsync(item.bin, item.args, {
      timeout: 2500,
      maxBuffer: 64 * 1024,
    });
    const firstLine = (stdout || stderr || 'Installed').split('\n')[0].trim().slice(0, 100);
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      installedOnHost: true,
      versionOrNote: firstLine || 'Installed locally',
      offlineCapable: true,
      freeOpenSource: true,
      installHint: item.installHint,
    };
  } catch {
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      installedOnHost: false,
      versionOrNote: 'Not installed in current host container',
      offlineCapable: true,
      freeOpenSource: true,
      installHint: item.installHint,
    };
  }
}

async function checkPythonSqliteSupport(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('python3', ['-c', 'import sqlite3; print(sqlite3.sqlite_version)'], {
      timeout: 2000,
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

async function probeLocalOllama(): Promise<{ running: boolean; models: string[]; detail: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const resp = await fetch(`${OLLAMA_LOCAL_URL}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      return { running: false, models: [], detail: `Ollama local endpoint returned HTTP ${resp.status}` };
    }
    const payload = (await resp.json()) as { models?: Array<{ name?: string }> };
    const models = (payload.models || []).map((m) => m.name || '').filter(Boolean);
    return {
      running: true,
      models,
      detail: models.length > 0 ? `Connected to 127.0.0.1:11434 (${models.length} local model(s))` : 'Ollama running on 127.0.0.1:11434 (0 models pulled yet)',
    };
  } catch {
    return {
      running: false,
      models: [],
      detail: 'No local Ollama daemon detected on 127.0.0.1:11434 (built-in deterministic offline AI assistant remains active).',
    };
  }
}

function getProjectsRoot(): string {
  const root = path.resolve(DATA_DIR, 'dev-studio-projects');
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

function sanitizeProjectId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  if (!/^[a-zA-Z0-9_-]{3,48}$/.test(cleaned)) return '';
  return cleaned;
}

// 1. Inspect real installed local development software + offline Ollama status
devStudioRouter.get('/dev-studio/environment', authenticate, async (_req: AuthRequest, res) => {
  const [binaryResults, pySqliteVersion, ollama] = await Promise.all([
    Promise.all(BINARY_PROBES.map((b) => probeBinary(b))),
    checkPythonSqliteSupport(),
    probeLocalOllama(),
  ]);

  const enriched = binaryResults.map((tool) => {
    if (tool.id === 'sqlite3' && !tool.installedOnHost && pySqliteVersion) {
      return {
        ...tool,
        installedOnHost: true,
        versionOrNote: `Python sqlite3 module ${pySqliteVersion} (active in-process)`,
      };
    }
    return tool;
  });

  res.json({
    studioName: 'OFFLINE FREE APP DEVELOPMENT STUDIO PRO',
    hostPlatform: `${os.platform()} (${os.arch()})`,
    internetRequiredForCoreStudio: false,
    subscriptionRequired: false,
    tools: [...enriched, ...EXTERNAL_FREE_TOOLS],
    ollama,
  });
});

// 2. Real syntax verification using local compilers/interpreters inside isolated temp directory
devStudioRouter.post('/dev-studio/check-syntax', authenticate, async (req: AuthRequest, res) => {
  const language = typeof req.body?.language === 'string' ? req.body.language.toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.slice(0, 80_000) : '';

  if (!code.trim()) {
    res.status(400).json({ error: 'Source code is required for syntax verification.' });
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-syntax-'));
  try {
    if (language === 'python') {
      const file = path.join(tmpDir, 'check_target.py');
      fs.writeFileSync(file, code, 'utf8');
      await execFileAsync('python3', ['-m', 'py_compile', file], { timeout: 4000, maxBuffer: 128 * 1024 });
      res.json({ valid: true, compiler: 'python3 -m py_compile', output: 'Python bytecode syntax verified cleanly (0 errors).' });
      return;
    }

    if (language === 'cpp' || language === 'c++' || language === 'c') {
      const ext = language === 'c' ? '.c' : '.cpp';
      const bin = language === 'c' ? 'gcc' : 'g++';
      const stdFlag = language === 'c' ? '-std=c11' : '-std=c++17';
      const file = path.join(tmpDir, `check_target${ext}`);
      fs.writeFileSync(file, code, 'utf8');
      await execFileAsync(bin, ['-fsyntax-only', stdFlag, file], { timeout: 4000, maxBuffer: 128 * 1024 });
      res.json({ valid: true, compiler: `${bin} -fsyntax-only ${stdFlag}`, output: `${language.toUpperCase()} syntax verified cleanly (0 errors).` });
      return;
    }

    if (language === 'javascript' || language === 'js') {
      const file = path.join(tmpDir, 'check_target.mjs');
      fs.writeFileSync(file, code, 'utf8');
      await execFileAsync('node', ['--check', file], { timeout: 4000, maxBuffer: 128 * 1024 });
      res.json({ valid: true, compiler: 'node --check', output: 'JavaScript syntax verified cleanly (0 errors).' });
      return;
    }

    res.status(400).json({
      error: `Host syntax check supports python, cpp, c, or javascript. Use built-in offline analyzer for ${language || 'other files'}.`,
    });
  } catch (err) {
    const execErr = err as { stderr?: string; stdout?: string; message?: string };
    const rawDetail = (execErr.stderr || execErr.stdout || execErr.message || 'Syntax check failed').replaceAll(tmpDir + path.sep, '');
    res.json({
      valid: false,
      compiler: language,
      output: rawDetail.slice(0, 2000),
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// 3. Real sandboxed local SQLite in-memory database test runner via Python sqlite3
devStudioRouter.post('/dev-studio/sqlite-test', authenticate, async (req: AuthRequest, res) => {
  const sql = typeof req.body?.sql === 'string' ? req.body.sql.slice(0, 16_000) : '';
  if (!sql.trim()) {
    res.status(400).json({ error: 'SQL statements are required.' });
    return;
  }

  const pyDriver = `
import json, sqlite3, sys
sql_text = sys.stdin.read()
conn = sqlite3.connect(":memory:")
conn.execute("PRAGMA trusted_schema = OFF;")
cur = conn.cursor()
statements = [s.strip() for s in sql_text.split(";") if s.strip()]
results = []
for stmt in statements[:40]:
    cur.execute(stmt)
    if cur.description:
        cols = [d[0] for d in cur.description]
        rows = [dict(zip(cols, r)) for r in cur.fetchmany(50)]
        results.append({"statement": stmt[:120], "columns": cols, "rows": rows})
    else:
        results.append({"statement": stmt[:120], "rowcount": cur.rowcount})
tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").fetchall()]
print(json.dumps({"ok": True, "tables": tables, "results": results}))
`;

  try {
    const { stdout } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const child = execFile('python3', ['-c', pyDriver], { timeout: 3500, maxBuffer: 256 * 1024 }, (error, out, err) => {
        if (error) {
          reject(new Error(err || error.message));
        } else {
          resolve({ stdout: out, stderr: err });
        }
      });
      child.stdin?.write(sql);
      child.stdin?.end();
    });
    const parsed = JSON.parse(stdout) as { ok: boolean; tables: string[]; results: unknown[] };
    res.json(parsed);
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message.slice(0, 800) : 'SQLite test execution failed.',
    });
  }
});

// 4. Local offline Ollama proxy (127.0.0.1:11434 ONLY — zero internet calls)
devStudioRouter.post('/dev-studio/local-ai/ask', authenticate, async (req: AuthRequest, res) => {
  const model = typeof req.body?.model === 'string' ? req.body.model.trim().slice(0, 80) : '';
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 8000) : '';
  if (!model || !prompt) {
    res.status(400).json({ error: 'Local Ollama model name and prompt are required.' });
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const resp = await fetch(`${OLLAMA_LOCAL_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt, stream: false }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      res.status(502).json({ error: `Local Ollama returned HTTP ${resp.status}` });
      return;
    }
    const data = (await resp.json()) as { response?: string };
    res.json({
      engine: 'ollama-local',
      model,
      offline: true,
      response: data.response || '',
    });
  } catch {
    res.status(503).json({
      code: 'ERR_LOCAL_OLLAMA_UNAVAILABLE',
      error: 'Local Ollama daemon is not running on 127.0.0.1:11434. Use the built-in offline static AI engine instead.',
    });
  }
});

// 5. Local project workspace storage & backup sync inside confined data/dev-studio-projects/
devStudioRouter.get('/dev-studio/projects', authenticate, (_req: AuthRequest, res) => {
  const root = getProjectsRoot();
  const entries = fs.readdirSync(root).filter((f) => f.endsWith('.json'));
  const projects = entries
    .map((file) => {
      try {
        const raw = fs.readFileSync(path.join(root, file), 'utf8');
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  res.json({ projects });
});

devStudioRouter.post('/dev-studio/projects/sync', authenticate, (req: AuthRequest, res) => {
  const id = sanitizeProjectId(req.body?.id);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
  const appCategory = typeof req.body?.appCategory === 'string' ? req.body.appCategory.trim().slice(0, 80) : 'web';
  const files = Array.isArray(req.body?.files) ? req.body.files.slice(0, 60) : [];

  if (!id || !name || files.length === 0) {
    res.status(400).json({ error: 'Valid project id (alphanumeric/_/-), name, and at least one file are required.' });
    return;
  }

  const root = getProjectsRoot();
  const target = path.resolve(root, `${id}.json`);
  if (!target.startsWith(root + path.sep)) {
    res.status(400).json({ error: 'Invalid project storage path.' });
    return;
  }

  const sanitizedFiles = files.map((f: unknown, idx: number) => {
    const obj = (typeof f === 'object' && f !== null ? f : {}) as { path?: unknown; language?: unknown; content?: unknown };
    const safePath = String(obj.path || `file-${idx + 1}.txt`).replace(/\.\./g, '').replace(/^\/+/, '').slice(0, 160);
    return {
      path: safePath || `file-${idx + 1}.txt`,
      language: String(obj.language || 'text').slice(0, 32),
      content: typeof obj.content === 'string' ? obj.content.slice(0, 120_000) : '',
    };
  });

  const payload = {
    id,
    name,
    appCategory,
    owner: req.user!.name,
    updatedAt: new Date().toISOString(),
    files: sanitizedFiles,
  };

  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, target);

  const db = readDb();
  appendAudit(db, req.user!.name, req.user!.role, 'dev_studio.project_saved', 'dev_studio_project', id, `${name} (${sanitizedFiles.length} files)`, req.user!.schoolId || 'national');
  writeDb(db);

  res.status(201).json({ saved: true, project: payload });
});
