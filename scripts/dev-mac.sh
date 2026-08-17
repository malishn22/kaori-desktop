#!/usr/bin/env bash
set -euo pipefail

# One-command dev loop for kaori-desktop on macOS: native Tauri window, hot module
# reload on the frontend, and — the part that isn't free — kaori-core recompiling
# automatically whenever you edit it.
#
# Run:  ./scripts/dev-mac.sh          (or  npm run dev:mac )
#
# Why the core watcher matters: kaori-desktop imports `kaori-core`, which resolves to
# that package's built dist/, NOT its src/. Without a watcher, every edit to core
# appears to do nothing — Vite happily hot-reloads stale JavaScript and you debug a
# file that isn't running. This script keeps `tsc --watch` alive alongside Tauri so
# core edits reach the app the same way frontend edits do.
#
# Requirements: Node, Rust (cargo), and Xcode Command Line Tools.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP="$(dirname "$SCRIPT_DIR")"
CORE="$(cd "$DESKTOP/../kaori-core" && pwd)"

AMBER='\033[0;33m'
RED='\033[0;31m'
RESET='\033[0m'
BOLD='\033[1m'

info() { echo -e "${BOLD}==> $*${RESET}"; }
warn() { echo -e "${AMBER}!  $*${RESET}"; }
fail() { echo -e "${RED}✗  $*${RESET}" >&2; exit 1; }

# ── Tooling ───────────────────────────────────────────────────────────────────
command -v npm >/dev/null || fail "npm/node not found — install Node."
command -v cargo >/dev/null || fail "cargo not found — install Rust from https://rustup.rs"
xcode-select -p >/dev/null 2>&1 || fail "Xcode Command Line Tools missing — run: xcode-select --install"

# ── Dependencies ──────────────────────────────────────────────────────────────
# Compared against package-lock.json rather than just testing that node_modules
# exists: a present-but-stale tree resolves most imports fine and then fails on the
# one package that actually changed.
install_if_stale() {
  local dir="$1" name="$2"
  if [[ ! -d "$dir/node_modules" || "$dir/package-lock.json" -nt "$dir/node_modules" ]]; then
    info "Installing $name dependencies"
    npm --prefix "$dir" install --silent
  fi
}
install_if_stale "$CORE" "kaori-core"
install_if_stale "$DESKTOP" "kaori-desktop"

# ── Verify the core link ──────────────────────────────────────────────────────
# kaori-core is a `file:` dependency. npm usually symlinks it, but some versions
# copy instead — and a copy means edits to core never reach the app no matter how
# many times it rebuilds, which is a genuinely baffling thing to debug.
LINK="$DESKTOP/node_modules/kaori-core"
if [[ -e "$LINK" && ! -L "$LINK" ]]; then
  warn "node_modules/kaori-core is a copy, not a symlink — core edits won't reach the app."
  warn "Fixing by relinking."
  rm -rf "$LINK"
  ln -s "../../kaori-core" "$LINK"
fi

# ── Port ──────────────────────────────────────────────────────────────────────
# vite.config.ts pins port 1420 with strictPort, so a leftover dev server doesn't
# fall back to another port — it just dies with an opaque error.
PORT_PID="$(lsof -ti tcp:1420 2>/dev/null || true)"
if [[ -n "$PORT_PID" ]]; then
  warn "Port 1420 is already in use by PID $PORT_PID (an earlier dev server?)."
  read -r -p "   Stop it and continue? [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]] || fail "Port 1420 is required — free it and re-run."
  kill "$PORT_PID" 2>/dev/null || true
  # Give the socket a moment to actually close before Vite claims it.
  for _ in {1..20}; do
    lsof -ti tcp:1420 >/dev/null 2>&1 || break
    sleep 0.25
  done
fi

# ── Build core once, then keep watching it ────────────────────────────────────
# The one-shot build has to finish before Vite starts, or the very first import of
# kaori-core resolves against a missing (or half-written) dist/.
# `test` builds first, so this covers the build too. It takes about a second and means a
# broken scene model surfaces here rather than as odd behaviour in the app.
info "Building and testing kaori-core"
npm --prefix "$CORE" test

info "Watching kaori-core for changes"
npm --prefix "$CORE" run dev &
WATCHER_PID=$!

# Without this the tsc watcher survives ctrl-C and quietly holds the old build,
# so the next run starts against a compiler nobody can see.
cleanup() {
  if kill -0 "$WATCHER_PID" 2>/dev/null; then
    info "Stopping the kaori-core watcher"
    kill "$WATCHER_PID" 2>/dev/null || true
    wait "$WATCHER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

# ── Run ───────────────────────────────────────────────────────────────────────
info "Starting Tauri (first run compiles Rust — expect a few minutes)"
echo
cd "$DESKTOP"
npm run tauri dev
