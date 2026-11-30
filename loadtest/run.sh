#!/usr/bin/env bash
# Kullanım: ./run.sh seed.js   |   ./run.sh load.js [k6 seçenekleri]
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env.local; set +a
script="$1"; shift
k6 run --summary-export "results/$(basename "$script" .js)-$(date +%Y%m%d-%H%M%S).json" "$@" "$script"
