#!/usr/bin/env bash
# ETHIOPIA SMART NATIONS X (ESN-X)
# Automated Pipeline: ZIP Auto-Extract -> Flatten Wrapper Folder -> Secret Hygiene -> Node.js Verify -> Docker Build -> GitHub Sync -> Server Deploy
# Usage:
#   bash scripts/auto-deploy.sh "path/to/ZIP V9.zip"
#   bash scripts/auto-deploy.sh --scan incoming/     # retroactively processes all past & current ZIPs in folder
#   bash scripts/auto-deploy.sh --watch incoming/    # processes all existing + future ZIPs automatically
# Optional env flags:
#   TARGET_BRANCH=main
#   AUTO_PUSH_GITHUB=false        (set true to commit & push to configured git origin)
#   AUTO_DEPLOY_DOCKER=false      (set true to run docker compose up -d --build)
#   HEALTH_URL=http://127.0.0.1:3000/api/health
#   WATCH_INTERVAL_SEC=10

set -euo pipefail

ARG1="${1:-}"
ARG2="${2:-}"
TARGET_BRANCH="${TARGET_BRANCH:-main}"
AUTO_PUSH_GITHUB="${AUTO_PUSH_GITHUB:-false}"
AUTO_DEPLOY_DOCKER="${AUTO_DEPLOY_DOCKER:-false}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
WATCH_INTERVAL_SEC="${WATCH_INTERVAL_SEC:-10}"
STATE_LOG=".esnx-processed-zips.log"
REPO_ROOT="$(pwd)"

process_batch_dir() {
  local dir="$1"
  if [[ ! -d "$dir" ]]; then
    echo "ERROR: Directory not found: $dir"
    exit 1
  fi
  touch "$STATE_LOG"
  local found=0
  while IFS= read -r zip_file; do
    [[ -f "$zip_file" ]] || continue
    local digest
    digest="$(sha256sum "$zip_file" | awk '{print $1}')"
    if grep -q "^${digest} " "$STATE_LOG"; then
      continue
    fi
    found=$((found + 1))
    echo ">>> Auto-processing ZIP ($found): $zip_file"
    bash "$0" "$zip_file"
    echo "${digest} ${zip_file}" >> "$STATE_LOG"
  done < <(find "$dir" -maxdepth 2 -type f -iname '*.zip' -printf '%T@ %p\n' | sort -n | cut -d' ' -f2-)
  echo "Batch scan complete. Newly processed ZIP(s): $found"
}

if [[ "$ARG1" == "--scan" ]]; then
  process_batch_dir "${ARG2:-incoming}"
  exit 0
fi

if [[ "$ARG1" == "--watch" ]]; then
  WATCH_DIR="${ARG2:-incoming}"
  mkdir -p "$WATCH_DIR"
  echo "=== ESN-X Auto-Watch running on: $WATCH_DIR (every ${WATCH_INTERVAL_SEC}s) ==="
  echo "Processes ALL past ZIPs first, then automatically handles every future ZIP dropped in."
  while true; do
    process_batch_dir "$WATCH_DIR"
    sleep "$WATCH_INTERVAL_SEC"
  done
fi

ZIP_INPUT="$ARG1"

echo "=== ESN-X Automated Build & Deploy Pipeline ==="

if [[ -n "$ZIP_INPUT" ]]; then
  if [[ ! -f "$ZIP_INPUT" ]]; then
    echo "ERROR: ZIP file not found: $ZIP_INPUT"
    exit 1
  fi

  STAGING="$(mktemp -d)"
  trap 'rm -rf "$STAGING"' EXIT

  echo "[1/5] Safely extracting $ZIP_INPUT (blocking path traversal & secrets)..."
  python3 - "$ZIP_INPUT" "$STAGING" <<'PYEOF'
import os, re, shutil, sys, zipfile

