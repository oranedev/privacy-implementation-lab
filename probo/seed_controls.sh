#!/usr/bin/env bash
# Seed baseline Canadian privacy controls, a DPIA record, and sample TPRM vendors
# into a local self-hosted Probo instance (http://localhost:8080) via the `prb` CLI.
#
# Prerequisites:
#   1. Start Probo: cd probo && docker compose up -d
#   2. Authenticate: prb auth login --host http://localhost:8080
#
# Usage:
#   ./probo/seed_controls.sh
#   ./probo/seed_controls.sh --dry-run

set -euo pipefail

DRY_RUN=false
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=true
fi

PROBO_HOST="${PROBO_HOST:-http://localhost:8080}"
EVIDENCE_REPORT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/tests/playwright/report.json"

run_prb() {
  if [[ "$DRY_RUN" == "true" ]]; then
    printf '[dry-run] prb %s\n' "$*"
  else
    prb "$@"
  fi
}

if [[ "$DRY_RUN" != "true" ]] && ! command -v prb >/dev/null 2>&1; then
  echo "ERROR: 'prb' CLI not found in PATH." >&2
  echo "Install Probo CLI from https://github.com/getprobo/probo or run with --dry-run." >&2
  exit 1
fi

echo "Seeding Probo privacy controls against ${PROBO_HOST}..."

# 1. Internal Controls aligned with PIPEDA, Ontario PHIPA, Quebec Law 25, CASL & NIST
run_prb internal-control create \
  --name "PRIV-01: Fail-Closed Pre-Consent & GPC Enforcement" \
  --category "Privacy Engineering" \
  --description "Blocks all non-essential marketing, chat, and analytics scripts and cookies prior to explicit opt-in or when Sec-GPC: 1 / navigator.globalPrivacyControl is active. Verified in CI by Playwright (0 pre-consent leaks)."

run_prb internal-control create \
  --name "PRIV-02: Multi-System DSAR Access & Erasure Verification" \
  --category "Privacy Operations" \
  --description "Ensures verified data subject access and erasure requests propagate across PostgreSQL and downstream SaaS processors (Mautic, Chatwoot) with automated post-erasure checks."

run_prb internal-control create \
  --name "PRIV-03: Privacy-by-Default & Dark-Pattern Prohibition (Law 25 / PIPEDA)" \
  --category "Consent Governance" \
  --description "Requires equal visual prominence for Accept and Reject consent controls, plain-language disclosure, and zero pre-checked marketing consent boxes."

run_prb internal-control create \
  --name "PRIV-04: Health-Adjacent Channel Isolation (Ontario PHIPA)" \
  --category "Data Minimization" \
  --description "Isolates customer support widgets from marketing attribution pipelines and enforces synthetic @example.com identities in all non-production environments."

# 2. Sample DPIA / EFVP Assessment (Quebec Law 25 s. 3.3 / PIPEDA)
run_prb dpia create \
  --name "DPIA-2026-01: Storefront Telemetry, Mautic Marketing & Chatwoot Support" \
  --description "Evaluates collection of user.contact.email, user.name, and consent-gated behavioral telemetry across Canadian jurisdictions (PIPEDA, Quebec Law 25 EFVP, CASL). Mitigations: fail-closed consent gate, GPC enforcement, and automated Playwright CI verification."

# 3. Sample TPRM Vendors (Downstream Processors)
run_prb vendor create \
  --name "Mautic Marketing Automation (Self-Hosted)" \
  --category "Marketing Automation" \
  --description "Processes synthetic/opted-in contact email and campaign attribution strictly post-consent under CASL and Quebec Law 25."

run_prb vendor create \
  --name "Chatwoot Customer Support (Self-Hosted)" \
  --category "Customer Support" \
  --description "Processes customer support contact profiles and messaging behind explicit consent with isolated PHIPA-adjacent safeguards."

# 4. Optional: Attach Playwright pre-consent gate JSON report if present
if [[ -f "$EVIDENCE_REPORT" ]]; then
  echo "Playwright verification report detected at ${EVIDENCE_REPORT}."
  echo "To attach this artifact to PRIV-01 in Probo, run:"
  echo "  prb evidence upload \"${EVIDENCE_REPORT}\" --internal-control <PRIV-01-CONTROL-ID>"
fi

echo "Probo seed sequence completed."
