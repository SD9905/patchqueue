import type {
  CachedSampleIntel,
  DependencyGraph,
  EpssRecord,
  RawAdvisory,
  RiskTier,
} from './types'

const OSV_BATCH_URL = 'https://api.osv.dev/v1/querybatch'
const OSV_VULN_URL = 'https://api.osv.dev/v1/vulns'
const EPSS_URL = 'https://api.first.org/data/v1/epss'

export interface IntelResult {
  advisoriesByPkg: Record<string, RawAdvisory[]>
  epssByCve: Record<string, EpssRecord>
  intelSource: 'live' | 'cached-fallback'
  apiWarnings: string[]
}

interface OsvBatchResponse {
  results?: Array<{
    vulns?: Array<{ id: string; modified?: string }>
  }>
}

interface OsvVulnDetail {
  id: string
  aliases?: string[]
  summary?: string
  details?: string
  published?: string
  modified?: string
  severity?: Array<{ type: string; score: string }>
  database_specific?: { severity?: string; cvss_score?: number }
  affected?: Array<{
    package?: { name?: string; ecosystem?: string }
    ranges?: Array<{
      type?: string
      events?: Array<{ introduced?: string; fixed?: string }>
    }>
  }>
  references?: Array<{ type?: string; url?: string }>
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Lightweight CVSS v3.x base score estimator from vector string when numeric score is absent.
 */
export function estimateCvssFromVector(vector: string | null): number | null {
  if (!vector) return null
  const num = Number(vector)
  if (!Number.isNaN(num) && num > 0 && num <= 10) return num
  if (!vector.startsWith('CVSS:3')) return null

  const metrics: Record<string, string> = {}
  for (const part of vector.split('/').slice(1)) {
    const [k, v] = part.split(':')
    if (k && v) metrics[k] = v
  }
  const av = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }[metrics.AV ?? 'N'] ?? 0.85
  const ac = { L: 0.77, H: 0.44 }[metrics.AC ?? 'L'] ?? 0.77
  const scopeChanged = metrics.S === 'C'
  const prMap = scopeChanged
    ? { N: 0.85, L: 0.68, H: 0.5 }
    : { N: 0.85, L: 0.62, H: 0.27 }
  const pr = prMap[(metrics.PR ?? 'N') as 'N' | 'L' | 'H'] ?? 0.85
  const ui = { N: 0.85, R: 0.62 }[metrics.UI ?? 'N'] ?? 0.85
  const c = { H: 0.56, L: 0.22, N: 0 }[metrics.C ?? 'N'] ?? 0
  const i = { H: 0.56, L: 0.22, N: 0 }[metrics.I ?? 'N'] ?? 0
  const a = { H: 0.56, L: 0.22, N: 0 }[metrics.A ?? 'N'] ?? 0

  const iss = 1 - (1 - c) * (1 - i) * (1 - a)
  if (iss <= 0) return 0
  const impact = scopeChanged
    ? 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15)
    : 6.42 * iss
  const exploitability = 8.22 * av * ac * pr * ui
  const raw = scopeChanged
    ? Math.min(1.08 * (impact + exploitability), 10)
    : Math.min(impact + exploitability, 10)
  return Math.ceil(raw * 10) / 10
}

function normalizeSeverity(raw?: string, cvssScore?: number): RiskTier {
  const upper = (raw ?? '').toUpperCase()
  if (upper.includes('CRIT')) return 'CRITICAL'
  if (upper.includes('HIGH')) return 'HIGH'
  if (upper.includes('MOD') || upper.includes('MED')) return 'MEDIUM'
  if (upper.includes('LOW')) return 'LOW'
  if (cvssScore !== undefined) {
    if (cvssScore >= 9.0) return 'CRITICAL'
    if (cvssScore >= 7.0) return 'HIGH'
    if (cvssScore >= 4.0) return 'MEDIUM'
    return 'LOW'
  }
  return 'MEDIUM'
}

function parseOsvDetail(detail: OsvVulnDetail, pkgName: string): RawAdvisory {
  const aliases = detail.aliases ?? []
  const cveId = detail.id.startsWith('CVE-')
    ? detail.id
    : aliases.find((a) => a.startsWith('CVE-')) ?? null

  const cvssEntry =
    detail.severity?.find((s) => s.type === 'CVSS_V3') ??
    detail.severity?.find((s) => s.type === 'CVSS_V4') ??
    detail.severity?.[0]
  const cvssVector = cvssEntry?.score ?? null
  const estimated =
    detail.database_specific?.cvss_score ?? estimateCvssFromVector(cvssVector) ?? 0
  const severity = normalizeSeverity(detail.database_specific?.severity, estimated || undefined)
  const cvssScore =
    estimated > 0
      ? estimated
      : severity === 'CRITICAL'
        ? 9.4
        : severity === 'HIGH'
          ? 7.8
          : severity === 'MEDIUM'
            ? 5.5
            : 3.1

  let fixedVersion: string | null = null
  for (const aff of detail.affected ?? []) {
    if (aff.package?.name && aff.package.name.toLowerCase() !== pkgName.toLowerCase()) continue
    for (const range of aff.ranges ?? []) {
      for (const ev of range.events ?? []) {
        if (ev.fixed) {
          fixedVersion = ev.fixed
        }
      }
    }
  }
  if (!fixedVersion) {
    for (const aff of detail.affected ?? []) {
      for (const range of aff.ranges ?? []) {
        for (const ev of range.events ?? []) {
          if (ev.fixed) fixedVersion = ev.fixed
        }
      }
    }
  }

  const references = (detail.references ?? [])
    .map((r) => r.url)
    .filter((u): u is string => typeof u === 'string' && u.startsWith('http'))
    .slice(0, 5)

  return {
    id: detail.id,
    aliases,
    cveId,
    summary:
      detail.summary?.trim() ||
      detail.details?.split('\n')[0]?.trim().slice(0, 180) ||
      `Advisory ${detail.id} affecting ${pkgName}`,
    details: (detail.details ?? '').slice(0, 800),
    severity,
    cvssScore,
    cvssVector,
    fixedVersion,
    references,
    published: detail.published ?? null,
    modified: detail.modified ?? null,
  }
}

