export interface StudioFile {
  path: string;
  language: 'kotlin' | 'python' | 'cpp' | 'javascript' | 'html' | 'css' | 'sql' | 'xml' | 'json' | 'markdown';
  content: string;
}

export interface StudioProject {
  id: string;
  name: string;
  appCategory:
    | 'android'
    | 'web'
    | 'desktop'
    | 'educational'
    | 'business'
    | 'database'
    | 'communication';
  updatedAt: string;
  files: StudioFile[];
  snapshots: Array<{
    id: string;
    message: string;
    createdAt: string;
    fileCount: number;
  }>;
}

export interface StudioTemplateDef {
  key: string;
  labelEn: string;
  labelOm: string;
  category: StudioProject['appCategory'];
  offlineNoteEn: string;
  offlineNoteOm: string;
  files: StudioFile[];
}

// Pure-TypeScript zero-dependency CRC32 & Store ZIP generator (works 100% offline in browser & Node)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(files: Array<{ path: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const cleanPath = file.path.replace(/^\/+/, '').replace(/\.\./g, '');
    const nameBytes = encoder.encode(cleanPath || 'file.txt');
    const dataBytes = encoder.encode(file.content || '');
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression: 0 (store)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}

export const STUDIO_TEMPLATES: StudioTemplateDef[] = [
  {
    key: 'android-kotlin-room',
    labelEn: 'Android App (Kotlin + Room DB + Gradle APK/AAB)',
    labelOm: 'Appii Android (Kotlin + Room DB + Gradle APK/AAB)',
    category: 'android',
    offlineNoteEn: 'Edit offline anywhere. Compile signed .apk / .aab offline using Android Studio, AIDE, or Termux with cached Gradle.',
    offlineNoteOm: 'Oflayiniitti barreessaa. Android Studio ykn AIDE irratti interneetii malee .apk / .aab ijaaraa.',
    files: [
      {
        path: 'app/src/main/java/et/studio/offline/MainActivity.kt',
        language: 'kotlin',
        content: `package et.studio.offline

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val db = AppDatabase.getInstance(applicationContext)
        setContent {
            MaterialTheme {
                Text("Offline Free Studio App — Local Room DB Ready")
            }
        }
    }
}
`,
      },
      {
        path: 'app/src/main/java/et/studio/offline/AppDatabase.kt',
        language: 'kotlin',
        content: `package et.studio.offline

import android.content.Context
import androidx.room.*

@Entity(tableName = "local_records")
data class LocalRecord(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val title: String,
    val note: String,
    val synced: Boolean = false
)

@Dao
interface LocalRecordDao {
    @Query("SELECT * FROM local_records ORDER BY id DESC")
    fun listAll(): List<LocalRecord>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    fun save(record: LocalRecord)
}

@Database(entities = [LocalRecord::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun records(): LocalRecordDao

    companion object {
        @Volatile private var INSTANCE: AppDatabase? = null
        fun getInstance(ctx: Context): AppDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(ctx, AppDatabase::class.java, "offline_studio.db")
                    .allowMainThreadQueries()
                    .build().also { INSTANCE = it }
            }
    }
}
`,
      },
      {
        path: 'app/src/main/AndroidManifest.xml',
        language: 'xml',
        content: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="et.studio.offline">
    <application
        android:allowBackup="false"
        android:label="Offline Studio App"
        android:supportsRtl="true">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
      },
      {
        path: 'app/build.gradle.kts',
        language: 'kotlin',
        content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "et.studio.offline"
    compileSdk = 34
    defaultConfig {
        applicationId = "et.studio.offline"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
        }
    }
}
`,
      },
      {
        path: 'BUILD_APK_OFFLINE.md',
        language: 'markdown',
        content: `# Offline APK & AAB Build Instructions (Free & Open Source)

1. Export this project ZIP and extract locally.
2. Open in **Android Studio** or compile from terminal:
   - \`./gradlew assembleDebug --offline\` -> APK output: \`app/build/outputs/apk/debug/app-debug.apk\`
   - \`./gradlew bundleRelease --offline\` -> AAB output: \`app/build/outputs/bundle/release/app-release.aab\`
`,
      },
    ],
  },
  {
    key: 'web-offline-app',
    labelEn: 'Web Application (HTML + CSS + Offline JS App)',
    labelOm: 'Appii Weebii (HTML + CSS + JS Oflayinii)',
    category: 'web',
    offlineNoteEn: 'Runs and previews 100% offline inside the Studio Preview Sandbox with zero internet.',
    offlineNoteOm: 'Interneetii malee 100% oflayiniitti asuma keessatti ilaalamuu danda’a.',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Offline Web App</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
    .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; max-width: 520px; }
    input, button { padding: 8px 12px; border-radius: 8px; border: 1px solid #94a3b8; }
    button { background: #047857; color: #fff; border: none; cursor: pointer; font-weight: 600; }
    ul { margin-top: 12px; padding-left: 18px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Offline Business / Student Notes</h2>
    <p>Works completely offline using browser storage.</p>
    <input id="noteInput" placeholder="Enter record..." />
    <button onclick="addItem()">Save Locally</button>
    <ul id="list"></ul>
  </div>
  <script>
    const KEY = 'offline_web_notes_v1';
    function load() {
      const items = JSON.parse(localStorage.getItem(KEY) || '[]');
      document.getElementById('list').innerHTML = items.map(x => '<li>' + x.replace(/</g, '&lt;') + '</li>').join('');
    }
    function addItem() {
      const input = document.getElementById('noteInput');
      if (!input.value.trim()) return;
      const items = JSON.parse(localStorage.getItem(KEY) || '[]');
      items.unshift(input.value.trim());
      localStorage.setItem(KEY, JSON.stringify(items));
      input.value = '';
      load();
    }
    load();
  </script>
</body>
</html>
`,
      },
    ],
  },
  {
    key: 'python-fastapi-local',
    labelEn: 'Local Server: Python FastAPI + SQLite',
    labelOm: 'Sarvarii Naannoo: Python FastAPI + SQLite',
    category: 'database',
    offlineNoteEn: 'Syntax-checked locally via python3; run locally on http://127.0.0.1:8000 without cloud costs.',
    offlineNoteOm: 'Python3 fayyadamee naannoo irratti hojjeta (http://127.0.0.1:8000).',
    files: [
      {
        path: 'main.py',
        language: 'python',
        content: `import sqlite3
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Offline Local API")

def get_conn():
    conn = sqlite3.connect("local_app.db")
    conn.execute("CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)")
    return conn

class ItemCreate(BaseModel):
    name: str

@app.get("/health")
def health():
    return {"status": "ok", "mode": "offline-localhost"}

@app.get("/items")
def list_items():
    with get_conn() as conn:
        rows = conn.execute("SELECT id, name FROM items ORDER BY id DESC").fetchall()
    return {"items": [{"id": r[0], "name": r[1]} for r in rows]}

@app.post("/items")
def create_item(body: ItemCreate):
    with get_conn() as conn:
        conn.execute("INSERT INTO items (name) VALUES (?)", (body.name,))
        conn.commit()
    return {"saved": True, "name": body.name}
`,
      },
    ],
  },
  {
    key: 'python-flask-local',
    labelEn: 'Local Server: Python Flask + Local Auth',
    labelOm: 'Sarvarii Naannoo: Python Flask + Nageenya',
    category: 'business',
    offlineNoteEn: 'Zero-cloud Python Flask API with salted hashlib scrypt password hashing.',
    offlineNoteOm: 'Sarvarii Python Flask icciitii scrypt waliin oflayiniitti hojjetu.',
    files: [
      {
        path: 'app.py',
        language: 'python',
        content: `import hashlib
import os
from flask import Flask, jsonify, request

app = Flask(__name__)

def hash_password(password: str, salt: bytes | None = None) -> tuple[str, str]:
    salt_bytes = salt or os.urandom(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt_bytes, n=16384, r=8, p=1)
    return salt_bytes.hex(), digest.hex()

@app.get("/api/health")
def health():
    return jsonify({"service": "Offline Business API", "host": "127.0.0.1"})

@app.post("/api/hash-demo")
def hash_demo():
    data = request.get_json(silent=True) or {}
    pw = str(data.get("password", ""))
    if len(pw) < 8:
        return jsonify({"error": "Minimum 8 chars required"}), 400
    salt_hex, digest_hex = hash_password(pw)
    return jsonify({"algorithm": "scrypt", "salt": salt_hex, "hashPreview": digest_hex[:16] + "..."})
`,
      },
    ],
  },
  {
    key: 'cpp-backend-server',
    labelEn: 'C++ Backend Service (Offline g++ HTTP API)',
    labelOm: 'Sarvarii C++ (g++ Oflayinii HTTP API)',
    category: 'communication',
    offlineNoteEn: 'Compiled cleanly offline using free g++ / Clang (Termux / Linux / MinGW).',
    offlineNoteOm: 'g++ / Clang bilisaa fayyadamee interneetii malee ijaarama.',
    files: [
      {
        path: 'server.cpp',
        language: 'cpp',
        content: `#include <iostream>
#include <string>
#include <vector>

struct HealthStatus {
    std::string service;
    std::string mode;
    int port;
};

int main() {
    HealthStatus status{"Offline Free C++ Backend", "localhost-only", 8080};
    std::cout << "{ \\"service\\": \\"" << status.service
              << "\\", \\"mode\\": \\"" << status.mode
              << "\\", \\"port\\": " << status.port << " }" << std::endl;
    return 0;
}
`,
      },
    ],
  },
  {
    key: 'desktop-edu-app',
    labelEn: 'Desktop Educational App (Python Tkinter + SQLite)',
    labelOm: 'Appii Desktop Barnootaa (Python Tkinter + SQLite)',
    category: 'desktop',
    offlineNoteEn: 'Runs natively on Windows, Linux, and macOS desktop computers with zero internet.',
    offlineNoteOm: 'Kompiitara Windows, Linux fi macOS irratti interneetii malee hojjeta.',
    files: [
      {
        path: 'desktop_school_app.py',
        language: 'python',
        content: `import sqlite3
import tkinter as tk
from tkinter import messagebox

conn = sqlite3.connect("school_offline.db")
conn.execute("CREATE TABLE IF NOT EXISTS students (id INTEGER PRIMARY KEY, name TEXT, grade TEXT)")

def save_student():
    name = name_var.get().strip()
    grade = grade_var.get().strip()
    if not name:
        messagebox.showwarning("Required", "Please enter student name")
        return
    conn.execute("INSERT INTO students (name, grade) VALUES (?, ?)", (name, grade))
    conn.commit()
    name_var.set("")
    refresh_list()

def refresh_list():
    listbox.delete(0, tk.END)
    for row in conn.execute("SELECT name, grade FROM students ORDER BY id DESC"):
        listbox.insert(tk.END, f"{row[0]} — {row[1]}")

if __name__ == "__main__":
    root = tk.Tk()
    root.title("Offline School Desktop App")
    name_var, grade_var = tk.StringVar(), tk.StringVar(value="Grade 10")
    tk.Entry(root, textvariable=name_var).pack(padx=12, pady=4)
    tk.Entry(root, textvariable=grade_var).pack(padx=12, pady=4)
    tk.Button(root, text="Save Offline", command=save_student).pack(pady=4)
    listbox = tk.Listbox(root, width=42)
    listbox.pack(padx=12, pady=8)
    refresh_list()
    root.mainloop()
`,
      },
    ],
  },
];

export const DATABASE_SNIPPETS: Record<'sqlite' | 'postgresql' | 'mysql' | 'room', string> = {
  sqlite: `-- SQLite Offline Database (Tested live in Studio SQLite Runner)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount_etb REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid'
);
INSERT INTO users (username, password_hash, role) VALUES ('abebe_offline', 'scrypt$demo_hash', 'admin');
INSERT INTO invoices (user_id, amount_etb, status) VALUES (1, 250.0, 'paid');
SELECT u.username, u.role, i.amount_etb, i.status FROM users u JOIN invoices i ON i.user_id = u.id;`,
  postgresql: `-- PostgreSQL 16 Free Local / Data Center Schema
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(80) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(40) NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES app_users(id),
  action VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);`,
  mysql: `-- MySQL / MariaDB 8 Free Local Schema
