# Privacy Engineering Implementation Runbook

**Scope:** Local-First Privacy Engineering & Automated Consent/DSAR Enforcement Lab  
**Frameworks:** PIPEDA, Ontario PHIPA, Quebec Law 25, CASL, and NIST Privacy Engineering Objectives (*Predictability*, *Manageability*, *Disassociability*)  
**Audience:** Privacy Engineering, Security Architecture, Legal Counsel, and Product Operations

---

## 1. System Data Map (`fideslang` Inventory)

All primary and downstream data stores are declared in [`fides/fideslang/system_data_map.yml`](../fides/fideslang/system_data_map.yml) using the IAB Tech Lab / `fideslang` taxonomy. This inventory serves as the authoritative schema for automated Data Subject Access Requests (DSAR), erasure execution, and retention governance.

| System (`fides_key`) | Type | `fideslang` Data Categories | Primary Data Use | Retention & Erasure Policy | NIST Objective |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `postgres_primary_store` | Database (PostgreSQL 15) | `user.contact.email`, `user.name`, `user.unique_id`, `user.authorization` | `essential.service` | 365 days post-account closure; hard delete with cryptographic audit hash on verified DSAR | Manageability |
| `mongo_document_store` | Database (MongoDB 6) | `user.contact.email`, `user.behavior`, `user.device.cookie_id` | `analytics.reporting` | 90-day rolling window; hard delete by identity key | Disassociability |
| `mautic_marketing_automation` | SaaS (Mautic REST API) | `user.contact.email`, `user.name`, `user.behavior` | `marketing.advertising` | 180 days from last opt-in; immediate API deletion via `mautic_saas_config.yml` on revocation | Predictability & Manageability |
| `chatwoot_customer_support` | SaaS (Chatwoot REST API) | `user.contact.email`, `user.name`, `user.unique_id` | `functional.service.support` | 365 days; API deletion or field masking via `chatwoot_saas_config.yml` on verified DSAR | Manageability |

### Connector Execution Paths
- **Mautic (`fides/connectors/mautic_saas_config.yml`)**: Resolves identities via `GET /api/contacts?search=email:<email>` and executes erasure via `DELETE /api/contacts/<contact_id>/delete`.
- **Chatwoot (`fides/connectors/chatwoot_saas_config.yml`)**: Resolves identities via `GET /api/v1/accounts/<account_id>/contacts/search?q=<email>` and supports both masking (`PUT`) and deletion (`DELETE`) at `/api/v1/accounts/<account_id>/contacts/<contact_id>`.

---

## 2. PIPEDA / Ontario PHIPA / Quebec Law 25 Control Alignment

Each technical control in this repository maps directly to statutory requirements across Canadian jurisdictions and NIST Privacy Engineering Objectives.

| Regulatory Requirement | Applicable Framework(s) | Technical Control Implemented | Verification Mechanism | NIST Objective |
| :--- | :--- | :--- | :--- | :--- |
| **Fail-Closed Default / No Pre-Consent Tracking** | Quebec Law 25 (s. 9.1 privacy-by-default), PIPEDA Principle 3 (Meaningful Consent) | `storefront/consent-gate.js` initializes `window.Fides.consent` to `false` across all non-essential categories and blocks Mautic, Chatwoot, and analytics script injection until opt-in. | Playwright Test 1 (`Pre-Consent Zero-Leak Gate`) asserts `0` tracker requests and `0` non-essential cookies. | Predictability |
| **Dark-Pattern Avoidance & Equal Prominence** | Quebec Law 25, PIPEDA Meaningful Consent Guidelines | `storefront/index.html` renders **Accept Analytics & Marketing** and **Reject Non-Essential** with identical button dimensions, typography, border weight, and contrast. | Visual/DOM inspection + Playwright Test 2 (`Reject Non-Essential Gate`). | Predictability |
| **Global Privacy Control (GPC) Enforcement** | Quebec Law 25 (automated privacy signals), emerging Canadian provincial standards | `storefront/server.js` inspects `Sec-GPC: 1` and `storefront/consent-gate.js` evaluates `navigator.globalPrivacyControl === true`; locks all non-essential trackers off and disables opt-in override. | Playwright Test 3 (`Global Privacy Control Enforcement`) verifies blocked requests and visible GPC-honored state. | Disassociability |
| **Express Opt-In for Commercial Electronic Messages & Marketing Telemetry** | CASL (s. 6), Quebec Law 25 (explicit consent) | Mautic SDK (`/stub/mautic/mtc.js`) and analytics pixel (`/stub/analytics/pixel`) are injected solely after affirmative opt-in; revocation clears non-essential cookies (`mtc_id`, `cw_conversation`, `_lab_analytics`). | Playwright Test 4 (`Post-Opt-In Verification`) + `window.Fides.revokeConsent()` teardown. | Manageability |
| **DSAR Access, Export, and Erasure Propagation** | PIPEDA Principle 9, Ontario PHIPA (s. 52–55 access/correction governance), Quebec Law 25 (right to de-indexation/erasure) | Ethyca Fides orchestrates identity lookup and erasure across PostgreSQL, MongoDB, Mautic, and Chatwoot via declared connectors. | `scripts/seed_synthetic_data.py --target all --verify-erasure <email>` exits non-zero if residual PII exists. | Manageability |
| **Health-Adjacent Channel Isolation** | Ontario PHIPA (custodian safeguards & minimization) | Chatwoot support widget is isolated behind explicit consent and excluded from marketing attribution; no real PHI/PII is ever permitted in non-production environments. | Synthetic-only guard in `scripts/seed_synthetic_data.py` enforcing `@example.com` identities. | Disassociability |

