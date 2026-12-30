# PatchQueue Demo & Live Jury Walkthrough

Use this exact click path for both the Round 1 demo video and the Round 2 live Google Meet jury presentation (fits cleanly in 90–120 seconds, or expands to 10 minutes with Q&A).

## 90–120 Second Click Path

1. **Triage Desk (`#triage`) — 0:00–0:25**
   - Show the Payments API sample already loaded (`acme-payments-api@2.4.1`).
   - Point to the 4 KPIs: **2,975 Total Risk Score** across **70 findings**, **1 CISA KEV**, **100% Fixable Risk Reduction**, and only **5 Minimal Direct Upgrades**.
   - Click the top finding (`CVE-2021-21315` in `systeminformation@5.3.0`, Score 87, KEV, EPSS 90.7%) to open the **Explainable Score Breakdown** drawer.
2. **Blast-Radius Graph (`#graph`) — 0:25–0:50**
   - Switch to **Blast-Radius Graph** in the left sidebar.
   - Show the animated red edge from Root Application to the CISA KEV node and how shared transitive packages (`lodash`, `qs`) fan out from multiple direct dependencies.
   - Click a transitive node to show the right-hand **Node Inspector** naming the exact direct upgrade that clears it.
3. **Minimal Upgrade Plan & Export (`#plan`) — 0:50–1:15**
   - Switch to **Minimal Upgrade Plan**.
   - Highlight the **One-Shot Remediation Command**, the **Cumulative Risk Burn-Down Curve**, and the 5-step ordered queue.
   - Click **Copy PR Checklist (MD)** to show ready-to-paste GitHub PR remediation output.
4. **Multi-Ecosystem & Edge-Case Validation (`#triage`) — 1:15–1:35**
   - Return to **Triage Desk**, click **CycloneDX SBOM** (shows Log4Shell CISA KEV + Known Ransomware across Maven/PyPI/npm).
   - Click **Malformed JSON** to demonstrate strict, crash-free `MALFORMED_JSON` diagnostics with exact line/column and fix hint.
