# Privacy Engineering Implementation Runbook (Probo Control Plane)

**Scope:** Local-First Privacy Engineering, Automated Consent Gate & GRC/TPRM Control Plane  
**Active Control Plane:** Self-Hosted **Probo** (`getprobo/probo`, MIT) — see [ADR-001](./ADR-001-fides-to-probo.md)  
**Frameworks:** PIPEDA, Ontario PHIPA, Quebec Law 25, CASL, and NIST Privacy Engineering Objectives (*Predictability*, *Manageability*, *Disassociability*)  
**Audience:** Privacy Engineering, Security Architecture, Legal Counsel, and Product Operations

---

## 1. Control Plane, Vendor Inventory & Data Map

Following the archival of upstream `ethyca/fides` (August 2026), active privacy governance, Third-Party Risk Management (TPRM), Data Protection Impact Assessments (DPIAs), Transfer Impact Assessments (TIAs), and audit evidence collection operate in **Probo** (`probo/docker-compose.yml`, exposed on `http://localhost:8080`). The original v1 `fideslang` system data map and SaaS connectors remain archived for audit continuity in [`_archive/fides-v1/`](../_archive/fides-v1/).

| Asset / Component | Governance Role | Data Categories (`fideslang` Continuity) | Probo Object Mapping | NIST Objective |
| :--- | :--- | :--- | :--- | :--- |
| **Probo Control Plane** (`localhost:8080`) | Internal controls, DPIA/TIA register, TPRM vendor registry, immutable evidence store | Operational compliance metadata & audit artifacts | Core GRC Platform (`prb` CLI, GraphQL, MCP) | Manageability |
| **Storefront Consent Gate** (`storefront/`) | Fail-closed client-side enforcement of explicit opt-in and Global Privacy Control (GPC) | `user.device.cookie_id`, `user.behavior` (blocked pre-consent) | Internal Control `PRIV-01` + Automated Playwright Evidence | Predictability & Disassociability |
| **PostgreSQL Primary Store** | Authoritative synthetic customer profiles (`@example.com` only) | `user.contact.email`, `user.name`, `user.unique_id` | Internal Control `PRIV-02` (DSAR & Erasure) | Manageability |
| **Mautic Marketing Automation** | Downstream marketing processor gated behind explicit opt-in | `user.contact.email`, `user.name`, `user.behavior` | TPRM Vendor Record + DPIA (`CASL` / `Law 25`) | Predictability |
| **Chatwoot Customer Support** | Downstream live-chat processor gated behind explicit opt-in | `user.contact.email`, `user.name`, `user.unique_id` | TPRM Vendor Record + PHIPA-Adjacent Isolation Control | Disassociability |

### Automation & Human-in-the-Loop Interfaces
- **CLI Seeding & CI Evidence Upload (`probo/seed_controls.sh`)**: Uses the `prb` CLI to seed baseline Canadian privacy controls, a Quebec Law 25 / PIPEDA DPIA record, and a TPRM vendor entry, and supports attaching `tests/playwright/report.json` as verifiable control evidence (`prb evidence upload`).
- **Deterministic TPRM Intake (`workflows/n8n/tprm-intake-to-probo.json`)**: Uses `@probo/n8n-nodes-probo` (GraphQL) to ingest vendor security/privacy intake submissions, create/update Probo vendor records, and open review tasks automatically.
- **Read-First AI Triage (`mcp/probo-mcp-config.example.json`)**: Connects Claude / Cursor to `http://localhost:8080/api/mcp/v1` over Streamable HTTP with OAuth 2.0 discovery in a **read-first** posture for human-in-the-loop policy and risk triage.

---

## 2. PIPEDA / Ontario PHIPA / Quebec Law 25 Control Alignment

| Regulatory Requirement | Applicable Framework(s) | Technical & Governance Control | Verification & Probo Evidence | NIST Objective |
| :--- | :--- | :--- | :--- | :--- |
| **Fail-Closed Default / Privacy by Default** | Quebec Law 25 (s. 9.1), PIPEDA Principle 4.3 | `storefront/consent-gate.js` initializes consent to `false` and blocks Mautic, Chatwoot, and analytics scripts until explicit opt-in. | Playwright Test 1 (`0 pre-consent leaks`) uploaded to Probo control `PRIV-01`. | Predictability |
| **Dark-Pattern Avoidance & Equal Prominence** | Quebec Law 25, PIPEDA Meaningful Consent Guidelines | `storefront/index.html` renders **Accept Analytics & Marketing** and **Reject Non-Essential** with identical prominence, typography, and contrast. | Playwright Test 2 (`Reject Non-Essential Gate`) + Legal UI sign-off. | Predictability |
| **Global Privacy Control (GPC) Enforcement** | Quebec Law 25 (automated privacy signals), emerging provincial standards | `storefront/server.js` (`Sec-GPC: 1`) and `consent-gate.js` (`navigator.globalPrivacyControl === true`) lock non-essential trackers off and disable opt-in override. | Playwright Test 3 (`GPC Enforcement`) attached to Probo control `PRIV-01`. | Disassociability |
| **Express Opt-In & CASL Commercial Telemetry Boundary** | CASL (s. 6), Quebec Law 25 | Mautic SDK and analytics pixel load strictly after affirmative opt-in; revocation tears down scripts and clears non-essential cookies. | Playwright Test 4 (`Post-Opt-In Verification`) + `revokeConsent()` teardown. | Manageability |
| **Privacy Impact Assessments (DPIA / EFVP) & Cross-Border TIAs** | Quebec Law 25 (s. 3.3 / s. 17 EFVP), PIPEDA Accountability | Every new SaaS subprocessor undergoes TPRM intake via `workflows/n8n/tprm-intake-to-probo.json` and receives a Probo DPIA/TIA record before production activation. | Probo TPRM Vendor + DPIA status (`Approved`) prior to release. | Manageability |
| **DSAR Access, Erasure & Health-Adjacent Isolation** | PIPEDA Principle 4.9, Ontario PHIPA (s. 52–55), Quebec Law 25 | Synthetic-only erasure verification (`scripts/seed_synthetic_data.py --verify-erasure <email>`) and strict separation of support channels from marketing attribution. | Non-zero exit gate on residual PII; audit logs retained in Probo. | Manageability & Disassociability |

