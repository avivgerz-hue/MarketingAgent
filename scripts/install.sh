#!/usr/bin/env sh
# MarketingAgent installer for macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/avivgerz-hue/MarketingAgent/main/scripts/install.sh | sh
#   curl -fsSL .../install.sh | sh -s -- --agent claude     # one tool only (default: all)
#
# It clones the repository to ~/.marketingagent, installs and builds it, puts a `marketingagent`
# command in ~/.local/bin, and installs the skill for your coding agents. Nothing needs sudo.
# Variables: MARKETINGAGENT_HOME (where to install), MARKETINGAGENT_REPO (git url), MARKETINGAGENT_REF (branch or tag).
set -eu

HOME_DIR="${MARKETINGAGENT_HOME:-$HOME/.marketingagent}"
REPO="${MARKETINGAGENT_REPO:-https://github.com/avivgerz-hue/MarketingAgent.git}"
REF="${MARKETINGAGENT_REF:-main}"
BIN_DIR="${MARKETINGAGENT_BIN:-$HOME/.local/bin}"
AGENT="all"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --agent) AGENT="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

need() { command -v "$1" >/dev/null 2>&1 || { echo "$1 is required. $2" >&2; exit 1; }; }
need git "Install git from https://git-scm.com"
need node "Install Node 22 or newer from https://nodejs.org"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 22 ] || { echo "Node 22 or newer is required (found $(node -v))." >&2; exit 1; }
if ! command -v pnpm >/dev/null 2>&1; then
  need corepack "Install pnpm 10: npm install -g pnpm@10.28.0"
  corepack enable >/dev/null 2>&1 || true
  corepack prepare pnpm@10.28.0 --activate
fi

if [ -d "$HOME_DIR/.git" ]; then
  echo "Updating $HOME_DIR"
  git -C "$HOME_DIR" fetch --quiet origin "$REF"
  git -C "$HOME_DIR" checkout --quiet FETCH_HEAD
else
  echo "Cloning into $HOME_DIR"
  git clone --quiet --filter=blob:none "$REPO" "$HOME_DIR"
  git -C "$HOME_DIR" checkout --quiet "$REF"
fi

cd "$HOME_DIR"
pnpm install --frozen-lockfile
pnpm build

mkdir -p "$BIN_DIR"
cat > "$BIN_DIR/marketingagent" <<SHIM
#!/usr/bin/env sh
exec node "$HOME_DIR/packages/cli/bin/marketingagent.mjs" "\$@"
SHIM
chmod +x "$BIN_DIR/marketingagent"

"$BIN_DIR/marketingagent" install-skill --agent "$AGENT" --scope user

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) echo "Add $BIN_DIR to your PATH:  export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac
echo
"$BIN_DIR/marketingagent" doctor || echo "Run: marketingagent doctor --fix"
