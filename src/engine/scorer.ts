import cisaKevData from '@/data/cisa-kev.json'
import type {
  DependencyGraph,
  EpssRecord,
  KevMatch,
  RawAdvisory,
  RiskTier,
  ScoreComponent,
  ScoredFinding,
} from './types'

interface KevCatalogFile {
  source: string
  catalogVersion: string
  dateReleased: string
  fetchedAt: string
  count: number
  entries: Record<
    string,
    {
      vendor: string
      product: string
      name: string
      dateAdded: string
      dueDate: string
      ransomware: string
      requiredAction: string
    }
  >
}

const kevCatalog = cisaKevData as unknown as KevCatalogFile

export function getKevMetadata() {
  return {
    catalogVersion: kevCatalog.catalogVersion,
    dateReleased: kevCatalog.dateReleased,
    fetchedAt: kevCatalog.fetchedAt,
    count: kevCatalog.count,
  }
}

export function lookupKev(cveId: string | null, aliases: string[] = []): KevMatch | null {
  const candidates = [cveId, ...aliases].filter(
    (c): c is string => typeof c === 'string' && c.startsWith('CVE-')
  )
  for (const cve of candidates) {
    const entry = kevCatalog.entries[cve]
    if (entry) {
      return { cve, ...entry }
    }
  }
  return null
}

export function severityFallbackCvss(severity: RiskTier): number {
  switch (severity) {
    case 'CRITICAL':
      return 9.5
    case 'HIGH':
      return 7.8
    case 'MEDIUM':
      return 5.5
    case 'LOW':
      return 2.8
  }
}

export function classifyRiskTier(score: number, hasKev: boolean): RiskTier {
  if (hasKev || score >= 75) return 'CRITICAL'
  if (score >= 55) return 'HIGH'
  if (score >= 35) return 'MEDIUM'
  return 'LOW'
}

export function scoreFindings(
  graph: DependencyGraph,
  advisoriesByPkg: Record<string, RawAdvisory[]>,
  epssByCve: Record<string, EpssRecord>
): ScoredFinding[] {
  const findings: ScoredFinding[] = []

  for (const [pkgId, advisories] of Object.entries(advisoriesByPkg)) {
    const node = graph.nodes[pkgId]
    if (!node) continue

    for (const adv of advisories) {
      const cvss = adv.cvssScore > 0 ? Math.min(10, adv.cvssScore) : severityFallbackCvss(adv.severity)
      const cve = adv.cveId ?? adv.aliases.find((a) => a.startsWith('CVE-')) ?? null
      const epssRec = cve ? epssByCve[cve] : undefined
      const epssScore = epssRec ? Math.max(0, Math.min(1, epssRec.epss)) : 0
      const epssPercentile = epssRec ? Math.max(0, Math.min(1, epssRec.percentile)) : 0
      const kev = lookupKev(cve, adv.aliases)

      // 1. CVSS / Severity (0-30 pts)
      const cvssPoints = Math.round((cvss / 10) * 30)

      // 2. EPSS Exploit Probability (0-25 pts, concave scaling so top-decile 10%+ EPSS scores strongly)
      const epssPoints = epssScore > 0 ? Math.min(25, Math.round(Math.pow(epssScore, 0.55) * 25)) : 0

      // 3. CISA KEV Active Exploitation (0 or 20 pts)
      const kevPoints = kev ? 20 : 0

      // 4. Blast Radius & Exposure (0-15 pts)
      const baseDepthPts = node.isDirect ? 8 : node.depth === 2 ? 5 : 3
      const dependentCount = node.parents.length
      const spreadPts = Math.min(7, node.directAncestors.length * 2 + Math.min(3, dependentCount))
      const exposurePoints = Math.min(15, baseDepthPts + spreadPts)

      // 5. Fix Actionability (3-10 pts)
      const isFixable = Boolean(adv.fixedVersion && adv.fixedVersion.trim().length > 0)
      const fixPoints = isFixable ? 10 : 3

      const priorityScore = Math.min(
        100,
        cvssPoints + epssPoints + kevPoints + exposurePoints + fixPoints
      )
      const riskTier = classifyRiskTier(priorityScore, Boolean(kev))

      const breakdown: ScoreComponent[] = [
        {
          factor: 'Severity (CVSS)',
          points: cvssPoints,
          maxPoints: 30,
          reason: `CVSS ${cvss.toFixed(1)} (${adv.severity})`,
        },
        {
          factor: 'Exploit Probability (EPSS)',
          points: epssPoints,
          maxPoints: 25,
          reason:
            epssScore > 0
              ? `${(epssScore * 100).toFixed(1)}% 30-day exploit probability (P${Math.round(epssPercentile * 100)})`
              : 'No EPSS score published for this advisory',
        },
        {
          factor: 'Active Exploitation (CISA KEV)',
          points: kevPoints,
          maxPoints: 20,
          reason: kev
            ? `Listed in CISA KEV (${kev.dateAdded}); ransomware use: ${kev.ransomware}`
            : 'Not listed in CISA Known Exploited Vulnerabilities catalog',
        },
        {
          factor: 'Blast Radius & Exposure',
          points: exposurePoints,
          maxPoints: 15,
          reason: node.isDirect
            ? `Direct dependency (depth 1, ${dependentCount} internal dependents)`
            : `Transitive at depth ${node.depth}, reachable via ${node.directAncestors.length} direct package(s)`,
        },
        {
          factor: 'Fix Actionability',
          points: fixPoints,
          maxPoints: 10,
          reason: isFixable
            ? `Patched version available (${adv.fixedVersion})`
            : 'No upstream fix version published yet — mitigation required',
        },
      ]

      findings.push({
        id: `${pkgId}::${adv.id}`,
        advisoryId: adv.id,
        cveId: cve,
        packageId: pkgId,
        packageName: node.name,
        packageVersion: node.version,
        ecosystem: node.ecosystem,
        severity: adv.severity,
        cvssScore: cvss,
        epssScore,
        epssPercentile,
        kev,
        isDirect: node.isDirect,
        depth: node.depth,
        directAncestors: node.directAncestors,
        dependentCount,
        fixedVersion: adv.fixedVersion,
        isFixable,
        priorityScore,
        riskTier,
        breakdown,
        summary: adv.summary || `Vulnerability ${adv.id} affecting ${node.name}@${node.version}`,
        references: adv.references,
      })
    }
  }

  findings.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore
    if (Boolean(b.kev) !== Boolean(a.kev)) return b.kev ? 1 : -1
    if (b.epssScore !== a.epssScore) return b.epssScore - a.epssScore
    if (b.cvssScore !== a.cvssScore) return b.cvssScore - a.cvssScore
    return a.id.localeCompare(b.id)
  })

  return findings
}
