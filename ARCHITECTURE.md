# PatchQueue Technical Architecture

## Design Goals
1. **Zero Data Egress for Lockfiles:** Manifests (`package-lock.json`, `package.json`, CycloneDX JSON) are parsed locally in the browser. Only normalized `(ecosystem, name, version)` tuples are sent to public OSV.dev / FIRST EPSS endpoints.
2. **Deterministic, Auditable Ranking:** Every finding carries a 5-factor 0–100 score breakdown so engineers and auditors can verify *why* it ranked #1.
3. **$0 Infrastructure & Infinite Static Scale:** Pure static Vite bundle deployed on GitHub Pages — zero backend servers, zero database costs, zero API keys.

## Module Map

| Path | Responsibility |
| --- | --- |
| `src/engine/parsers.ts` | Strict parsers for npm `package-lock.json` (v2/v3), `package.json`, and CycloneDX 1.3–1.6 JSON SBOMs; BFS shortest-depth and `directAncestors` computation; typed `ManifestParseError` diagnostics. |
| `src/engine/intel.ts` | Chunked OSV.dev `/v1/querybatch` + concurrency-limited `/v1/vulns/{id}` fetcher, CVSS v3.x vector base-score estimator, FIRST EPSS batch client, and resilient offline fallback. |
| `src/engine/scorer.ts` | 5-factor explainable 0–100 priority scorer + bundled CISA KEV matcher. |
| `src/engine/planner.ts` | Greedy weighted set-cover optimizer finding the fewest direct dependency upgrades that remove the most risk, plus compensating mitigations for unfixable advisories. |
| `src/engine/export.ts` | Deterministic JSON, CSV, and GitHub Markdown PR checklist generators. |
| `src/engine/ai-brief.ts` | Instant deterministic executive summary + opt-in local Transformers.js brief with progress tracking and fallback. |
| `src/features/patchqueue/` | Operational UI: `TriageDesk`, `BlastRadiusGraph` (`@xyflow/react`), `UpgradePlanView` (Recharts), and `PatchQueueApp` shell. |

## Explainable 0–100 Priority Formula

| Factor | Max Points | Formula / Rule |
| --- | ---: | --- |
| **Severity (CVSS)** | 30 | `round((cvss / 10) * 30)` |
| **Exploit Probability (EPSS)** | 25 | `round(min(1, epss^0.55) * 25)` — concave curve gives meaningful weight to top-decile (10%+) real-world EPSS scores |
| **Active Exploitation (CISA KEV)** | 20 | `+20` if CVE appears in CISA KEV catalog, else `0` |
| **Blast Radius & Exposure** | 15 | Direct `8`, Depth 2 `5`, Depth 3+ `3` + `min(7, directAncestors * 2 + min(3, dependents))` |
| **Fix Actionability** | 10 | `+10` if an upstream patched version exists, `+3` if mitigation-only |

**Risk Tiers:** `CRITICAL` (score ≥ 75 or CISA KEV), `HIGH` (55–74), `MEDIUM` (35–54), `LOW` (< 35).

## Greedy Weighted Set-Cover Upgrade Algorithm

1. Separate findings into **fixable** (published `fixedVersion`) and **unfixable** (routed to mitigation guidance).
2. Map every fixable finding to each direct dependency in `directAncestors` (or itself if direct) as a candidate upgrade action.
3. While uncovered fixable findings remain, select the unused direct package upgrade that eliminates the **maximum sum of remaining priority scores** (tie-broken by CISA KEV count, then finding count, then package name).
4. Record cumulative risk burn-down and emit a single copyable `npm install ...` command.
