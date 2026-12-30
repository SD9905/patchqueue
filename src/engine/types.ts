export type Ecosystem = 'npm' | 'PyPI' | 'Maven' | 'Go' | 'Cargo' | 'NuGet' | 'unknown'

export type InputFormat = 'package-lock' | 'package-json' | 'cyclonedx'

export type RiskTier = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'

export interface DependencyNode {
  id: string
  name: string
  version: string
  ecosystem: Ecosystem
  purl: string
  isDirect: boolean
  depth: number
  parents: string[]
  children: string[]
  directAncestors: string[]
}

export interface DependencyGraph {
  rootName: string
  rootVersion: string
  format: InputFormat
  nodes: Record<string, DependencyNode>
  directIds: string[]
  warnings: string[]
  stats: {
    totalPackages: number
    directPackages: number
    transitivePackages: number
    maxDepth: number
  }
}

export type ParseErrorCode =
  | 'EMPTY_INPUT'
  | 'OVERSIZED_INPUT'
  | 'MALFORMED_JSON'
  | 'UNSUPPORTED_SCHEMA'
  | 'EMPTY_LOCKFILE'
  | 'NO_DEPENDENCIES'

export class ManifestParseError extends Error {
  readonly code: ParseErrorCode
  readonly hint: string

  constructor(code: ParseErrorCode, message: string, hint: string) {
    super(message)
    this.name = 'ManifestParseError'
    this.code = code
    this.hint = hint
  }
}

export interface KevMatch {
  cve: string
  vendor: string
  product: string
  name: string
  dateAdded: string
  dueDate: string
  ransomware: string
  requiredAction: string
}

export interface RawAdvisory {
  id: string
  aliases: string[]
  cveId: string | null
  summary: string
  details: string
  severity: RiskTier
  cvssScore: number
  cvssVector: string | null
  fixedVersion: string | null
  references: string[]
  published: string | null
  modified: string | null
}

export interface EpssRecord {
  cve: string
  epss: number
  percentile: number
  date: string
}

export interface ScoreComponent {
  factor: string
  points: number
  maxPoints: number
  reason: string
}

export interface ScoredFinding {
  id: string
  advisoryId: string
  cveId: string | null
  packageId: string
  packageName: string
  packageVersion: string
  ecosystem: Ecosystem
  severity: RiskTier
  cvssScore: number
  epssScore: number
  epssPercentile: number
  kev: KevMatch | null
  isDirect: boolean
  depth: number
  directAncestors: string[]
  dependentCount: number
  fixedVersion: string | null
  isFixable: boolean
  priorityScore: number
  riskTier: RiskTier
  breakdown: ScoreComponent[]
  summary: string
  references: string[]
}

export interface UpgradeAction {
  step: number
  targetPackageId: string
  targetPackageName: string
  currentVersion: string
  recommendedVersion: string
  ecosystem: Ecosystem
  installCommand: string
  resolvedFindingIds: string[]
  resolvedCount: number
  kevResolvedCount: number
  riskPointsEliminated: number
  cumulativeRiskEliminated: number
  cumulativeReductionPct: number
  isDirectTarget: boolean
  transitivePackagesCleared: string[]
}

export interface UnfixableItem {
  findingId: string
  advisoryId: string
  cveId: string | null
  packageName: string
  packageVersion: string
  priorityScore: number
  riskTier: RiskTier
  mitigation: string
}

export interface UpgradePlan {
  actions: UpgradeAction[]
  unfixable: UnfixableItem[]
  totalRiskBefore: number
  totalRiskAfter: number
  totalReductionPct: number
  fixableRiskBefore: number
  combinedInstallCommand: string
}

export interface AnalysisMeta {
  analyzedAt: string
  intelSource: 'live' | 'cached-fallback'
  kevCatalogVersion: string
  kevFetchedAt: string
  totalPackages: number
  directPackages: number
  transitivePackages: number
  vulnerablePackages: number
  totalFindings: number
  kevCount: number
  criticalCount: number
  highCount: number
  mediumCount: number
  lowCount: number
  totalRiskScore: number
  apiWarnings: string[]
}

export interface AnalysisReport {
  graph: DependencyGraph
  findings: ScoredFinding[]
  plan: UpgradePlan
  meta: AnalysisMeta
}

export interface CachedSampleIntel {
  advisoriesByPkg: Record<string, RawAdvisory[]>
  epssByCve: Record<string, EpssRecord>
}
