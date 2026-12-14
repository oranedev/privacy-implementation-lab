# privacy-implementation-lab

Automated privacy engineering lab enforcing fail-closed consent, Global Privacy Control (GPC), and multi-system Data Subject Access & Erasure Requests (DSAR) across **Ethyca Fides**, **Mautic**, **Chatwoot**, and a **Playwright pre-consent verification gate**.

## Problem Statement

Privacy notices and consent banners routinely fail at the network layer: marketing pixels, CRM scripts, and support widgets fire before a user opts in, while deletion requests stop at the primary database and leave personal data orphaned in downstream SaaS tools. Under **PIPEDA**, **Ontario PHIPA**, **Quebec Law 25**, and **CASL**, organizations must prove—not merely assert—that consent is meaningful, opt-out signals are honored, and erasure propagates end-to-end.

This repository provides a reproducible, zero-license-cost technical reference implementation that couples a centralized privacy orchestration layer (**Ethyca Fides**) with deterministic CI/CD verification (**Playwright**) to enforce `0 pre-consent leaks` and auditable cross-system erasure.

## High-Level Architecture

```mermaid
flowchart LR
    User["User Browser / GPC Signal"] --> Storefront["Demo Storefront (:3000/landing)"]
    Storefront --> Gate["Consent Gate Controller (Fail-Closed)"]
    Playwright["Playwright CI Gate (pixel_gate_check)"] -. "Intercepts Pre-Consent Network & Cookies" .-> Storefront

    Gate -- "Opt-In Verified" --> MauticSDK["Mautic Tracking Stub"]
    Gate -- "Opt-In Verified" --> ChatwootSDK["Chatwoot Widget Stub"]

    User -- "DSAR Access / Delete" --> PrivacyCenter["Fides Privacy Center"]
    PrivacyCenter --> FidesCore["Ethyca Fides Core & Admin UI (:8080)"]
    FidesCore -- "SQL Policy" --> Postgres["PostgreSQL (Primary PII)"]
    FidesCore -- "NoSQL Policy" --> Mongo["MongoDB (Document Store)"]
    FidesCore -- "SaaS Connector (/api/contacts)" --> MauticAPI["Mautic REST API"]
    FidesCore -- "SaaS Connector (/api/v1/accounts/{id}/contacts)" --> ChatwootAPI["Chatwoot REST API"]
```

## Component Roles

| Component | Role in Architecture | Key Interface / Standard |
| :--- | :--- | :--- |
| **Ethyca Fides** | Privacy control plane managing consent state, `fideslang` data taxonomy, Privacy Center intake, and DSAR execution/audit logs. | Admin UI (`:8080`), Privacy Center, YAML SaaS Connectors (pinned Docker image) |
| **PostgreSQL & MongoDB** | Primary structured and document data stores holding synthetic customer profiles (`jane@example.com`, `test.client@example.com`). | Native Fides DB connectors |
| **Mautic** | Downstream marketing automation & contact-tagging platform gated behind explicit opt-in and wired for automated DSAR erasure. | REST API (`/api/contacts`) |
| **Chatwoot** | Downstream customer support & conversation platform gated behind explicit opt-in and wired for automated DSAR erasure. | REST API (`/api/v1/accounts/{id}/contacts`) |
| **Playwright** | Deterministic browser-level verification gate run locally and in GitHub Actions to assert zero trackers, network calls, or non-essential cookies before consent. | Network interception, Cookie API, `Sec-GPC` header simulation |

## Control-to-Artifact Mapping

| Regulatory / Engineering Objective | Control Requirement | Repository Artifact |
| :--- | :--- | :--- |
| **PIPEDA Principle 4.3 / Law 25** | Meaningful, explicit opt-in prior to non-essential tracking; equal-prominence reject control (no dark patterns). | `storefront/consent-gate.js`, `storefront/index.html` |
| **NIST Predictability & Disassociability** | Machine-readable data inventory tagging `user.contact.email` and `user.name` across primary and downstream systems. | `fides/fideslang/system_data_map.yml` |
| **PIPEDA Principle 4.9 / PHIPA / NIST Manageability** | Verifiable access export (`fides_uploads`) and automated cross-system deletion across Postgres, Mautic, and Chatwoot. | `fides/connectors/mautic_saas_config.yml`, `fides/connectors/chatwoot_saas_config.yml`, `scripts/seed_synthetic_data.py` |
| **Demonstrable Accountability (CI/CD)** | Automated regression gate blocking merges if any tracker fires pre-consent or under GPC. | `tests/playwright/pixel_gate_check.spec.js`, `.github/workflows/pre-consent-gate.yml` |
| **Governance & Rollout Operations** | Legal vs. Engineering sign-off gates and 14-day deployment checklist (*Inform, Control, Enforce, Demonstrate*). | `docs/IMPLEMENTATION_RUNBOOK.md` |