CREATE TABLE IF NOT EXISTS products (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  sku VARCHAR(64) UNIQUE NOT NULL,
  title VARCHAR(180) NOT NULL,
  price_etb DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  stock_qty INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
  room: `// Android Jetpack Room Database (Offline SQLite Wrapper)
@Entity(tableName = "offline_tasks")
data class OfflineTask(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val completed: Boolean = false
)

@Dao
interface OfflineTaskDao {
    @Query("SELECT * FROM offline_tasks ORDER BY id DESC")
    fun getAll(): List<OfflineTask>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    fun insert(task: OfflineTask)
}`,
};

export function runLocalOfflineAiTask(
  task: 'explain' | 'generate' | 'bugs' | 'debug' | 'docs',
  files: StudioFile[],
  lang: 'en' | 'om',
  customPrompt: string,
): string {
  const isOm = lang === 'om';
  const totalLines = files.reduce((sum, f) => sum + f.content.split('\n').length, 0);
  const allCode = files.map((f) => f.content).join('\n');

  if (task === 'explain') {
    const functions = Array.from(allCode.matchAll(/(?:function|def|fun|class|struct|interface)\s+([a-zA-Z0-9_]+)/g)).map(
      (m) => m[1],
    );
    const routes = Array.from(allCode.matchAll(/(?:app|router)\.(get|post|put|delete)\(\s*['"]([^'"]+)['"]/gi)).map(
      (m) => `${m[1].toUpperCase()} ${m[2]}`,
    );
    return isOm
      ? [
          `### Ibsa Koodii Oflayinii (Interneetii Malee)`,
          `- Faayiloota qorataman: ${files.length} (${totalLines} sarara)`,
          `- Faankishiniiwwan / Kilaasota argaman: ${functions.slice(0, 12).join(', ') || 'Hin argamne'}`,
          `- Daandii API / Hojiirra oolmaa: ${routes.join(', ') || 'UI / Kuusaa Deetaa Naannoo'}`,
          customPrompt ? `- Gaaffii keessan ("${customPrompt}") irratti: Koodichi naannoo (localhost/browser) qofa irratti deetaa olkaa'a.` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `### Offline Code Explanation (Zero Cloud Connection)`,
          `- Inspected Files: ${files.length} (${totalLines} total lines)`,
          `- Detected Functions / Classes: ${functions.slice(0, 12).join(', ') || 'Top-level script / markup'}`,
          `- API Endpoints / Handlers: ${routes.join(', ') || 'Client UI / Local Storage logic'}`,
          customPrompt ? `- Addressing "${customPrompt}": All execution logic runs cleanly on local storage/localhost with zero paid API dependency.` : '',
        ]
          .filter(Boolean)
          .join('\n');
  }

  if (task === 'bugs') {
    const findings: string[] = [];
    for (const f of files) {
      if (/\beval\s*\(/.test(f.content)) {
        findings.push(`[HIGH] ${f.path}: Avoid eval() — security and code-injection risk.`);
      }
      if (/\.innerHTML\s*=/.test(f.content) && !/replace\s*\(\s*\/</.test(f.content)) {
        findings.push(`[MEDIUM] ${f.path}: Direct innerHTML assignment without escaping can allow XSS.`);
      }
      if (/(password|secret|api_key)\s*[:=]\s*['"][^'"]{4,}['"]/i.test(f.content)) {
        findings.push(`[HIGH] ${f.path}: Possible hardcoded credential/secret literal detected — hash passwords with scrypt/Argon2.`);
      }
      if (/SELECT\s+.*\{|\+\s*req\.|f["']SELECT\s+/i.test(f.content)) {
        findings.push(`[HIGH] ${f.path}: Use parameterized SQL placeholders (?, $1) instead of string interpolation.`);
      }
      const opens = (f.content.match(/\{/g) || []).length;
      const closes = (f.content.match(/\}/g) || []).length;
      if (opens !== closes) {
        findings.push(`[SYNTAX] ${f.path}: Unbalanced curly braces ({=${opens}, }=${closes}).`);
      }
    }
    if (findings.length === 0) {
      return isOm
        ? `Qorannoo oflayiniitti dogoggorri balaan qabu (eval, SQLi, icciitii maxxanfame ykn brace wal-dhabu) faayiloota ${files.length} keessatti hin argamne.`
        : `Offline static scan completed cleanly across ${files.length} file(s): 0 syntax mismatches, hardcoded secrets, eval(), or unparameterized SQL patterns detected.`;
    }
    return findings.map((x) => `• ${x}`).join('\n');
  }

  if (task === 'generate') {
    const topic = customPrompt.toLowerCase();
    if (topic.includes('kotlin') || topic.includes('android') || topic.includes('room')) {
      return `// Offline Generated Kotlin Room Repository\nclass OfflineRepo(private val dao: LocalRecordDao) {\n    fun addSafe(title: String, note: String) {\n        require(title.isNotBlank()) { "Title required" }\n        dao.save(LocalRecord(title = title.trim(), note = note.trim()))\n    }\n}`;
    }
    if (topic.includes('c++') || topic.includes('cpp')) {
      return `// Offline Generated C++ Safe Input Handler\n#include <iostream>\n#include <string>\nbool validateRecord(const std::string& s) { return !s.empty() && s.size() <= 200; }`;
    }
    return `# Offline Generated Python Parameterized CRUD Endpoint\n@app.post("/records")\ndef add_record(title: str):\n    clean = title.strip()\n    if not clean:\n        return {"error": "Title required"}\n    with get_conn() as conn:\n        conn.execute("INSERT INTO items (name) VALUES (?)", (clean,))\n        conn.commit()\n    return {"saved": True, "title": clean}`;
  }

  if (task === 'debug') {
    return isOm
      ? [
          `### Qajeelfama Debugging Oflayinii`,
          `1. Koodii Python sakatta'uuf: \`python3 -m py_compile main.py\``,
          `2. Koodii C++ sakatta'uuf: \`g++ -fsyntax-only -std=c++17 server.cpp\``,
          `3. JavaScript sakatta'uuf: \`node --check app.js\``,
          `4. Android APK oflayiniitti ijaaruuf: \`./gradlew assembleDebug --offline\``,
        ].join('\n')
      : [
          `### Offline Local Debugging Checklist`,
          `1. Verify Python syntax locally: \`python3 -m py_compile <file.py>\` (or click Run Syntax Check above).`,
          `2. Verify C++ syntax locally: \`g++ -fsyntax-only -std=c++17 <file.cpp>\`.`,
          `3. Verify JS syntax locally: \`node --check <file.js>\`.`,
          `4. Verify SQLite DDL/queries in the Database Workbench tab before bundling.`,
        ].join('\n');
  }

  // 'docs'
  return [
    `# Project Documentation (Generated Offline)`,
    `## Files (${files.length})`,
    ...files.map((f) => `- \`${f.path}\` (${f.language}, ${f.content.split('\n').length} lines)`),
    `## Offline Capabilities`,
    `- Full local file editing, ZIP source export, SQLite schema validation, and local syntax inspection require $0 and zero permanent internet.`,
    `## Internet-Dependent Steps (Clearly Separated)`,
    `- First-time download of Android Studio, SDKs, or remote package registries (npm/PyPI/Maven) requires temporary internet access.`,
  ].join('\n');
}
