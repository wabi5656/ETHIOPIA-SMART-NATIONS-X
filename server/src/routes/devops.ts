import { execFile } from 'child_process';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { getDatabasePersistenceStatus } from '../db.ts';

const execFileAsync = promisify(execFile);
export const devopsRouter = express.Router();

const ROOT_DIR = path.resolve(process.cwd());

async function probeBinary(cmd: string, args: string[]): Promise<{ installed: boolean; version?: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: 3500,
      windowsHide: true,
    });
    const out = `${stdout || ''}${stderr || ''}`.trim().split('\n')[0] || '';
    return { installed: true, version: out.slice(0, 120) };
  } catch {
    return { installed: false };
  }
}

function fileExists(relPath: string): boolean {
  const resolved = path.resolve(ROOT_DIR, relPath);
  if (!resolved.startsWith(ROOT_DIR + path.sep)) return false;
  return fs.existsSync(resolved);
}

devopsRouter.get('/system/devops/status', async (_req, res) => {
  try {
    const [dockerProbe, composeProbe, gitProbe] = await Promise.all([
      probeBinary('docker', ['--version']),
      probeBinary('docker', ['compose', 'version']),
      probeBinary('git', ['--version']),
    ]);

    let pkgScripts: string[] = [];
    let pkgName = 'uems-universal-education-system';
    try {
      const pkgRaw = fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8');
      const pkg = JSON.parse(pkgRaw) as { name?: string; scripts?: Record<string, string> };
      if (typeof pkg.name === 'string') pkgName = pkg.name;
      if (pkg.scripts && typeof pkg.scripts === 'object') {
        pkgScripts = Object.keys(pkg.scripts);
      }
    } catch {
      // Leave defaults if unreadable
    }

    const mem = process.memoryUsage();
    const infraFiles = {
      dockerfile: fileExists('Dockerfile'),
      frontendDockerfile: fileExists('frontend.Dockerfile'),
      dockerCompose: fileExists('docker-compose.yml'),
      dockerignore: fileExists('.dockerignore'),
      gitignore: fileExists('.gitignore'),
      envExample: fileExists('.env.example'),
      ciWorkflow: fileExists('.github/workflows/ci.yml'),
      deployWorkflow: fileExists('.github/workflows/deploy.yml'),
      androidWorkflow: fileExists('.github/workflows/android-apk.yml'),
      autoDeployScript: fileExists('scripts/auto-deploy.sh'),
      distBuilt: fileExists('dist/index.html'),
    };

    const readinessChecks = [
      infraFiles.dockerfile,
      infraFiles.frontendDockerfile,
      infraFiles.dockerCompose,
      infraFiles.dockerignore,
      infraFiles.gitignore,
      infraFiles.envExample,
      infraFiles.ciWorkflow,
      infraFiles.deployWorkflow,
      infraFiles.autoDeployScript,
    ];
    const readyCount = readinessChecks.filter(Boolean).length;

    res.json({
      checkedAt: new Date().toISOString(),
      projectName: pkgName,
      node: {
        installed: true,
        version: process.version,
        platform: process.platform,
        arch: process.arch,
        uptimeSeconds: Math.round(process.uptime()),
        rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        scripts: pkgScripts,
        distBuilt: infraFiles.distBuilt,
      },
      docker: {
        installed: dockerProbe.installed,
        version: dockerProbe.version || null,
        composeAvailable: composeProbe.installed,
        composeVersion: composeProbe.version || null,
      },
      git: {
        installed: gitProbe.installed,
        version: gitProbe.version || null,
      },
      server: {
        port: Number(process.env.PORT) || 3000,
        nodeEnv: process.env.NODE_ENV || 'development',
        database: getDatabasePersistenceStatus(),
      },
      infraFiles,
      readiness: {
        passed: readyCount,
        total: readinessChecks.length,
        scorePct: Math.round((readyCount / readinessChecks.length) * 100),
      },
      deployWebhookConfigured: Boolean((process.env.DEPLOY_WEBHOOK_URL || '').trim()),
    });
  } catch (err) {
    res.status(500).json({
      error: `Failed to inspect Node.js & Docker status: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});

// Admin-only safe TypeScript build verification (fixed binary & args, zero shell interpolation)
devopsRouter.post('/system/devops/verify-build', authenticate, allow('national_admin'), async (_req: AuthRequest, res) => {
  const tscBin = path.join(ROOT_DIR, 'node_modules', '.bin', 'tsc');
  if (!fs.existsSync(tscBin)) {
    res.status(503).json({
      ok: false,
      error: 'TypeScript compiler binary not found in node_modules.',
    });
    return;
  }
  const startedAt = Date.now();
  try {
    const { stdout, stderr } = await execFileAsync(tscBin, ['--noEmit'], {
      cwd: ROOT_DIR,
      timeout: 30_000,
      maxBuffer: 512 * 1024,
      windowsHide: true,
    });
    res.json({
      ok: true,
      durationMs: Date.now() - startedAt,
      output: `${stdout || ''}${stderr || ''}`.trim() || 'TypeScript check passed with 0 errors.',
    });
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    res.status(422).json({
      ok: false,
      durationMs: Date.now() - startedAt,
      output: `${e.stdout || ''}\n${e.stderr || ''}`.trim().slice(0, 4000) || e.message || 'TypeScript check failed.',
    });
  }
});