## Repository Structure

```text
privacy-implementation-lab/
├── .github/
│   └── workflows/
│       └── pre-consent-gate.yml       # CI workflow enforcing 0 pre-consent leaks on push/PR
├── docs/
│   └── IMPLEMENTATION_RUNBOOK.md      # 4-part client rollout runbook & Legal/Eng sign-off gates
├── fides/
│   ├── connectors/
│   │   ├── chatwoot_saas_config.yml   # Fides SaaS connector for Chatwoot contacts API
│   │   └── mautic_saas_config.yml     # Fides SaaS connector for Mautic contacts API
│   └── fideslang/
│       └── system_data_map.yml        # IAB Tech Lab fideslang system & field taxonomy
├── scripts/
│   └── seed_synthetic_data.py         # Synthetic @example.com seeder & post-DSAR erasure verifier
├── storefront/
│   ├── consent-gate.js                # Fail-closed Fides consent & GPC enforcement script
│   ├── index.html                     # Demo storefront landing page with non-dark-pattern banner
│   └── server.js                      # Local HTTP server + deterministic downstream stubs
├── tests/
│   └── playwright/
│       ├── package.json
│       ├── pixel_gate_check.spec.js   # Pre-consent, Reject, GPC, and Post-Opt-In assertions
│       └── playwright.config.js
├── .env.example                       # Strictly enforced local environment variables only
├── .gitignore
├── docker-compose.yml                 # Pinned Fides, Postgres, MongoDB, Mautic, Chatwoot, Storefront
└── README.md
```

## Local Quickstart

### Prerequisites
- Docker Engine & Docker Compose v2
- Node.js 20+ (for local storefront and Playwright suite)
- Python 3.10+ (for synthetic data seeding and erasure verification)

### 1. Configure Environment
```bash
cp .env.example .env
```

### 2. Start the Local Stack
```bash
# Start core stack (Ethyca Fides, PostgreSQL, MongoDB, Storefront)
docker compose --profile core up -d

# Optional: include downstream Mautic and Chatwoot containers
docker compose --profile core --profile downstream up -d
```
- **Storefront Landing Page**: `http://localhost:3000/landing`
- **Ethyca Fides Admin UI**: `http://localhost:8080`

### 3. Seed Synthetic Test Data
```bash
python3 scripts/seed_synthetic_data.py --target all
```

### 4. Run the Playwright Pre-Consent Gate
```bash
cd tests/playwright
npm install
npx playwright install chromium
npx playwright test
```

### 5. Execute and Verify Multi-System DSAR Erasure
1. Submit a **Download your Data** or **Delete your Data** request for `test.client@example.com` via the Fides Privacy Center.
2. Approve the request in the Fides Admin UI (`http://localhost:8080`).
3. Verify zero residual records across all connected targets:
```bash
python3 scripts/seed_synthetic_data.py --verify-erasure test.client@example.com
```

## Verification Criteria

| Verification Gate | Test Scenario | Pass Criterion |
| :--- | :--- | :--- |
| **Pre-Consent Zero-Leak Gate** | Fresh browser load of `/landing` with no banner interaction | `0` outbound requests to Mautic, Chatwoot, or analytics endpoints; `0` non-essential cookies set (`0 pre-consent leaks`). |
| **Explicit Reject Gate** | Click **Reject Non-Essential**, reload `/landing` | `0` tracker requests; `0` non-essential cookies persisted across reload. |
| **GPC Signal Enforcement** | Browser sends `Sec-GPC: 1` and `navigator.globalPrivacyControl === true` | Non-essential trackers remain suppressed automatically; UI reflects GPC honored state. |
| **Post-Opt-In Activation** | Click **Accept Analytics & Marketing** (GPC disabled) | Gated Mautic, Chatwoot, and analytics stubs load with HTTP `200`. |
| **DSAR Access Export** | Submit Access request for `jane@example.com` and approve in Fides Admin UI | Structured JSON/CSV package generated in local `fides_uploads` containing mapped fields. |
| **Multi-System DSAR Erasure** | Submit Delete request for `test.client@example.com` and approve in Fides Admin UI | `--verify-erasure` exits `0`, confirming purge/anonymization in PostgreSQL, Mautic, and Chatwoot with an auditable Fides completion log. |

## License

Released under the MIT License for the lab scaffolding, connectors, and verification scripts. Third-party upstream components (`ethyca/fides`, `mautic/mautic`, `chatwoot/chatwoot`, `microsoft/playwright`, `IABTechLab/fideslang`) remain subject to their respective open-source licenses.
