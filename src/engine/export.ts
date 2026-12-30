import type { AnalysisReport } from './types'

export function exportToJson(report: AnalysisReport): string {
  return JSON.stringify(
    {
      tool: 'PatchQueue',
      generatedAt: report.meta.analyzedAt,
      project: {
        name: report.graph.rootName,
        version: report.graph.rootVersion,
        format: report.graph.format,
      },
      summary: report.meta,
      upgradePlan: report.plan,
      findings: report.findings,
    },
    null,
    2
  )
}

function csvEscape(val: string | number | boolean | null | undefined): string {
  const s = val == null ? '' : String(val)
  if (/[",\n\r]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"'
  }
  return s
}

export function exportToCsv(report: AnalysisReport): string {
  const header = [
    'PriorityScore',
    'RiskTier',
    'AdvisoryID',
    'CVE',
    'Package',
    'Version',
    'Ecosystem',
    'Exposure',
    'CVSS',
    'EPSS_Pct',
    'CISA_KEV',
    'FixedVersion',
    'DirectAncestors',
    'Summary',
  ]
  const rows = report.findings.map((f) => [
    f.priorityScore,
    f.riskTier,
    f.advisoryId,
    f.cveId ?? '',
    f.packageName,
    f.packageVersion,
    f.ecosystem,
    f.isDirect ? 'Direct' : 'Transitive (depth ' + f.depth + ')',
    f.cvssScore.toFixed(1),
    (f.epssScore * 100).toFixed(2),
    f.kev ? 'YES' : 'NO',
    f.fixedVersion ?? 'No fix',
    f.directAncestors.map((id) => report.graph.nodes[id]?.name ?? id).join('; '),
    f.summary,
  ])
  return [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n') + '\n'
}

export function exportToMarkdownPr(report: AnalysisReport): string {
  const { graph, plan, meta, findings } = report
  const bt = String.fromCharCode(96)
  const fence = bt + bt + bt
  const lines: string[] = []
  lines.push('## PatchQueue Security Remediation Plan — ' + bt + graph.rootName + '@' + graph.rootVersion + bt)
  lines.push('')
  lines.push(
    'Generated ' +
      meta.analyzedAt +
      ' | Intel: ' +
      (meta.intelSource === 'live' ? 'Live OSV.dev + FIRST EPSS' : 'Cached offline snapshot') +
      ' + CISA KEV (' +
      meta.kevCatalogVersion +
      ')'
  )
  lines.push('')
  lines.push('### Executive Summary')
  lines.push(
    '- **Total Findings:** ' +
      meta.totalFindings +
      ' across ' +
      meta.vulnerablePackages +
      ' vulnerable packages (' +
      meta.totalPackages +
      ' total scanned)'
  )
  lines.push(
    '- **CISA KEV (Actively Exploited):** ' +
      meta.kevCount +
      ' | **Critical:** ' +
      meta.criticalCount +
      ' | **High:** ' +
      meta.highCount
  )
  lines.push(
    '- **Minimal Upgrade Set:** **' +
      plan.actions.length +
      ' direct upgrade(s)** eliminate **' +
      plan.totalReductionPct +
      '%** of total risk score (' +
      plan.totalRiskBefore +
      ' → ' +
      plan.totalRiskAfter +
      ')'
  )
  lines.push('')

  if (plan.combinedInstallCommand) {
    lines.push('### Recommended Command')
    lines.push(fence + 'bash')
    lines.push(plan.combinedInstallCommand)
    lines.push(fence)
    lines.push('')
  }

  lines.push('### Prioritized Upgrade Checklist')
  if (plan.actions.length === 0) {
    lines.push('- [x] No direct package upgrades required.')
  } else {
    for (const a of plan.actions) {
      const kevTag = a.kevResolvedCount > 0 ? ' (' + a.kevResolvedCount + ' CISA KEV)' : ''
      const transNote =
        a.transitivePackagesCleared.length > 0
          ? ' — also clears transitive: ' + a.transitivePackagesCleared.join(', ')
          : ''
      lines.push(
        '- [ ] **Step ' +
          a.step +
          ':** Upgrade ' +
          bt +
          a.targetPackageName +
          bt +
          ' (' +
          bt +
          a.currentVersion +
          bt +
          ' → ' +
          bt +
          a.recommendedVersion +
          bt +
          ') — resolves **' +
          a.resolvedCount +
          '** finding(s)' +
          kevTag +
          ', eliminates **' +
          a.riskPointsEliminated +
          ' pts** (cumulative **' +
          a.cumulativeReductionPct +
          '%**)' +
          transNote
      )
    }
  }
  lines.push('')

  if (plan.unfixable.length > 0) {
    lines.push('### Unfixable Findings Requiring Mitigation')
    for (const u of plan.unfixable) {
      lines.push(
        '- **' +
          u.advisoryId +
          '** (' +
          bt +
          u.packageName +
          '@' +
          u.packageVersion +
          bt +
          ', score ' +
          u.priorityScore +
          '): ' +
          u.mitigation
      )
    }
    lines.push('')
  }

  lines.push('### Top Prioritized Findings')
  lines.push('| Score | Tier | Advisory | Package | EPSS | KEV | Fix |')
  lines.push('| ---: | --- | --- | --- | ---: | --- | --- |')
  for (const f of findings.slice(0, 10)) {
    lines.push(
      '| ' +
        f.priorityScore +
        ' | ' +
        f.riskTier +
        ' | ' +
        (f.cveId ?? f.advisoryId) +
        ' | ' +
        bt +
        f.packageName +
        '@' +
        f.packageVersion +
        bt +
        ' | ' +
        (f.epssScore * 100).toFixed(1) +
        '% | ' +
        (f.kev ? 'YES' : 'No') +
        ' | ' +
        (f.fixedVersion ?? 'Mitigate') +
        ' |'
    )
  }
  lines.push('')
  lines.push('_Generated locally in-browser by [PatchQueue](https://sd9905.github.io/patchqueue/) — zero lockfile data leaves your machine._')
  return lines.join('\n')
}
