import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ManifestParseError,
  analyzeManifest,
  buildDeterministicBrief,
  buildUpgradePlan,
  estimateCvssFromVector,
  exportToCsv,
  exportToJson,
  exportToMarkdownPr,
  lookupKev,
  makePackageId,
  parseManifest,
  scoreFindings,
} from '@/engine'
import { SAMPLE_INTEL_FALLBACK } from '@/data/samples'
import type { DependencyGraph, EpssRecord, RawAdvisory } from '@/engine/types'

const samplesDir = path.resolve(process.cwd(), 'public/samples')
const readSample = (name: string) => readFileSync(path.join(samplesDir, name), 'utf8')

describe('parsers', () => {
  it('parses package-lock.json v3 and builds direct + transitive blast radius', () => {
    const graph = parseManifest(readSample('payments-api-lock.json'), 'payments-api-lock.json')
    expect(graph.format).toBe('package-lock')
    expect(graph.rootName).toBe('acme-payments-api')
    expect(graph.stats.directPackages).toBe(6)
    expect(graph.stats.transitivePackages).toBeGreaterThanOrEqual(10)
    const lodashId = makePackageId('npm', 'lodash', '4.17.20')
    expect(graph.nodes[lodashId].isDirect).toBe(false)
    expect(graph.nodes[lodashId].directAncestors.length).toBeGreaterThanOrEqual(2)
  })

  it('parses CycloneDX 1.5 multi-ecosystem SBOM', () => {
    const graph = parseManifest(readSample('cyclonedx-sbom.json'), 'cyclonedx-sbom.json')
    expect(graph.format).toBe('cyclonedx')
    expect(graph.rootName).toBe('cloud-edge-gateway')
    const log4j = graph.nodes['Maven:org.apache.logging.log4j:log4j-core@2.14.1']
    expect(log4j).toBeDefined()
    expect(log4j.isDirect).toBe(true)
    const urllib3 = graph.nodes['PyPI:urllib3@1.26.4']
    expect(urllib3).toBeDefined()
    expect(urllib3.isDirect).toBe(false)
    expect(urllib3.depth).toBe(2)
  })

  it('parses package.json with semver cleaning and emits lockfile warning', () => {
    const raw = JSON.stringify({
      name: 'mini-app',
      version: '1.0.0',
      dependencies: { lodash: '^4.17.20', express: '~4.17.1' },
    })
    const graph = parseManifest(raw, 'package.json')
    expect(graph.format).toBe('package-json')
    expect(graph.stats.directPackages).toBe(2)
    expect(graph.nodes['npm:lodash@4.17.20']).toBeDefined()
    expect(graph.warnings.length).toBeGreaterThan(0)
  })

  it('rejects malformed JSON with MALFORMED_JSON error code', () => {
    try {
      parseManifest(readSample('malformed-lock.json'), 'malformed-lock.json')
      expect.unreachable('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ManifestParseError)
      expect((err as ManifestParseError).code).toBe('MALFORMED_JSON')
    }
  })

  it('rejects empty lockfile with EMPTY_LOCKFILE error code', () => {
    try {
      parseManifest(readSample('empty-lock.json'), 'empty-lock.json')
      expect.unreachable('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ManifestParseError)
      expect((err as ManifestParseError).code).toBe('EMPTY_LOCKFILE')
    }
  })

  it('rejects empty text and unsupported JSON schemas', () => {
    expect(() => parseManifest('   ')).toThrowError(ManifestParseError)
    try {
      parseManifest(JSON.stringify({ hello: 'world' }))
      expect.unreachable('should have thrown')
    } catch (err) {
      expect((err as ManifestParseError).code).toBe('UNSUPPORTED_SCHEMA')
    }
  })
})

describe('scorer & CISA KEV + EPSS weighting', () => {
  it('matches known real CVEs in bundled CISA KEV catalog', () => {
    const log4shell = lookupKev('CVE-2021-44228')
    expect(log4shell).not.toBeNull()
    expect(log4shell?.ransomware).toBe('Known')

    const nextKev = lookupKev('CVE-2025-29927')
    expect(nextKev).not.toBeNull()
    expect(lookupKev('CVE-1999-999999')).toBeNull()
  })

  it('estimates CVSS v3.1 base score from vector string', () => {
    const score = estimateCvssFromVector('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H')
    expect(score).not.toBeNull()
    expect(score!).toBeGreaterThanOrEqual(9.5)
  })

  it('ranks KEV + high EPSS + direct dependency above low-EPSS transitive finding', () => {
    const graph: DependencyGraph = {
      rootName: 'test-app',
      rootVersion: '1.0.0',
      format: 'package-lock',
      directIds: ['npm:next@14.2.20', 'npm:wrapper@1.0.0'],
      warnings: [],
      stats: { totalPackages: 3, directPackages: 2, transitivePackages: 1, maxDepth: 2 },
      nodes: {
        'npm:next@14.2.20': {
          id: 'npm:next@14.2.20',
          name: 'next',
          version: '14.2.20',
          ecosystem: 'npm',
          purl: 'pkg:npm/next@14.2.20',
          isDirect: true,
          depth: 1,
          parents: [],
          children: [],
          directAncestors: ['npm:next@14.2.20'],
        },
        'npm:wrapper@1.0.0': {
          id: 'npm:wrapper@1.0.0',
          name: 'wrapper',
          version: '1.0.0',
          ecosystem: 'npm',
          purl: 'pkg:npm/wrapper@1.0.0',
          isDirect: true,
          depth: 1,
          parents: [],
          children: ['npm:leaf@1.0.0'],
          directAncestors: ['npm:wrapper@1.0.0'],
        },
        'npm:leaf@1.0.0': {
          id: 'npm:leaf@1.0.0',
          name: 'leaf',
          version: '1.0.0',
          ecosystem: 'npm',
          purl: 'pkg:npm/leaf@1.0.0',
          isDirect: false,
          depth: 2,
          parents: ['npm:wrapper@1.0.0'],
          children: [],
          directAncestors: ['npm:wrapper@1.0.0'],
        },
      },
    }

    const advisories: Record<string, RawAdvisory[]> = {
      'npm:next@14.2.20': [
        {
          id: 'GHSA-next-kev',
          aliases: ['CVE-2025-29927'],
          cveId: 'CVE-2025-29927',
          summary: 'Next.js authorization bypass',
          details: '',
          severity: 'CRITICAL',
          cvssScore: 9.1,
          cvssVector: null,
          fixedVersion: '14.2.25',
          references: [],
          published: null,
          modified: null,
        },
      ],
      'npm:leaf@1.0.0': [
        {
          id: 'GHSA-leaf-low',
          aliases: ['CVE-2024-00001'],
          cveId: 'CVE-2024-00001',
          summary: 'Minor regex issue',
          details: '',
          severity: 'MEDIUM',
          cvssScore: 5.0,
          cvssVector: null,
          fixedVersion: null,
          references: [],
          published: null,
          modified: null,
        },
      ],
    }

    const epss: Record<string, EpssRecord> = {
      'CVE-2025-29927': { cve: 'CVE-2025-29927', epss: 0.72, percentile: 0.99, date: '2026-12-29' },
      'CVE-2024-00001': { cve: 'CVE-2024-00001', epss: 0.002, percentile: 0.12, date: '2026-12-29' },
    }

    const scored = scoreFindings(graph, advisories, epss)
    expect(scored).toHaveLength(2)
    expect(scored[0].cveId).toBe('CVE-2025-29927')
    expect(scored[0].riskTier).toBe('CRITICAL')
    expect(scored[0].priorityScore).toBeGreaterThan(85)
    expect(scored[0].breakdown).toHaveLength(5)
    expect(scored[1].priorityScore).toBeLessThan(40)
  })
})

describe('minimal-set upgrade planner & exporters', () => {
  it('computes greedy-optimal direct upgrades and separates unfixable items', async () => {
    const report = await analyzeManifest(readSample('payments-api-lock.json'), {
      filename: 'payments-api-lock.json',
      offlineFallback: SAMPLE_INTEL_FALLBACK,
      preferFallback: true,
    })

    expect(report.meta.totalFindings).toBeGreaterThan(10)
    expect(report.meta.kevCount).toBeGreaterThanOrEqual(1)
    expect(report.plan.actions.length).toBeGreaterThan(0)
    expect(report.plan.actions.length).toBeLessThanOrEqual(report.graph.stats.directPackages)
    expect(report.plan.totalReductionPct).toBeGreaterThan(50)
    expect(report.plan.combinedInstallCommand).toContain('npm install ')

    // Verify greedy order: first action eliminates >= second action's risk
    if (report.plan.actions.length >= 2) {
      expect(report.plan.actions[0].riskPointsEliminated).toBeGreaterThanOrEqual(
        report.plan.actions[1].riskPointsEliminated
      )
    }

    // Exporters
    const jsonOut = exportToJson(report)
    expect(() => JSON.parse(jsonOut)).not.toThrow()
    const csvOut = exportToCsv(report)
    expect(csvOut.split('\n').length).toBeGreaterThan(report.findings.length)
    const mdOut = exportToMarkdownPr(report)
    expect(mdOut).toContain('## PatchQueue Security Remediation Plan')
    expect(mdOut).toContain('npm install')

    const brief = buildDeterministicBrief(report)
    expect(brief).toContain('acme-payments-api')
  })

  it('handles CycloneDX SBOM end-to-end with KEV detection (Log4Shell)', async () => {
    const report = await analyzeManifest(readSample('cyclonedx-sbom.json'), {
      filename: 'cyclonedx-sbom.json',
      offlineFallback: SAMPLE_INTEL_FALLBACK,
      preferFallback: true,
    })

    expect(report.meta.kevCount).toBeGreaterThanOrEqual(1)
    const hasLog4j = report.findings.some((f) => f.cveId === 'CVE-2021-44228')
    expect(hasLog4j).toBe(true)
    const plan = buildUpgradePlan(report.graph, report.findings)
    expect(plan.actions.length).toBeGreaterThan(0)
  })
})
