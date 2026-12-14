# ADR-001: Migrating Privacy Control Plane from Ethyca Fides to Probo

## Status
Accepted (December 2026)

## Context
Version 1 of this lab used `ethyca/fides` to model `fideslang` data taxonomies, consent gating, and cross-system DSAR workflows against Canadian privacy requirements (PIPEDA, Ontario PHIPA, Quebec Law 25). Upstream `ethyca/fides` was archived read-only in August 2026.

## Decision
1. **Archive, do not delete:** Preserve the v1 Fides manifests and connectors in `_archive/fides-v1/` to maintain continuity of the original data-mapping and DSAR reasoning.
2. **Adopt `getprobo/probo` (MIT) as the active control plane:** Self-hosted via Docker with native coverage for Third-Party Risk Management (TPRM), DPIAs/TIAs, internal controls, and immutable audit evidence.
3. **Retain deterministic frontend verification:** Keep the existing Playwright pre-consent and GPC zero-leak gate (`tests/playwright/pixel_gate_check.spec.js`) unchanged, and link its CI pass artifacts to Probo controls.
4. **Automate via n8n and MCP:** Use `@probo/n8n-nodes-probo` (GraphQL) for deterministic intake/evidence workflows and Probo's MCP API for human-in-the-loop policy and risk triage.

## Consequences
- Eliminates reliance on an archived upstream dependency.
- Expands lab scope from marketing/CRM consent into full privacy operations (TPRM, DPIAs, control-to-evidence mapping) while keeping $0 licensing cost.