---

## 3. Stakeholder Sign-Off Gates

Production cutover requires independent approval across both the **Legal & Privacy Gate** and the **Engineering & Security Gate**.

### Legal & Privacy Gate
- [ ] **Probo Control & DPIA Approval:** Privacy Officer reviews seeded controls (`PRIV-01`–`PRIV-04`) and signs off on DPIA/EFVP and cross-border TIA assessments in Probo (`http://localhost:8080`).
- [ ] **TPRM Vendor Registry Sign-Off:** Every downstream processor (Mautic, Chatwoot, analytics) has an approved Probo vendor record with DPA and retention terms documented.
- [ ] **Notice & Dark-Pattern Review:** Legal Counsel confirms equal-prominence consent UI copy meets PIPEDA Meaningful Consent and Quebec Law 25 (EN/FR where applicable).
- [ ] **MCP Governance Posture:** Legal and Security confirm AI assistants connected via `mcp/probo-mcp-config.example.json` operate read-first with human approval required for any control or risk state mutation.

### Engineering & Security Gate
- [ ] **CI Pre-Consent Zero-Leak Gate Passing:** `.github/workflows/pre-consent-gate.yml` is green on `main` with all 4 Playwright assertions passing and `0 pre-consent leaks`.
- [ ] **Evidence Linked to Probo:** CI report artifact (`tests/playwright/report.json`) is uploaded to Probo control `PRIV-01` via `prb evidence upload`.
- [ ] **Pinned Container Supply Chain:** All images in `probo/docker-compose.yml` and root `docker-compose.yml` use explicit pinned tags (zero `:latest`).
- [ ] **Deterministic TPRM Automation:** `workflows/n8n/tprm-intake-to-probo.json` executes cleanly against the local Probo GraphQL endpoint using `@probo/n8n-nodes-probo`.
- [ ] **Secret & Synthetic Data Hygiene:** `.env` is excluded by `.gitignore`; all test identities strictly use `@example.com`.

---

## 4. 14-Day Rollout Checklist

Structured across four operational phases: **Inform**, **Control**, **Enforce**, and **Demonstrate**.

### Days 1–3: Inform (Baseline Inventory & Governance Migration)
- [ ] Review [ADR-001](./ADR-001-fides-to-probo.md) and confirm continuity mapping from `_archive/fides-v1/fideslang/system_data_map.yml` into Probo.
- [ ] Boot the self-hosted Probo control plane (`cd probo && docker compose up -d`) and verify Admin UI availability at `http://localhost:8080`.
- [ ] Run `probo/seed_controls.sh` to populate baseline PIPEDA / PHIPA / Quebec Law 25 controls, DPIA record, and sample TPRM vendor.

### Days 4–7: Control (TPRM Intake, Consent Gate & MCP Wiring)
- [ ] Import `workflows/n8n/tprm-intake-to-probo.json` into n8n with `@probo/n8n-nodes-probo` installed and test vendor intake creation in Probo.
- [ ] Configure read-first MCP access (`mcp/probo-mcp-config.example.json`) for Privacy/Security reviewers conducting risk and policy triage.
- [ ] Verify `storefront/consent-gate.js` enforces fail-closed defaults and GPC suppression across all downstream marketing and support scripts.

### Days 8–11: Enforce (Automated CI Gate & Erasure Verification)
- [ ] Require `.github/workflows/pre-consent-gate.yml` as a mandatory status check on `main`.
- [ ] Execute synthetic seeding and erasure verification (`python3 scripts/seed_synthetic_data.py --verify-erasure test.client@example.com`).
- [ ] Wire CI post-run evidence upload (`prb evidence upload tests/playwright/report.json --internal-control <CONTROL_ID>`) so every merge refreshes Probo audit evidence.

### Days 12–14: Demonstrate (Audit Readiness & Cutover)
- [ ] Export the Probo control-to-evidence package covering `PRIV-01` through `PRIV-04`, active DPIAs, and approved TPRM vendors.
- [ ] Complete both Legal & Privacy Gate and Engineering & Security Gate sign-offs.
- [ ] Promote to production with scheduled weekly Playwright pre-consent audits and automated Probo evidence ingestion.
