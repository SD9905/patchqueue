import fallbackRaw from './sample-intel-fallback.json'
import type { CachedSampleIntel } from '@/engine/types'

export interface SampleFixture {
  id: string
  label: string
  shortLabel: string
  description: string
  format: 'package-lock' | 'cyclonedx' | 'edge-case'
  filename: string
  path: string
  isEdgeCase?: boolean
}

export const SAMPLE_FIXTURES: SampleFixture[] = [
  {
    id: 'payments-api',
    label: 'Payments API (Node/Express)',
    shortLabel: 'Payments API',
    description: '17 npm packages (6 direct, 11 transitive) including a CISA KEV advisory in systeminformation plus shared transitive risk in lodash & qs.',
    format: 'package-lock',
    filename: 'payments-api-lock.json',
    path: './samples/payments-api-lock.json',
  },
  {
    id: 'fintech-dashboard',
    label: 'FinTech Dashboard (Next.js)',
    shortLabel: 'FinTech UI',
    description: '12 npm packages featuring two real CISA KEV advisories (Next.js CVE-2025-29927 & jQuery CVE-2020-11023) plus multi-level transitive chains.',
    format: 'package-lock',
    filename: 'fintech-dashboard-lock.json',
    path: './samples/fintech-dashboard-lock.json',
  },
  {
    id: 'cyclonedx-sbom',
    label: 'Cloud Gateway (CycloneDX 1.5)',
    shortLabel: 'CycloneDX SBOM',
    description: 'Multi-ecosystem SBOM (Maven + PyPI + npm) including Log4Shell (CISA KEV + Known Ransomware) and transitive Python/Node libraries.',
    format: 'cyclonedx',
    filename: 'cyclonedx-sbom.json',
    path: './samples/cyclonedx-sbom.json',
  },
  {
    id: 'malformed-json',
    label: 'Edge Case: Malformed JSON',
    shortLabel: 'Malformed JSON',
    description: 'Intentionally truncated lockfile with trailing comma to verify strict parser diagnostics without crashing.',
    format: 'edge-case',
    filename: 'malformed-lock.json',
    path: './samples/malformed-lock.json',
    isEdgeCase: true,
  },
  {
    id: 'empty-lockfile',
    label: 'Edge Case: Empty Lockfile',
    shortLabel: 'Empty Lockfile',
    description: 'Valid JSON package-lock.json with zero packages to verify clean empty-state error reporting.',
    format: 'edge-case',
    filename: 'empty-lock.json',
    path: './samples/empty-lock.json',
    isEdgeCase: true,
  },
]

export const SAMPLE_INTEL_FALLBACK = fallbackRaw as unknown as CachedSampleIntel
