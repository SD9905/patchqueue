# PatchQueue — Dependency Blast-Radius & Minimal Upgrade Desk

> Turn noisy CVE dumps into a **minimal, exploit-weighted direct upgrade plan** — 100% in your browser, at **$0 cost**, with zero lockfile upload to any server.

**Track:** Cybersecurity · **Event:** BeyondTomorrow Summit — Chapter 02  
**Live Demo:** https://sd9905.github.io/patchqueue/ · **Pitch Deck:** [docs/PatchQueue-Pitch-Deck.pdf](docs/PatchQueue-Pitch-Deck.pdf)

---

## The Problem
Small engineering teams and open-source maintainers run `npm audit` or generate an SBOM and get hit with 70+ undifferentiated alerts. Traditional scanners fail them in three ways:
1. **CVSS ≠ Exploitability:** They scream equally about theoretical bugs and actively exploited vulnerabilities.
2. **Transitive Confusion:** They flag deep transitive libraries without showing *which direct dependency* pulls them in.
3. **No Optimal Fix Order:** Developers don't know which 3–5 upgrades eliminate 90%+ of real risk.

## What PatchQueue Does (60-Second Try-It)
1. Open the live app — the **Payments API** sample (`package-lock.json` v3) loads automatically with live threat intel.
2. Inspect the **Prioritized Vulnerability Queue** and click any row to see its transparent 5-factor 0–100 score breakdown (CVSS + FIRST EPSS + CISA KEV + Blast Radius + Fixability).
3. Switch to **Blast-Radius Graph** (`@xyflow/react`) to trace Root → Direct → Transitive paths and inspect which direct upgrade clears each node.
4. Switch to **Minimal Upgrade Plan** to view the greedy set-cover risk burn-down curve, copy the one-shot `npm install` command, and export a **Markdown PR Checklist**, CSV, or JSON report.
5. Click **Malformed JSON** or **Empty Lockfile** to test crash-free validation diagnostics.

## Architecture

```mermaid
flowchart LR
  A[Lockfile / package.json / CycloneDX JSON] --> B[Strict Browser Parser<br/>src/engine/parsers.ts]
  B --> C[Live Threat Intel Client<br/>src/engine/intel.ts]
  C -->|Batch Query| D[OSV.dev API]
  C -->|CVE Batch| E[FIRST EPSS API]
  C -->|Local Zero-CORS| F[Bundled CISA KEV<br/>1,874 CVEs]
  C --> G[5-Factor Explainable Scorer<br/>src/engine/scorer.ts]
  G --> H[Greedy Set-Cover Planner<br/>src/engine/planner.ts]
  H --> I[Triage Desk + React Flow Graph + Burn-Down Plan + PR Export]
  H -.->|Opt-in 100% Local| J[Transformers.js Brief<br/>Zero LLM API Calls]
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the exact scoring math and set-cover algorithm, and [DEMO.md](DEMO.md) for the live walkthrough script.

## Screenshots

| Triage Desk & KPIs | Interactive Blast-Radius Graph |
| --- | --- |
| ![Triage Desk](docs/screenshots/01-triage-desk.png) | ![Blast-Radius Graph](docs/screenshots/02-blast-radius-graph.png) |

| Minimal-Set Upgrade Plan | Strict Edge-Case Validation |
| --- | --- |
| ![Upgrade Plan](docs/screenshots/03-upgrade-plan.png) | ![Edge-Case Validation](docs/screenshots/04-edge-case-validation.png) |

## Original Engineering vs. Open-Source Components

| Layer | Status | Details |
| --- | --- | --- |
| `src/engine/parsers.ts` | **Original** | Unified graph parser for `package-lock.json` (v2/v3), `package.json`, and CycloneDX 1.3–1.6 SBOMs with BFS depth & ancestor tracking. |
| `src/engine/intel.ts` | **Original** | Live OSV.dev batch + FIRST EPSS client, CVSS v3 vector estimator, and offline fallback. |
| `src/engine/scorer.ts` | **Original** | 5-factor 0–100 explainable priority model with bundled CISA KEV matching. |
| `src/engine/planner.ts` | **Original** | Greedy weighted set-cover minimal upgrade optimizer + unfixable mitigation engine. |
| `src/engine/export.ts` & `ai-brief.ts` | **Original** | Markdown PR checklist, CSV, JSON exporters, deterministic brief, and opt-in Transformers.js runner. |
| UI Shell & Visualization | **Open-Source (Attributed)** | Built on [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) (MIT), `@xyflow/react` (MIT), and Recharts (MIT). See [ATTRIBUTION.md](ATTRIBUTION.md). |

## $0 Cost & Scalability
- **Hosting:** Static Vite bundle on GitHub Pages ($0/month, CDN-cached globally).
- **Compute:** 100% client-side in the user's browser — scales linearly with zero backend servers.
- **Data:** Public OSV.dev, FIRST EPSS, and bundled CISA KEV (57 KB gzipped) — no API keys or rate-limited paid tiers.

## Local Development & Verification

```bash
npm install
npm test        # 11 Vitest unit tests (parsers, KEV/EPSS scorer, set-cover planner, exporters)
npm run build   # TypeScript strict check + Vite production build
npm run preview # Local preview on http://127.0.0.1:4173
```

## Limitations & Roadmap
- **Current scope:** Supports npm `package-lock.json` (v2/v3), `package.json`, and CycloneDX JSON SBOMs; `package.json` alone cannot resolve transitive trees without a lockfile.
- **Roadmap:** Add `yarn.lock`, `pnpm-lock.yaml`, `poetry.lock`, and SPDX 2.3 parsers; emit `package.json` `overrides` patches for pinned transitive fixes; and ship a companion GitHub Action that comments the PatchQueue Markdown PR checklist automatically on dependency PRs.

## License
MIT — Copyright (c) 2026 Sara Dana. See [LICENSE](LICENSE).
