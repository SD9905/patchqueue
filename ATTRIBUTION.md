# Attribution & Open-Source Acknowledgments

PatchQueue is original software developed by Sara Dana for **BeyondTomorrow Summit — Chapter 02 (Cybersecurity Track)**. In accordance with the competition rules, every third-party open-source template, library, dataset, and public API used in this project is listed below.

## UI Template & Component Libraries

| Component | Repository / Source | License | How PatchQueue Uses It |
| --- | --- | --- | --- |
| **shadcn-admin** | https://github.com/satnaing/shadcn-admin | MIT | Base Vite + React + Tailwind v4 + shadcn/ui dashboard layout shell, sidebar, header, and theme provider. All demo pages, fake datasets, and auth routes were removed and replaced with PatchQueue. |
| **shadcn/ui** | https://github.com/shadcn-ui/ui | MIT | Accessible Radix UI component primitives (`Card`, `Table`, `Sheet`, `Badge`, `Alert`, `Sidebar`, `Switch`, `Select`). |
| **React Flow (@xyflow/react)** | https://github.com/xyflow/xyflow | MIT | Interactive dependency blast-radius graph with zoom, pan, minimap, and node inspection. |
| **Recharts** | https://github.com/recharts/recharts | MIT | Cumulative risk burn-down area chart in the Minimal Upgrade Plan view. |
| **Lucide React** | https://github.com/lucide-icons/lucide | ISC | UI iconography. |
| **Transformers.js (@huggingface/transformers)** | https://github.com/huggingface/transformers.js | Apache-2.0 | Optional, opt-in in-browser plain-language remediation brief (`Xenova/LaMini-Flan-T5-78M`) with zero external LLM API calls. |
| **Vite / Vitest / Playwright** | https://github.com/vitejs/vite · https://github.com/vitest-dev/vitest · https://github.com/microsoft/playwright | MIT / MIT / Apache-2.0 | Build tooling, unit test runner, and E2E browser verification. |

## Public Threat Intelligence APIs & Datasets ($0 Cost)

| Source | Endpoint / URL | License / Terms | Role in PatchQueue |
| --- | --- | --- | --- |
| **OSV.dev (Google Open Source Vulnerabilities)** | https://api.osv.dev/v1/querybatch | Apache-2.0 / CC-BY-4.0 | Live browser batch vulnerability lookup and advisory metadata across npm, PyPI, Maven, Go, Cargo, and NuGet. |
| **FIRST EPSS API** | https://api.first.org/data/v1/epss | Public API (FIRST.org) | Live 30-day exploitation probability and percentile for matched CVEs. |
| **CISA KEV Catalog** | https://www.cisa.gov/known-exploited-vulnerabilities-catalog | Public Domain (US Gov) | Compact dated snapshot (`src/data/cisa-kev.json`, catalog `2026.12.29`, fetched `2026-12-30`, 1,874 entries) bundled for zero-CORS client-side active-exploitation matching. |
