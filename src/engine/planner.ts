import type {
  DependencyGraph,
  ScoredFinding,
  UnfixableItem,
  UpgradeAction,
  UpgradePlan,
} from './types'

interface CandidateUpgrade {
  targetPackageId: string
  targetPackageName: string
  currentVersion: string
  recommendedVersion: string
  ecosystem: DependencyGraph['nodes'][string]['ecosystem']
  isDirectTarget: boolean
  findingIds: Set<string>
  transitivePackages: Set<string>
}

function compareSemverLoose(a: string, b: string): number {
  const pa = a.split(/[^0-9]+/).map((n) => Number(n) || 0)
  const pb = b.split(/[^0-9]+/).map((n) => Number(n) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return a.localeCompare(b)
}

function formatInstallCommand(
  ecosystem: CandidateUpgrade['ecosystem'],
  name: string,
  version: string
): string {
  switch (ecosystem) {
    case 'npm':
      return `npm install ${name}@${version}`
    case 'PyPI':
      return `pip install "${name}>=${version}"`
    case 'Go':
      return `go get ${name}@v${version}`
    case 'Cargo':
      return `cargo update -p ${name} --precise ${version}`
    default:
      return `Upgrade ${name} to ${version}`
  }
}

function buildMitigation(finding: ScoredFinding): string {
  if (finding.kev) {
    return `Active exploitation in CISA KEV: isolate or replace ${finding.packageName}, apply WAF/input filtering immediately, and monitor upstream for a patch.`
  }
  if (finding.isDirect) {
    return `No fixed release published yet. Evaluate replacing ${finding.packageName} or restricting untrusted input reaching vulnerable code paths.`
  }
  return `Transitive package with no upstream fix yet. Audit whether parent package(s) expose the vulnerable code path or swap the parent dependency.`
}

export function buildUpgradePlan(
  graph: DependencyGraph,
  findings: ScoredFinding[]
): UpgradePlan {
  const totalRiskBefore = findings.reduce((sum, f) => sum + f.priorityScore, 0)
  const findingById = new Map(findings.map((f) => [f.id, f]))

  const unfixable: UnfixableItem[] = []
  const fixableFindings: ScoredFinding[] = []

  for (const f of findings) {
    if (f.isFixable) fixableFindings.push(f)
    else {
      unfixable.push({
        findingId: f.id,
        advisoryId: f.advisoryId,
        cveId: f.cveId,
        packageName: f.packageName,
        packageVersion: f.packageVersion,
        priorityScore: f.priorityScore,
        riskTier: f.riskTier,
        mitigation: buildMitigation(f),
      })
    }
  }

  const fixableRiskBefore = fixableFindings.reduce((sum, f) => sum + f.priorityScore, 0)

  // Map each fixable finding to candidate direct upgrade actions
  const candidates = new Map<string, CandidateUpgrade>()

  const upsertCandidate = (
    targetId: string,
    recommendedVersion: string,
    finding: ScoredFinding,
    isDirectTarget: boolean
  ) => {
    const node = graph.nodes[targetId]
    if (!node) return
    const existing = candidates.get(targetId)
    if (!existing) {
      candidates.set(targetId, {
        targetPackageId: targetId,
        targetPackageName: node.name,
        currentVersion: node.version,
        recommendedVersion,
        ecosystem: node.ecosystem,
        isDirectTarget,
        findingIds: new Set([finding.id]),
        transitivePackages: new Set(
          finding.packageId !== targetId ? [`${finding.packageName}@${finding.packageVersion}`] : []
        ),
      })
    } else {
      existing.findingIds.add(finding.id)
      if (finding.packageId !== targetId) {
        existing.transitivePackages.add(`${finding.packageName}@${finding.packageVersion}`)
      }
      if (
        recommendedVersion !== 'latest' &&
        (existing.recommendedVersion === 'latest' ||
          compareSemverLoose(recommendedVersion, existing.recommendedVersion) > 0)
      ) {
        existing.recommendedVersion = recommendedVersion
      }
    }
  }

  for (const f of fixableFindings) {
    if (f.isDirect || f.directAncestors.length === 0) {
      upsertCandidate(f.packageId, f.fixedVersion ?? 'latest', f, true)
    } else {
      // Upgrading any direct ancestor pulling this transitive package (or overriding) addresses it;
      // attribute to each direct ancestor so greedy set-cover picks the ancestor that clears the largest cluster.
      for (const ancestorId of f.directAncestors) {
        const ancestorNode = graph.nodes[ancestorId]
        if (!ancestorNode) continue
        const recVer = ancestorId === f.packageId ? f.fixedVersion ?? 'latest' : 'latest'
        upsertCandidate(ancestorId, recVer, f, true)
      }
    }
  }

  // Greedy weighted set-cover: maximize remaining risk points eliminated per single upgrade
  const remaining = new Set(fixableFindings.map((f) => f.id))
  const usedTargets = new Set<string>()
  const actions: UpgradeAction[] = []
  let cumulativeRisk = 0

  while (remaining.size > 0) {
    let best: CandidateUpgrade | null = null
    let bestRisk = -1
    let bestKev = -1
    let bestCount = -1

    for (const cand of candidates.values()) {
      if (usedTargets.has(cand.targetPackageId)) continue
      let risk = 0
      let kev = 0
      let count = 0
      for (const fid of cand.findingIds) {
        if (!remaining.has(fid)) continue
        const f = findingById.get(fid)!
        risk += f.priorityScore
        if (f.kev) kev++
        count++
      }
      if (count === 0) continue
      const isBetter =
        risk > bestRisk ||
        (risk === bestRisk && kev > bestKev) ||
        (risk === bestRisk && kev === bestKev && count > bestCount) ||
        (risk === bestRisk &&
          kev === bestKev &&
          count === bestCount &&
          best !== null &&
          cand.targetPackageName.localeCompare(best.targetPackageName) < 0)

      if (isBetter) {
        best = cand
        bestRisk = risk
        bestKev = kev
        bestCount = count
      }
    }

    if (!best) break
    usedTargets.add(best.targetPackageId)

    const resolvedIds: string[] = []
    for (const fid of best.findingIds) {
      if (remaining.has(fid)) {
        remaining.delete(fid)
        resolvedIds.push(fid)
      }
    }

    cumulativeRisk += bestRisk
    const pct = totalRiskBefore > 0 ? Math.round((cumulativeRisk / totalRiskBefore) * 1000) / 10 : 0

    actions.push({
      step: actions.length + 1,
      targetPackageId: best.targetPackageId,
      targetPackageName: best.targetPackageName,
      currentVersion: best.currentVersion,
      recommendedVersion: best.recommendedVersion,
      ecosystem: best.ecosystem,
      installCommand: formatInstallCommand(
        best.ecosystem,
        best.targetPackageName,
        best.recommendedVersion
      ),
      resolvedFindingIds: resolvedIds,
      resolvedCount: resolvedIds.length,
      kevResolvedCount: bestKev,
      riskPointsEliminated: bestRisk,
      cumulativeRiskEliminated: cumulativeRisk,
      cumulativeReductionPct: pct,
      isDirectTarget: best.isDirectTarget,
      transitivePackagesCleared: [...best.transitivePackages].sort(),
    })
  }

  const npmSpecs = actions
    .filter((a) => a.ecosystem === 'npm')
    .map((a) => `${a.targetPackageName}@${a.recommendedVersion}`)
  const combinedInstallCommand =
    npmSpecs.length > 0
      ? `npm install ${npmSpecs.join(' ')}`
      : actions.map((a) => a.installCommand).join(' && ')

  const totalRiskAfter = Math.max(0, totalRiskBefore - cumulativeRisk)
  const totalReductionPct =
    totalRiskBefore > 0 ? Math.round((cumulativeRisk / totalRiskBefore) * 1000) / 10 : 0

  return {
    actions,
    unfixable,
    totalRiskBefore,
    totalRiskAfter,
    totalReductionPct,
    fixableRiskBefore,
    combinedInstallCommand,
  }
}
