import { queryThreatIntel } from './intel'
import { parseManifest } from './parsers'
import { buildUpgradePlan } from './planner'
import { getKevMetadata, scoreFindings } from './scorer'
import type { AnalysisReport, CachedSampleIntel } from './types'

export async function analyzeManifest(
  rawText: string,
  options?: {
    filename?: string
    offlineFallback?: CachedSampleIntel
    preferFallback?: boolean
    timeoutMs?: number
  }
): Promise<AnalysisReport> {
  const graph = parseManifest(rawText, options?.filename)
  const intel = await queryThreatIntel(graph, {
    offlineFallback: options?.offlineFallback,
    preferFallback: options?.preferFallback,
    timeoutMs: options?.timeoutMs,
  })

  const findings = scoreFindings(graph, intel.advisoriesByPkg, intel.epssByCve)
  const plan = buildUpgradePlan(graph, findings)
  const kevMeta = getKevMetadata()

  const vulnerablePkgSet = new Set(findings.map((f) => f.packageId))
  let kevCount = 0
  let criticalCount = 0
  let highCount = 0
  let mediumCount = 0
  let lowCount = 0
  for (const f of findings) {
    if (f.kev) kevCount++
    if (f.riskTier === 'CRITICAL') criticalCount++
    else if (f.riskTier === 'HIGH') highCount++
    else if (f.riskTier === 'MEDIUM') mediumCount++
    else lowCount++
  }

  return {
    graph,
    findings,
    plan,
    meta: {
      analyzedAt: new Date().toISOString(),
      intelSource: intel.intelSource,
      kevCatalogVersion: kevMeta.catalogVersion,
      kevFetchedAt: kevMeta.fetchedAt,
      totalPackages: graph.stats.totalPackages,
      directPackages: graph.stats.directPackages,
      transitivePackages: graph.stats.transitivePackages,
      vulnerablePackages: vulnerablePkgSet.size,
      totalFindings: findings.length,
      kevCount,
      criticalCount,
      highCount,
      mediumCount,
      lowCount,
      totalRiskScore: plan.totalRiskBefore,
      apiWarnings: intel.apiWarnings,
    },
  }
}
