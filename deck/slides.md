---
theme: default
title: PatchQueue — Dependency Blast-Radius & Minimal Upgrade Desk
highlighter: shiki
transition: slide-left
---

# PatchQueue
### Dependency Blast-Radius & Minimal Upgrade Desk

Turn noisy CVE dumps into a minimal, exploit-weighted direct upgrade plan — **100% in your browser, at $0 cost**.

BeyondTomorrow Summit — Chapter 02 · Cybersecurity Track · Sara Dana

---

# The Problem: Alert Fatigue vs. Real Exploit Risk

- Small teams run `npm audit` or SBOM scans and get **70+ undifferentiated CVEs**.
- **CVSS ≠ Exploitability:** Theoretical bugs drown out actively exploited CVEs.
- **Transitive Blindness:** Deep transitive alerts hide *which direct dependency* pulls them in.
- **No Optimal Fix Order:** Maintainers waste hours patching low-impact packages first.

---

# The Solution: PatchQueue

1. **Drop any `package-lock.json`, `package.json`, or CycloneDX SBOM** — zero upload to any server.
2. **Live Free Threat Intel:** Queries OSV.dev + FIRST EPSS + bundled CISA KEV (1,874 CVEs).
3. **Explainable 0–100 Priority Score:** Transparent 5-factor breakdown for every finding.
4. **Interactive Blast-Radius Graph:** Trace Root → Direct → Transitive paths in React Flow.
5. **Minimal-Set Upgrade Plan:** Greedy set-cover picks the fewest direct upgrades to eliminate maximum risk, with 1-click Markdown PR checklist export.

---

# Live Product: Triage Desk & Blast-Radius Graph

- Payments API sample: **70 findings across 14/17 packages**, **1 CISA KEV (EPSS 90.7%)**
- **5 minimal direct upgrades** eliminate **100%** of fixable risk (2,975 → 0 pts)

---

# Technical Architecture & Original Engine

- `src/engine/parsers.ts`: Strict v2/v3 lockfile, `package.json`, CycloneDX 1.5 parsers + BFS ancestor graph
- `src/engine/intel.ts`: Chunked OSV.dev + FIRST EPSS client + CVSS v3 vector estimator + offline fallback
- `src/engine/scorer.ts`: 5-factor 0–100 explainable priority model + bundled CISA KEV
- `src/engine/planner.ts`: Greedy weighted set-cover optimizer + unfixable mitigation engine
- Optional **Transformers.js** local plain-language brief — zero external LLM API calls

---

# Privacy-First & $0 Infinite Scalability

- **Zero Server Cost:** Pure static Vite bundle on GitHub Pages ($0/month).
- **Zero Lockfile Egress:** Manifests stay in browser memory; only `(ecosystem, name, version)` tuples query public APIs.
- **Zero API Keys:** OSV.dev, FIRST EPSS, and bundled CISA KEV (57 KB gzipped) work out of the box.

---

# Alignment with BeyondTomorrow Judging Rubric

- **Technical Implementation (25%):** Strict TypeScript, 11 unit tests, Playwright E2E, GitHub Actions CI/CD, live deployment.
- **Innovation & Creativity (20%):** Exploit-weighted set-cover optimization + blast-radius graph (not a chatbot wrapper).
- **Problem Relevance & Impact (20%):** Solves daily software supply-chain triage for solo devs & small teams.
- **Feasibility & Scalability (15%):** $0 static hosting, scales linearly in the browser.
- **UX & Design (10%):** Built on `satnaing/shadcn-admin` (MIT) + React Flow + Recharts.
- **Presentation & Future Potential (10%):** Clear roadmap to CI GitHub Action + SPDX/Yarn/Poetry.

---

# Verification & Edge-Case Resilience

- **11/11 Vitest unit tests** passing in <350ms (parsers, KEV/EPSS math, greedy planner, CSV/JSON/MD exporters).
- **Playwright E2E verified:** 0 console errors, 0 page errors, hash-route reload verified for GitHub Pages.
- **Strict error diagnostics:** Malformed JSON and empty lockfiles surface exact error codes and recovery hints without crashing.

---

# Future Roadmap

1. **Multi-Lockfile Expansion:** `yarn.lock`, `pnpm-lock.yaml`, `poetry.lock`, `Cargo.lock`, and SPDX 2.3.
2. **Automatic Override Patches:** Generate `package.json` `overrides` diffs for pinned transitive fixes.
3. **PatchQueue GitHub Action:** Auto-comment the minimal upgrade PR checklist on every dependency pull request.
4. **Live Repo:** `https://sd9905.github.io/patchqueue/` · MIT License