async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let index = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++
      results[i] = await worker(items[i])
    }
  })
  await Promise.all(runners)
  return results
}

export async function queryThreatIntel(
  graph: DependencyGraph,
  options?: {
    offlineFallback?: CachedSampleIntel
    timeoutMs?: number
    preferFallback?: boolean
  }
): Promise<IntelResult> {
  const apiWarnings: string[] = []
  const timeoutMs = options?.timeoutMs ?? 12000

  if (options?.preferFallback && options.offlineFallback) {
    return {
      advisoriesByPkg: options.offlineFallback.advisoriesByPkg,
      epssByCve: options.offlineFallback.epssByCve,
      intelSource: 'cached-fallback',
      apiWarnings: ['Running in offline cached mode.'],
    }
  }

  const nodeList = Object.values(graph.nodes).filter((n) => n.ecosystem !== 'unknown')
  const pkgToVulnIds = new Map<string, string[]>()
  const uniqueVulnIds = new Set<string>()

  try {
    // 1. Batch query OSV.dev
    for (let i = 0; i < nodeList.length; i += 100) {
      const chunk = nodeList.slice(i, i + 100)
      const queries = chunk.map((n) => ({
        package: { name: n.name, ecosystem: n.ecosystem },
        version: n.version,
      }))
      const res = await fetchWithTimeout(
        OSV_BATCH_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ queries }),
        },
        timeoutMs
      )
      if (!res.ok) {
        throw new Error(`OSV.dev returned HTTP ${res.status}`)
      }
      const data = (await res.json()) as OsvBatchResponse
      const results = data.results ?? []
      results.forEach((entry, idx) => {
        const pkg = chunk[idx]
        if (!pkg || !entry.vulns?.length) return
        const ids = entry.vulns.map((v) => v.id)
        pkgToVulnIds.set(pkg.id, ids)
        for (const id of ids) uniqueVulnIds.add(id)
      })
    }

    // 2. Fetch unique advisory details (cap concurrency at 8)
    const vulnIdList = [...uniqueVulnIds]
    const detailMap = new Map<string, OsvVulnDetail>()
    await mapConcurrent(vulnIdList, 8, async (id) => {
      try {
        const res = await fetchWithTimeout(
          `${OSV_VULN_URL}/${encodeURIComponent(id)}`,
          { method: 'GET' },
          timeoutMs
        )
        if (res.ok) {
          detailMap.set(id, (await res.json()) as OsvVulnDetail)
        }
      } catch {
        apiWarnings.push(`Could not fetch full details for ${id}; used minimal metadata.`)
      }
    })

    const advisoriesByPkg: Record<string, RawAdvisory[]> = {}
    const uniqueCves = new Set<string>()
    for (const [pkgId, ids] of pkgToVulnIds.entries()) {
      const node = graph.nodes[pkgId]
      const list: RawAdvisory[] = []
      for (const id of ids) {
        const detail = detailMap.get(id)
        if (detail) {
          const parsed = parseOsvDetail(detail, node.name)
          list.push(parsed)
          if (parsed.cveId) uniqueCves.add(parsed.cveId)
        } else {
          list.push({
            id,
            aliases: [],
            cveId: id.startsWith('CVE-') ? id : null,
            summary: `Advisory ${id} affecting ${node.name}@${node.version}`,
            details: '',
            severity: 'MEDIUM',
            cvssScore: 5.5,
            cvssVector: null,
            fixedVersion: null,
            references: [`https://osv.dev/vulnerability/${id}`],
            published: null,
            modified: null,
          })
        }
      }
      if (list.length > 0) advisoriesByPkg[pkgId] = list
    }

    // 3. Batch query FIRST EPSS
    const epssByCve: Record<string, EpssRecord> = {}
    const cveList = [...uniqueCves]
    for (let i = 0; i < cveList.length; i += 40) {
      const chunk = cveList.slice(i, i + 40)
      try {
        const res = await fetchWithTimeout(
          `${EPSS_URL}?cve=${encodeURIComponent(chunk.join(','))}`,
          { method: 'GET' },
          timeoutMs
        )
        if (res.ok) {
          const payload = (await res.json()) as {
            data?: Array<{ cve: string; epss: string; percentile: string; date: string }>
          }
          for (const row of payload.data ?? []) {
            epssByCve[row.cve] = {
              cve: row.cve,
              epss: Number(row.epss) || 0,
              percentile: Number(row.percentile) || 0,
              date: row.date ?? '',
            }
          }
        }
      } catch {
        apiWarnings.push('FIRST EPSS API did not respond in time; EPSS scores defaulted to 0 for this batch.')
      }
    }

    return {
      advisoriesByPkg,
      epssByCve,
      intelSource: 'live',
      apiWarnings,
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error'
    if (options?.offlineFallback) {
      return {
        advisoriesByPkg: options.offlineFallback.advisoriesByPkg,
        epssByCve: options.offlineFallback.epssByCve,
        intelSource: 'cached-fallback',
        apiWarnings: [
          `Live OSV.dev query failed (${reason}); loaded verified offline intelligence snapshot.`,
        ],
      }
    }
    throw new Error(`Threat intelligence lookup failed: ${reason}`)
  }
}
