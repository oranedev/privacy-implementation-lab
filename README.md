# privacy-implementation-lab

[![Pre-Consent & GPC Verification Gate](https://github.com/oranedev/privacy-implementation-lab/actions/workflows/pre-consent-gate.yml/badge.svg?branch=main)](https://github.com/oranedev/privacy-implementation-lab/actions/workflows/pre-consent-gate.yml)

Automated privacy engineering lab enforcing fail-closed consent, Global Privacy Control (GPC), and privacy operations (Third-Party Risk Management, DPIAs/TIAs, internal controls, and immutable audit evidence) across **Probo** (`getprobo/probo`, MIT), **n8n**, **MCP**, and a deterministic **Playwright pre-consent verification gate**.

> **Architecture Decision ([ADR-001](./docs/ADR-001-fides-to-probo.md)):** Upstream `ethyca/fides` was archived read-only in August 2026. The active privacy control plane has migrated to self-hosted **Probo** (`probo/docker-compose.yml`), while the original v1 `fideslang` data map and SaaS connectors are preserved in [`_archive/fides-v1/`](./_archive/fides-v1/) for audit continuity.

## Problem Statement

Privacy notices and consent banners routinely fail at the network layer: marketing pixels, CRM scripts, and support widgets fire before a user opts in, while vendor assessments, DPIAs, and audit evidence live in disconnected spreadsheets. Under **PIPEDA**, **Ontario PHIPA**, **Quebec Law 25**, and **CASL**, organizations must prove—not merely assert—that consent is meaningful, opt-out signals are honored, downstream processors are governed, and erasure or verification evidence is auditable.

This repository provides a reproducible, zero-license-cost technical reference implementation that couples a self-hosted privacy & GRC control plane (**Probo**) with deterministic CI/CD verification (**Playwright**) to enforce `0 pre-consent leaks` and link CI verification artifacts directly to compliance controls.

## High-Level Architecture

```mermaid
flowchart LR
    User["User Browser / GPC Signal"] --> Storefront["Demo Storefront (:3000/landing)"]
    Storefront --> Gate["Consent Gate Controller (Fail-Closed)"]
    Playwright["Playwright CI Gate (pixel_gate_check)"] -. "Intercepts Pre-Consent Network & Cookies" .-> Storefront

    Gate -- "Opt-In Verified" --> MauticSDK["Mautic Tracking Stub"]
    Gate -- "Opt-In Verified" --> ChatwootSDK["Chatwoot Widget Stub"]
    Gate -- "Opt-In Verified" --> AnalyticsPixel["Analytics Pixel Stub"]

    Playwright -- "prb evidence upload (report.json)" --> Probo["Probo Control Plane (:8080)"]
    CLI["prb CLI (probo/seed_controls.sh)"] -- "Controls, DPIA & Vendors" --> Probo
    N8N["n8n TPRM Intake (@probo/n8n-nodes-probo)"] -- "GraphQL API" --> Probo
    MCP["Claude / Cursor (Read-First MCP)"] -- "/api/mcp/v1 (OAuth 2.0)" --> Probo

    Probo --> ProboPG["PostgreSQL 16 (GRC State)"]
    Probo --> ProboS3["SeaweedFS S3 (Audit Evidence)"]
```

## Component Roles

| Component | Role in Architecture | Key Interface / Standard |
| :--- | :--- | :--- |
| **Probo (`getprobo/probo`, MIT)** | Active privacy & GRC control plane managing internal controls, DPIAs/TIAs, TPRM vendor registry, and immutable audit evidence. | Admin UI (`:8080`), `prb` CLI, GraphQL API, Streamable HTTP MCP (`/api/mcp/v1`) |
| **Storefront Consent Gate** | Fail-closed demo landing page with equal-prominence **Accept** / **Reject** controls, HTTP `Sec-GPC: 1` and `navigator.globalPrivacyControl` enforcement, and offline tracker stubs. | `http://localhost:3000/landing`, `window.Fides.consent` |
| **Playwright CI Gate** | Deterministic browser verification suite run locally and in GitHub Actions (SHA-256 repo checkout) asserting zero trackers or non-essential cookies before consent. | Network interception, Cookie API, `Sec-GPC` header simulation, `report.json` |
| **n8n TPRM Intake Workflow** | Automated vendor intake pipeline classifying Canadian privacy triggers (Law 25 EFVP, Ontario PHIPA, PIPEDA TIA) and creating Probo vendor + DPIA review tasks. | Webhook (`POST /tprm-intake`), `@probo/n8n-nodes-probo` (GraphQL) |
| **Probo Read-First MCP** | Human-in-the-loop AI triage configuration for Claude / Cursor to inspect controls, risks, vendors, and evidence without unapproved writes. | `http://localhost:8080/api/mcp/v1` (OAuth 2.0 discovery) |
| **Synthetic Data & Downstream Lab** | Optional legacy/downstream stack (PostgreSQL, MongoDB, Mautic, Chatwoot) and synthetic `@example.com` seeder/erasure verifier for end-to-end DSAR testing. | `docker-compose.yml`, `scripts/seed_synthetic_data.py`, `_archive/fides-v1/` |

## Control-to-Artifact Mapping

| Regulatory / Engineering Objective | Control Requirement | Repository Artifact |
| :--- | :--- | :--- |
| **PIPEDA Principle 4.3 / Law 25** | Meaningful, explicit opt-in prior to non-essential tracking; equal-prominence reject control (no dark patterns). | `storefront/consent-gate.js`, `storefront/index.html` |
| **Quebec Law 25 (EFVP) / PIPEDA TPRM** | Centralized internal controls (`PRIV-01`–`PRIV-04`), DPIA/TIA assessments, and automated vendor intake triage. | `probo/docker-compose.yml`, `probo/seed_controls.sh`, `workflows/n8n/tprm-intake-to-probo.json` |
| **Human-in-the-Loop Risk Governance** | Read-first MCP connectivity for policy, control, and vendor review with explicit human approval on mutations. | `mcp/probo-mcp-config.example.json` |
| **PIPEDA Principle 4.9 / PHIPA / NIST Manageability** | Synthetic-only `@example.com` testing and automated cross-system erasure checks (`--verify-erasure`), preserving v1 `fideslang` taxonomy for continuity. | `scripts/seed_synthetic_data.py`, `_archive/fides-v1/fideslang/system_data_map.yml` |
| **Demonstrable Accountability (CI/CD)** | Automated regression gate blocking merges if any tracker fires pre-consent or under GPC; report artifacts linkable to Probo controls. | `tests/playwright/pixel_gate_check.spec.js`, `.github/workflows/pre-consent-gate.yml` |
| **Governance & Rollout Operations** | Legal vs. Engineering sign-off gates, architecture migration rationale, and 14-day deployment checklist (*Inform, Control, Enforce, Demonstrate*). | `docs/IMPLEMENTATION_RUNBOOK.md`, `docs/ADR-001-fides-to-probo.md` |

## Repository Structure

```text
privacy-implementation-lab/
├── .github/
│   └── workflows/
│       └── pre-consent-gate.yml       # SHA-256-compatible CI workflow enforcing 0 pre-consent leaks
├── _archive/
│   └── fides-v1/                      # Preserved v1 fideslang data map & Mautic/Chatwoot SaaS connectors
│       ├── connectors/
│       │   ├── chatwoot_saas_config.yml
│       │   └── mautic_saas_config.yml
│       └── fideslang/
│           └── system_data_map.yml
├── docs/
│   ├── ADR-001-fides-to-probo.md      # Deprecation of ethyca/fides, continuity & Probo decision
│   └── IMPLEMENTATION_RUNBOOK.md      # Probo + Canadian privacy control alignment & 14-day rollout
├── mcp/
│   └── probo-mcp-config.example.json  # Read-first MCP client config for Claude / Cursor
├── probo/
│   ├── docker-compose.yml             # Self-hosted Probo + Postgres 16 + SeaweedFS S3 (localhost:8080)
│   └── seed_controls.sh               # prb CLI script seeding PRIV-01..04, DPIA & TPRM vendors
├── scripts/
│   └── seed_synthetic_data.py         # Synthetic @example.com seeder & --verify-erasure CLI
├── storefront/
│   ├── consent-gate.js                # Fail-closed Fides-compatible consent & GPC controller
│   ├── index.html                     # Non-dark-pattern demo storefront landing page
│   └── server.js                      # Local HTTP server + deterministic offline tracker stubs
├── tests/
│   └── playwright/
│       ├── package.json
│       ├── package-lock.json
│       ├── pixel_gate_check.spec.js   # Pre-consent, Reject, GPC & Post-Opt-In assertions
│       └── playwright.config.js
├── workflows/
│   └── n8n/
│       └── tprm-intake-to-probo.json  # Exported n8n TPRM intake workflow (@probo/n8n-nodes-probo)
├── .env.example                       # Strictly enforced local environment variables
├── .gitignore
├── docker-compose.yml                 # Optional legacy/downstream stack (Postgres, Mongo, Mautic, Chatwoot)
├── LICENSE
└── README.md
```

## Local Quickstart

### Prerequisites
- Docker Engine & Docker Compose v2
- Node.js 20+ (for local storefront and Playwright suite)
- Python 3.10+ (for synthetic data seeding and erasure verification)
- Optional: [`prb` CLI](https://github.com/getprobo/probo) for seeding Probo controls and uploading CI evidence

### 1. Start the Self-Hosted Probo Control Plane
```bash
cd probo
docker compose up -d
```
- **Probo Admin UI & GraphQL API**: `http://localhost:8080`
- **Probo MCP Endpoint**: `http://localhost:8080/api/mcp/v1`

### 2. Seed Baseline Canadian Privacy Controls, DPIA & TPRM Vendors
```bash
# Preview commands without mutating state
./probo/seed_controls.sh --dry-run

# Authenticate and seed against local Probo
prb auth login --host http://localhost:8080
./probo/seed_controls.sh
```

### 3. Run the Playwright Pre-Consent Zero-Leak Gate
```bash
# Terminal 1: Start the consent-gated storefront
node storefront/server.js

# Terminal 2: Install and execute the 4-test pre-consent & GPC suite
cd tests/playwright
npm ci
npx playwright install chromium
npx playwright test
```
Optionally upload the generated verification artifact (`tests/playwright/report.json`) to Probo control `PRIV-01`:
```bash
prb evidence upload tests/playwright/report.json --internal-control <PRIV-01-CONTROL-ID>
```

### 4. Wire n8n TPRM Intake & Read-First MCP Triage
- **n8n**: Install the community node `@probo/n8n-nodes-probo` and import [`workflows/n8n/tprm-intake-to-probo.json`](./workflows/n8n/tprm-intake-to-probo.json).
- **MCP**: Copy [`mcp/probo-mcp-config.example.json`](./mcp/probo-mcp-config.example.json) into your Claude or Cursor MCP configuration (uses OAuth 2.0 discovery with no static credentials).

### 5. Optional: Downstream DSAR & Synthetic Erasure Verification
To run the downstream Mautic/Chatwoot/PostgreSQL lab targets and test synthetic erasure verification:
```bash
cp .env.example .env
docker compose --profile core --profile downstream up -d
python3 scripts/seed_synthetic_data.py --target all
python3 scripts/seed_synthetic_data.py --verify-erasure test.client@example.com
```

## Verification Criteria

| Verification Gate | Test Scenario | Pass Criterion |
| :--- | :--- | :--- |
| **Pre-Consent Zero-Leak Gate** | Fresh browser load of `/landing` with no banner interaction | `0` outbound requests to Mautic, Chatwoot, or analytics stubs; `0` non-essential cookies (`0 pre-consent leaks`). |
| **Explicit Reject Gate** | Click **Reject Non-Essential**, reload `/landing` | `0` tracker requests; `0` non-essential cookies persisted across reload. |
| **GPC Signal Enforcement** | Browser sends `Sec-GPC: 1` and `navigator.globalPrivacyControl === true` | Non-essential trackers remain suppressed automatically; UI reflects GPC honored state and disables opt-in override. |
| **Post-Opt-In Activation** | Click **Accept Analytics & Marketing** (GPC disabled) | Gated Mautic, Chatwoot, and analytics stubs load cleanly with HTTP `200`. |
| **Probo Control & TPRM Governance** | Run `probo/seed_controls.sh` and import `tprm-intake-to-probo.json` | `PRIV-01`–`PRIV-04`, DPIA-2026-01, and TPRM vendor records exist in Probo with Playwright `report.json` linkable as evidence. |
| **Multi-System DSAR Erasure** | Run `seed_synthetic_data.py --verify-erasure test.client@example.com` | Exits `0` only when zero residual records remain across PostgreSQL, Mautic, and Chatwoot. |

## License

Released under the MIT License for the lab scaffolding, connectors, workflows, and verification scripts. Third-party upstream components (`getprobo/probo`, `@probo/n8n-nodes-probo`, `microsoft/playwright`, `mautic/mautic`, `chatwoot/chatwoot`, and archived `ethyca/fides` / `IABTechLab/fideslang` manifests) remain subject to their respective open-source licenses.
