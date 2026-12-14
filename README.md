# privacy-implementation-lab

Automated privacy engineering lab enforcing fail-closed consent, Global Privacy Control (GPC), and privacy operations (TPRM, DPIAs/TIAs, internal controls, and immutable audit evidence) across **Probo** (`getprobo/probo`, MIT), **n8n**, **MCP**, and a deterministic **Playwright pre-consent verification gate**.

> **Architecture Decision ([ADR-001](./docs/ADR-001-fides-to-probo.md)):** Upstream `ethyca/fides` was archived read-only in August 2026. The active privacy control plane has migrated to self-hosted **Probo** (`probo/docker-compose.yml`), while the original v1 `fideslang` data map and SaaS connectors are preserved in [`_archive/fides-v1/`](./_archive/fides-v1/) for continuity.

## Problem Statement

Privacy notices and consent banners routinely fail at the network layer: marketing pixels, CRM scripts, and support widgets fire before a user opts in, while vendor assessments, DPIAs, and audit evidence live in disconnected spreadsheets. Under **PIPEDA**, **Ontario PHIPA**, **Quebec Law 25**, and **CASL**, organizations must prove—not merely assert—that consent is meaningful, opt-out signals are honored, third-party processors are governed, and verification evidence is auditable.

This repository provides a reproducible, zero-license-cost technical reference implementation that couples a self-hosted privacy & GRC control plane (**Probo**) with deterministic CI/CD verification (**Playwright**) to enforce `0 pre-consent leaks` and link CI pass artifacts directly to compliance controls.

## High-Level Architecture

```mermaid
flowchart LR
    User["User Browser / GPC Signal"] --> Storefront["Demo Storefront (:3000/landing)"]
    Storefront --> Gate["Consent Gate Controller (Fail-Closed)"]
    Playwright["Playwright CI Gate (pixel_gate_check)"] -. "Intercepts Pre-Consent Network & Cookies" .-> Storefront

    Gate -- "Opt-In Verified" --> MauticSDK["Mautic Tracking Stub"]
    Gate -- "Opt-In Verified" --> ChatwootSDK["Chatwoot Widget Stub"]

    Playwright -- "prb evidence upload (report.json)" --> Probo["Probo Control Plane (:8080)"]
    N8N["n8n TPRM Intake (@probo/n8n-nodes-probo)"] -- "GraphQL API" --> Probo
    MCP["Claude / Cursor (Read-First MCP)"] -- "/api/mcp/v1 (OAuth 2.0)" --> Probo
    Probo --> ProboPG["PostgreSQL 16 (GRC State)"]
    Probo --> ProboS3["SeaweedFS S3 (Audit Evidence)"]
```

## Repository Structure

```text
privacy-implementation-lab/
├── _archive/
│   └── fides-v1/                      # Preserves original fideslang data map & SaaS connectors
├── docs/
│   ├── ADR-001-fides-to-probo.md      # Explains deprecation, continuity & architecture decision
│   └── IMPLEMENTATION_RUNBOOK.md      # Updated for Probo + Canadian privacy controls
├── probo/
│   ├── docker-compose.yml             # Self-hosted Probo stack (localhost:8080)
│   └── seed_controls.sh               # prb CLI script seeding sample controls, DPIA & TPRM vendor
├── workflows/
│   └── n8n/
│       └── tprm-intake-to-probo.json  # Exported n8n workflow using @probo/n8n-nodes-probo
├── mcp/
│   └── probo-mcp-config.example.json  # Read-first MCP client config (Claude / Cursor)
├── scripts/
│   └── seed_synthetic_data.py         # Synthetic @example.com seeder & post-DSAR erasure verifier
├── storefront/                        # Fail-closed consent & GPC demo storefront
├── tests/playwright/                  # Deterministic pre-consent zero-leak gate
└── .github/workflows/
    └── pre-consent-gate.yml           # CI workflow enforcing 0 pre-consent leaks on push/PR
```

## Control-to-Artifact Mapping

| Regulatory / Engineering Objective | Control Requirement | Repository Artifact |
| :--- | :--- | :--- |
| **PIPEDA Principle 4.3 / Law 25** | Meaningful, explicit opt-in prior to non-essential tracking; equal-prominence reject control (no dark patterns). | `storefront/consent-gate.js`, `storefront/index.html` |
| **Quebec Law 25 / PIPEDA TPRM & DPIAs** | Centralized internal controls, DPIA/EFVP register, TPRM vendor onboarding, and immutable evidence store. | `probo/docker-compose.yml`, `probo/seed_controls.sh`, `workflows/n8n/tprm-intake-to-probo.json` |
| **Human-in-the-Loop Risk Triage** | Read-first MCP connectivity for policy, control, and vendor review with human approval on writes. | `mcp/probo-mcp-config.example.json` |
| **Demonstrable Accountability (CI/CD)** | Automated regression gate blocking merges if any tracker fires pre-consent or under GPC. | `tests/playwright/pixel_gate_check.spec.js`, `.github/workflows/pre-consent-gate.yml` |
| **Governance & Rollout Operations** | Legal vs. Engineering sign-off gates and 14-day deployment checklist (*Inform, Control, Enforce, Demonstrate*). | `docs/IMPLEMENTATION_RUNBOOK.md`, `docs/ADR-001-fides-to-probo.md` |

## Local Quickstart

### 1. Start the Self-Hosted Probo Control Plane
```bash
cd probo
docker compose up -d
```
- **Probo Admin UI & API**: `http://localhost:8080`
- **Probo MCP Endpoint**: `http://localhost:8080/api/mcp/v1`

### 2. Seed Baseline Canadian Privacy Controls, DPIA & TPRM Vendors
```bash
prb auth login --host http://localhost:8080
./probo/seed_controls.sh
```
*(Run `./probo/seed_controls.sh --dry-run` to preview all `prb` commands without mutating state.)*

### 3. Run the Playwright Pre-Consent Zero-Leak Gate
```bash
# Terminal 1: Start the consent-gated storefront
node storefront/server.js

# Terminal 2: Run the 4-test pre-consent & GPC verification suite
cd tests/playwright
npm ci
npx playwright install chromium
npx playwright test
```

### 4. Automate TPRM Intake & Read-First MCP Triage
- **n8n**: Install `@probo/n8n-nodes-probo` in n8n and import [`workflows/n8n/tprm-intake-to-probo.json`](./workflows/n8n/tprm-intake-to-probo.json).
- **MCP**: Copy [`mcp/probo-mcp-config.example.json`](./mcp/probo-mcp-config.example.json) into your Claude or Cursor MCP settings.

## License

Released under the MIT License for the lab scaffolding, connectors, workflows, and verification scripts. Third-party upstream components (`getprobo/probo`, `@probo/n8n-nodes-probo`, `microsoft/playwright`, archived `ethyca/fides` manifests) remain subject to their respective open-source licenses.
