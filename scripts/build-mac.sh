#!/usr/bin/env bash
set -euo pipefail

# Builds an installable Kaori.app (and a .dmg) for macOS.
#
# Run:  ./scripts/build-mac.sh              (native arch — fastest)
#       ./scripts/build-mac.sh --universal  (Intel + Apple Silicon in one bundle)
#
# Output lands in src-tauri/target/release/bundle/ and is revealed in Finder.
#
# Requirements: Node, Rust (cargo), and Xcode Command Line Tools.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP="$(dirname "$SCRIPT_DIR")"
CORE="$(cd "$DESKTOP/../kaori-core" && pwd)"

AMBER='\033[0;33m'
GREEN='\033[0;32m'
RED='\033[0;31m'
DIM='\033[2m'
RESET='\033[0m'
BOLD='\033[1m'

info() { echo -e "\n${BOLD}==> $*${RESET}"; }
warn() { echo -e "${AMBER}!  $*${RESET}"; }
ok()   { echo -e "${GREEN}ok${RESET} — $*"; }
fail() { echo -e "${RED}✗  $*${RESET}" >&2; exit 1; }

UNIVERSAL=0
for arg in "$@"; do
  case "$arg" in
    --universal) UNIVERSAL=1 ;;
    *) fail "unknown option: $arg (expected --universal)" ;;
  esac
done

# ── Tooling ───────────────────────────────────────────────────────────────────
command -v npm >/dev/null || fail "npm/node not found — install Node."
command -v cargo >/dev/null || fail "cargo not found — install Rust from https://rustup.rs"
xcode-select -p >/dev/null 2>&1 || fail "Xcode Command Line Tools missing — run: xcode-select --install"

TARGET_ARGS=()
if [[ $UNIVERSAL -eq 1 ]]; then
  # A universal binary needs *both* Rust targets present; without them cargo fails deep
  # into the build with a linker error that doesn't mention the missing target.
  for target in x86_64-apple-darwin aarch64-apple-darwin; do
    if ! rustup target list --installed 2>/dev/null | grep -qx "$target"; then
      warn "Rust target $target is not installed — adding it."
      rustup target add "$target"
    fi
  done
  TARGET_ARGS=(--target universal-apple-darwin)
  info "Building a universal binary (Intel + Apple Silicon)"
else
  info "Building for this Mac's architecture ($(uname -m))"
  echo -e "${DIM}   Pass --universal to build one bundle that also runs on Intel Macs.${RESET}"
fi

# ── Dependencies ──────────────────────────────────────────────────────────────
install_if_stale() {
  local dir="$1" name="$2"
  if [[ ! -d "$dir/node_modules" || "$dir/package-lock.json" -nt "$dir/node_modules" ]]; then
    info "Installing $name dependencies"
    npm --prefix "$dir" install --silent
  fi
}
install_if_stale "$CORE" "kaori-core"
install_if_stale "$DESKTOP" "kaori-desktop"

# ── Build kaori-core ──────────────────────────────────────────────────────────
# kaori-desktop resolves `kaori-core` to that package's dist/, so a stale (or missing)
# dist silently ships yesterday's shared logic inside today's app.
info "Building kaori-core"
npm --prefix "$CORE" run build
ok "kaori-core compiled"

# ── Build the app ─────────────────────────────────────────────────────────────
# `tauri build` runs beforeBuildCommand (tsc && vite build) itself, so a type error
# stops the release build rather than shipping past it.
info "Building Kaori (Rust release build — this takes a few minutes)"
cd "$DESKTOP"
# The `[@]+` guard is for macOS's stock bash 3.2, where expanding an empty array under
# `set -u` is an "unbound variable" error rather than expanding to nothing.
npm run tauri build -- ${TARGET_ARGS[@]+"${TARGET_ARGS[@]}"}

# ── Locate the output ─────────────────────────────────────────────────────────
if [[ $UNIVERSAL -eq 1 ]]; then
  BUNDLE_DIR="$DESKTOP/src-tauri/target/universal-apple-darwin/release/bundle"
else
  BUNDLE_DIR="$DESKTOP/src-tauri/target/release/bundle"
fi

APP="$BUNDLE_DIR/macos/Kaori.app"
shopt -s nullglob
DMGS=("$BUNDLE_DIR"/dmg/*.dmg)

info "Output"
[[ -d "$APP" ]] && echo "  $APP  ($(du -sh "$APP" | cut -f1))"
for dmg in ${DMGS[@]+"${DMGS[@]}"}; do
  echo "  $dmg  ($(du -h "$dmg" | cut -f1))"
done
if [[ ! -d "$APP" && ${#DMGS[@]} -eq 0 ]]; then
  fail "build finished but no bundle found under $BUNDLE_DIR"
fi

# ── Installing ────────────────────────────────────────────────────────────────
info "Installing"
echo "  Drag Kaori.app into /Applications, or:"
echo -e "${DIM}    cp -R \"$APP\" /Applications/${RESET}"
echo
# This build isn't code-signed or notarized. Locally-built apps open fine on this Mac,
# but macOS quarantines anything transferred to *another* machine (AirDrop, download,
# USB) and will refuse to open it with a message about a damaged app.
warn "Unsigned build — fine on this Mac."
echo "  Moving it to another Mac trips Gatekeeper. To clear the quarantine there:"
echo -e "${DIM}    xattr -dr com.apple.quarantine /Applications/Kaori.app${RESET}"
echo "  Signing and notarizing (an Apple Developer account) is what avoids that step."

# ── Reveal ────────────────────────────────────────────────────────────────────
if command -v open >/dev/null 2>&1; then
  if [[ ${#DMGS[@]} -gt 0 ]]; then
    open -R "${DMGS[0]}"
  elif [[ -d "$APP" ]]; then
    open -R "$APP"
  fi
fi