---

## 3. Stakeholder Sign-Off Gates

Production deployment requires formal sign-off across two independent gates: the **Legal & Privacy Gate** and the **Engineering & Security Gate**. Neither gate may waive the other's acceptance criteria.

### Legal & Privacy Gate
- [ ] **System Data Map Approval:** Privacy Officer confirms `fides/fideslang/system_data_map.yml` accurately reflects all data categories, uses, and statutory retention schedules.
- [ ] **Notice & Dark-Pattern Review:** Legal Counsel confirms consent banner copy, granularity, and equal-prominence controls satisfy PIPEDA Meaningful Consent and Quebec Law 25 privacy-by-default rules.
- [ ] **CASL & Marketing Boundary:** Legal confirms Mautic marketing automation receives zero contact or behavioral telemetry prior to express opt-in.
- [ ] **DSAR SLA & Exception Handling:** Retention exceptions (e.g., Ontario PHIPA statutory health record retention vs. marketing erasure) are documented and mapped to Fides policies.

### Engineering & Security Gate
- [ ] **CI Pre-Consent Zero-Leak Gate Passing:** `.github/workflows/pre-consent-gate.yml` passes all 4 Playwright assertions on `main` with `0 pre-consent leaks`.
- [ ] **GPC End-to-End Enforcement:** Both HTTP `Sec-GPC: 1` and `navigator.globalPrivacyControl === true` deterministically block all non-essential scripts and cookies.
- [ ] **Pinned Supply Chain:** All container images in `docker-compose.yml` use explicit version tags (zero `:latest` tags, including pinned `ethyca/fides:2.49.0`).
- [ ] **Secret Hygiene:** `.env.example` contains only actively consumed variables with local-only placeholders; `.env` is excluded by `.gitignore`.
- [ ] **Erasure Verification:** `scripts/seed_synthetic_data.py --target all --verify-erasure jane@example.com` returns exit code `0` after Fides DSAR erasure execution.

---

## 4. 14-Day Rollout Checklist

Structured around four operational phases: **Inform**, **Control**, **Enforce**, and **Demonstrate**.

### Days 1–3: Inform (Inventory & Transparency)
- [ ] Finalize `fides/fideslang/system_data_map.yml` with engineering owners for every relational, document, and SaaS data store.
- [ ] Reconcile data categories (`user.contact.email`, `user.name`, `user.behavior`) against privacy policy disclosures.
- [ ] Validate equal-prominence consent banner text with Legal Counsel (English and French where Quebec Law 25 applies).

### Days 4–7: Control (Consent & DSAR Wiring)
- [ ] Stand up core privacy control plane (`docker compose --profile core up -d`) and verify Fides Admin API (`:8080`) and Privacy Center (`:3001`).
- [ ] Register custom SaaS connectors (`mautic_saas_config.yml`, `chatwoot_saas_config.yml`) and validate `/api/contacts` and `/api/v1/accounts/{account_id}/contacts` connectivity.
- [ ] Integrate `storefront/consent-gate.js` with production tag loading so no third-party SDK executes outside the `window.Fides.consent` gate.

### Days 8–11: Enforce (Automated CI & GPC Gates)
- [ ] Enable `.github/workflows/pre-consent-gate.yml` as a required branch protection check on `main`.
- [ ] Seed synthetic `@example.com` records (`python3 scripts/seed_synthetic_data.py --target all`) in staging and execute end-to-end DSAR access and erasure workflows through Fides.
- [ ] Confirm `scripts/seed_synthetic_data.py --target all --verify-erasure <email>` exits `0` across PostgreSQL, Mautic, and Chatwoot.

### Days 12–14: Demonstrate (Audit Evidence & Production Cutover)
- [ ] Archive Playwright JSON verification reports (`tests/playwright/report.json`) and Fides DSAR execution logs as compliance evidence.
- [ ] Complete both Legal Gate and Engineering Gate sign-offs.
- [ ] Promote consent gate and DSAR connectors to production with continuous synthetic pre-consent monitoring enabled.
