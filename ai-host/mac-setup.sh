#!/usr/bin/env bash
# Set up an Apple Silicon Mac as Blob's AI host. Safe to run again.
#
#   ./ai-host/mac-setup.sh
#
# Ollama and Whisper run natively for the GPU, bound to localhost, and start at
# login. Docker runs the key-checking proxies that other machines connect to.
set -euo pipefail

WHISPER_VERSION=v1.9.6
WHISPER_PORT=8178
WHISPER_MODEL=ggml-large-v3-turbo.bin
WHISPER_MODEL_SHA256=1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69
MIN_OLLAMA=0.31.2

REPO="$(cd "$(dirname "$0")/.." && pwd)"
AI_HOME="${BLOB_AI_HOME:-$HOME/.blob-ai}"
AGENTS="$HOME/Library/LaunchAgents"
LOGS="$HOME/Library/Logs/blob-ai"

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[[ "$(uname -sm)" == "Darwin arm64" ]] || die "this script is for Apple Silicon Macs; on Linux use docker-compose.ai.yml"
command -v brew >/dev/null || die "install Homebrew first: https://brew.sh"
docker info >/dev/null 2>&1 || die "start Docker Desktop first"
xcode-select -p >/dev/null 2>&1 || die "run: xcode-select --install"

mkdir -p "$AI_HOME" "$AGENTS" "$LOGS"

# install_agent LABEL KEY=VALUE... -- PROGRAM ARGS...
install_agent() {
  local label="$1" plist="$AGENTS/$1.plist"
  shift
  {
    cat <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$label</string>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>$LOGS/$label.log</string>
<key>StandardErrorPath</key><string>$LOGS/$label.log</string>
<key>EnvironmentVariables</key><dict>
XML
    while [[ "$1" != "--" ]]; do
      printf '<key>%s</key><string>%s</string>\n' "${1%%=*}" "${1#*=}"
      shift
    done
    shift
    printf '</dict>\n<key>ProgramArguments</key><array>\n'
    printf '<string>%s</string>\n' "$@"
    printf '</array>\n</dict></plist>\n'
  } >"$plist"
  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  # bootout returns before the old process is gone
  for _ in 1 2 3 4 5; do
    launchctl bootstrap "gui/$UID" "$plist" 2>/dev/null && return
    sleep 1
  done
  die "could not start $label; see $LOGS/$label.log"
}

wait_for() {
  for _ in $(seq 1 60); do
    curl -fsS -o /dev/null "$1" 2>/dev/null && return
    sleep 1
  done
  die "$2 did not start; see $LOGS"
}

say "Settings"
ENV_FILE="$REPO/.env.ai"
[[ -f "$ENV_FILE" ]] || (umask 077 && cat "$REPO/.env.ai.example" >"$ENV_FILE")
if ! grep -q '^AI_API_KEYS=.' "$ENV_FILE"; then
  sed -i '' "s/^AI_API_KEYS=.*/AI_API_KEYS=$(openssl rand -hex 32)/" "$ENV_FILE"
  echo "created a proxy key in $ENV_FILE"
fi
setting() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -1; }
MODEL="$(setting OLLAMA_MODEL)"
EMBED_MODEL="$(setting OLLAMA_EMBED_MODEL)"

say "Ollama"
if [[ ! -f "$AGENTS/com.blob.ollama.plist" ]] &&
  curl -fsS -o /dev/null http://127.0.0.1:11434/api/version 2>/dev/null; then
  echo "already running on this Mac; leaving its settings alone"
else
  brew list ollama >/dev/null 2>&1 || brew install ollama
  install_agent com.blob.ollama \
    OLLAMA_HOST=127.0.0.1:11434 OLLAMA_KEEP_ALIVE=30m OLLAMA_NUM_PARALLEL=2 \
    OLLAMA_FLASH_ATTENTION=1 -- "$(brew --prefix)/bin/ollama" serve
  wait_for http://127.0.0.1:11434/api/version Ollama
fi
VERSION="$(curl -fsS http://127.0.0.1:11434/api/version | sed 's/.*"version":"\([^"]*\)".*/\1/')"
[[ "$(printf '%s\n%s\n' "$MIN_OLLAMA" "$VERSION" | sort -V | head -1)" == "$MIN_OLLAMA" ]] ||
  die "Ollama $VERSION is too old: before $MIN_OLLAMA it ignores the JSON format Blob needs. Update it and run this again."
for name in "${MODEL:-qwen3.5:4b}" "${EMBED_MODEL:-nomic-embed-text}"; do
  curl -fsS http://127.0.0.1:11434/api/pull -d "{\"model\":\"$name\",\"stream\":false}" | grep -q '"success"' ||
    die "could not pull $name"
  echo "ready: $name"
done

say "Whisper"
# Homebrew's whisper.cpp leaves out whisper-server, so build it.
SRC="$AI_HOME/whisper.cpp-$WHISPER_VERSION"
if [[ ! -x "$SRC/build/bin/whisper-server" ]]; then
  command -v cmake >/dev/null || brew install cmake
  [[ -d "$SRC" ]] || git -c advice.detachedHead=false clone --depth 1 --branch "$WHISPER_VERSION" \
    https://github.com/ggml-org/whisper.cpp "$SRC"
  cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=ON
  cmake --build "$SRC/build" --target whisper-server -j
fi
if [[ ! -f "$AI_HOME/$WHISPER_MODEL" ]]; then
  PART="$AI_HOME/$WHISPER_MODEL.part"
  curl -fL --retry 5 -o "$PART" \
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$WHISPER_MODEL"
  echo "$WHISPER_MODEL_SHA256  $PART" | shasum -a 256 -c - ||
    die "the model download is damaged; run this again to fetch it afresh"
  mv "$PART" "$AI_HOME/$WHISPER_MODEL"
fi
install_agent com.blob.whisper -- "$SRC/build/bin/whisper-server" \
  -m "$AI_HOME/$WHISPER_MODEL" -l auto --host 127.0.0.1 --port "$WHISPER_PORT"
wait_for "http://127.0.0.1:$WHISPER_PORT/health" Whisper
echo "ready on localhost:$WHISPER_PORT"

say "Proxies"
docker compose --env-file "$ENV_FILE" -f "$REPO/docker-compose.ai.mac.yml" up -d --build

cat <<DONE

Done. In Blob's .env (and .env.worker), with this Mac's address:

  OLLAMA_BASE_URL=http://<this-mac>:$(setting OLLAMA_PROXY_PORT)
  WHISPER_BASE_URL=http://<this-mac>:$(setting WHISPER_PROXY_PORT)
  OLLAMA_API_KEY and WHISPER_API_KEY = AI_API_KEYS from $ENV_FILE

These addresses are plain HTTP: use them on a trusted network, or put TLS in front.
CLIP is separate: docker-compose.clip.yml with docker-compose.clip.mac.yml.
Both services start when this user logs in, so turn on automatic login if the
Mac restarts unattended.
DONE