zip_path, staging = sys.argv[1], sys.argv[2]
excluded_dirs = {"node_modules", "dist", "dev-dist", ".git", "data", ".aistudio", ".cache", "coverage", "tmp"}
excluded_file_re = re.compile(
    r"^\.env(?!\.example$)|\.(log|tmp|key|pem|p12|pfx|keystore|jks|bak)$|firebase-adminsdk.*\.json$|service[-_]?account.*\.json$|\.DS_Store$",
    re.I,
)

with zipfile.ZipFile(zip_path, "r") as zf:
    members = []
    for info in zf.infolist():
        if info.is_dir():
            continue
        raw = info.filename.replace("\\", "/").lstrip("/")
        parts = [p for p in raw.split("/") if p and p not in (".", "..")]
        if not parts or parts[0] == "__MACOSX":
            continue
        if any(p in excluded_dirs for p in parts):
            continue
        if excluded_file_re.search(parts[-1]):
            continue
        members.append((info, parts))

    if not members:
        print("ERROR: Archive contains no safe extractable files.")
        sys.exit(1)

    first_roots = {p[0] for _, p in members if len(p) > 1}
    strip_root = len(first_roots) == 1 and all(len(p) > 1 for _, p in members)
    root_name = next(iter(first_roots)) if strip_root else ""
    if strip_root:
        print(f"Detected & flattening wrapper folder: {root_name}/")

    extracted = 0
    for info, parts in members:
        rel_parts = parts[1:] if strip_root else parts
        dest = os.path.realpath(os.path.join(staging, *rel_parts))
        if not dest.startswith(os.path.realpath(staging) + os.sep):
            continue
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with zf.open(info, "r") as src, open(dest, "wb") as dst:
            shutil.copyfileobj(src, dst)
        extracted += 1

    print(f"Safely extracted {extracted} file(s) into staging.")
PYEOF

  echo "[2/5] Syncing extracted files into project root (preserving .env & data/)..."
  rsync -a \
    --exclude='.git/' \
    --exclude='data/' \
    --exclude='node_modules/' \
    --exclude='.env' \
    --exclude='.env.local' \
    "$STAGING/" "$REPO_ROOT/"
else
  echo "[1-2/5] No ZIP path provided — validating current workspace."
fi

echo "[3/5] Running Node.js verification (install, typecheck, production build)..."
if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
  node -v
  npm install
  npm run lint
  npm run build
else
  echo "ERROR: Node.js / npm is required for build verification."
  exit 1
fi

echo "[4/5] Checking Docker configuration & image build..."
if command -v docker >/dev/null 2>&1; then
  if [[ -f docker-compose.yml ]]; then
    docker compose config --quiet || echo "WARN: Set required .env variables before running docker compose up."
  fi
  if [[ -f Dockerfile ]]; then
    docker build -t esnx-web:latest -f Dockerfile .
  fi
else
  echo "INFO: Docker CLI not installed on this host — skipped container build."
fi

echo "[5/5] GitHub sync & Server deployment..."
if [[ "$AUTO_PUSH_GITHUB" == "true" ]]; then
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then
      echo "ERROR: Refusing to push because a private .env file is tracked."
      exit 1
    fi
    git add -A
    if ! git diff --cached --quiet; then
      git commit -m "chore: automated ZIP update & build verification"
      git push origin "$TARGET_BRANCH"
    else
      echo "INFO: No file changes to push to GitHub."
    fi
  else
    echo "INFO: Initialize git remote first to enable AUTO_PUSH_GITHUB=true."
  fi
else
  echo "INFO: GitHub push skipped (set AUTO_PUSH_GITHUB=true to auto-push)."
fi

if [[ "$AUTO_DEPLOY_DOCKER" == "true" ]] && command -v docker >/dev/null 2>&1; then
  docker compose up -d --build
  sleep 4
  if command -v curl >/dev/null 2>&1; then
    curl -fsS "$HEALTH_URL" && echo "" && echo "SUCCESS: Server deployed and healthy!"
  fi
else
  echo "INFO: Docker server deploy skipped (set AUTO_DEPLOY_DOCKER=true to auto-deploy)."
fi

echo "=== Pipeline completed cleanly ==="
