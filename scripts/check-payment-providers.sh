set -eu
if git grep -n -I -P "[\"'](@stripe/[\w./-]+|stripe)[\"']|\bSTRIPE_[A-Z0-9_]+|api\.stripe\.com|@paddle/|[\"'@/]googleapis[\"'/@]|androidpublisher|(?i:steam_\w*(publisher|web_?api)_key)" -- . ':!scripts/check-payment-providers.sh'; then
  echo "Payment provider code and store keys belong in PurePortal Account." >&2
  exit 1
fi
