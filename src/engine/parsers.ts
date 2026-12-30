import {
  type DependencyGraph,
  type DependencyNode,
  type Ecosystem,
  ManifestParseError,
} from './types'

const MAX_INPUT_BYTES = 15 * 1024 * 1024

export function makePackageId(ecosystem: Ecosystem, name: string, version: string): string {
  return `${ecosystem}:${name}@${version}`
}

export function makePurl(ecosystem: Ecosystem, name: string, version: string): string {
  const typeMap: Record<Ecosystem, string> = {
    npm: 'npm',
    PyPI: 'pypi',
    Maven: 'maven',
    Go: 'golang',
    Cargo: 'cargo',
    NuGet: 'nuget',
    unknown: 'generic',
  }
  const encodedName = name.startsWith('@') ? name.replace('@', '%40') : name
  return `pkg:${typeMap[ecosystem]}/${encodedName}@${version}`
}

function ecosystemFromPurl(purl?: string): Ecosystem {
  if (!purl || !purl.startsWith('pkg:')) return 'npm'
  const type = purl.slice(4).split('/')[0]?.toLowerCase()
  switch (type) {
    case 'npm':
      return 'npm'
    case 'pypi':
      return 'PyPI'
    case 'maven':
      return 'Maven'
    case 'golang':
    case 'go':
      return 'Go'
    case 'cargo':
      return 'Cargo'
    case 'nuget':
      return 'NuGet'
    default:
      return 'unknown'
  }
}

function cleanSemverVersion(raw: string): string {
  const trimmed = raw.trim()
  const match = trimmed.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/)
  if (match) return match[1]
  return trimmed.replace(/^[\^~>=<*\s]+/, '') || '0.0.0'
}

function extractNameFromLockPath(pkgPath: string): string {
  const idx = pkgPath.lastIndexOf('node_modules/')
  if (idx === -1) return pkgPath
  return pkgPath.slice(idx + 'node_modules/'.length)
}

function finalizeGraph(
  rootName: string,
  rootVersion: string,
  format: DependencyGraph['format'],
  nodes: Record<string, DependencyNode>,
  directIds: string[],
  warnings: string[]
): DependencyGraph {
  const directSet = new Set(directIds.filter((id) => Boolean(nodes[id])))

  // Deduplicate parents/children
  for (const node of Object.values(nodes)) {
    node.parents = [...new Set(node.parents.filter((p) => Boolean(nodes[p]) && p !== node.id))]
    node.children = [...new Set(node.children.filter((c) => Boolean(nodes[c]) && c !== node.id))]
    node.isDirect = directSet.has(node.id)
    node.depth = node.isDirect ? 1 : 999
    node.directAncestors = node.isDirect ? [node.id] : []
  }

  // BFS from direct nodes to compute shortest depth and all reachable direct ancestors
  const queue: string[] = [...directSet]
  for (const startId of queue) {
    const visited = new Set<string>([startId])
    const bfs: Array<{ id: string; depth: number }> = [{ id: startId, depth: 1 }]
    while (bfs.length > 0) {
      const current = bfs.shift()!
      const node = nodes[current.id]
      if (!node) continue
      if (current.depth < node.depth) {
        node.depth = current.depth
      }
      if (!node.directAncestors.includes(startId)) {
        node.directAncestors.push(startId)
      }
      for (const childId of node.children) {
        if (!visited.has(childId) && nodes[childId]) {
          visited.add(childId)
          bfs.push({ id: childId, depth: current.depth + 1 })
        }
      }
    }
  }

  // Any orphan transitive node (no edge from root) gets depth 2
  let maxDepth = 0
  let directPackages = 0
  let transitivePackages = 0
  for (const node of Object.values(nodes)) {
    if (node.depth === 999) node.depth = 2
    if (node.depth > maxDepth) maxDepth = node.depth
    if (node.isDirect) directPackages++
    else transitivePackages++
  }

  return {
    rootName,
    rootVersion,
    format,
    nodes,
    directIds: [...directSet],
    warnings,
    stats: {
      totalPackages: Object.keys(nodes).length,
      directPackages,
      transitivePackages,
      maxDepth,
    },
  }
}

function parsePackageLock(data: Record<string, unknown>): DependencyGraph {
  const warnings: string[] = []
  const rootName = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'unnamed-project'
  const rootVersion = typeof data.version === 'string' && data.version.trim() ? data.version.trim() : '0.0.0'

  const packagesObj = data.packages as Record<string, Record<string, unknown>> | undefined
  if (!packagesObj || typeof packagesObj !== 'object') {
    throw new ManifestParseError(
      'EMPTY_LOCKFILE',
      'Lockfile is missing a valid "packages" map (lockfileVersion 2 or 3 required).',
      'Generate a lockfile with npm v7+ (package-lock.json lockfileVersion 2 or 3) or upload package.json / CycloneDX JSON.'
    )
  }

  const rootEntry = packagesObj[''] ?? {}
  const rootDepNames = new Set<string>([
    ...Object.keys((rootEntry.dependencies as Record<string, string>) ?? {}),
    ...Object.keys((rootEntry.devDependencies as Record<string, string>) ?? {}),
    ...Object.keys((rootEntry.optionalDependencies as Record<string, string>) ?? {}),
  ])

  const pathToId = new Map<string, string>()
  const nameToIds = new Map<string, string[]>()
  const nodes: Record<string, DependencyNode> = {}

  for (const [pkgPath, entry] of Object.entries(packagesObj)) {
    if (pkgPath === '' || !entry || typeof entry !== 'object') continue
    const name =
      (typeof entry.name === 'string' && entry.name.trim()) || extractNameFromLockPath(pkgPath)
    const version = typeof entry.version === 'string' ? entry.version.trim() : ''
    if (!name || !version) {
      warnings.push(`Skipped incomplete lockfile entry at "${pkgPath}" (missing name or version).`)
      continue
    }
    const id = makePackageId('npm', name, version)
    pathToId.set(pkgPath, id)
    if (!nameToIds.has(name)) nameToIds.set(name, [])
    if (!nameToIds.get(name)!.includes(id)) nameToIds.get(name)!.push(id)

    if (!nodes[id]) {
      nodes[id] = {
        id,
        name,
        version,
        ecosystem: 'npm',
        purl: makePurl('npm', name, version),
        isDirect: false,
        depth: 999,
        parents: [],
        children: [],
        directAncestors: [],
      }
    }
  }

  if (Object.keys(nodes).length === 0) {
    throw new ManifestParseError(
      'EMPTY_LOCKFILE',
      'Lockfile contains zero resolved dependency packages.',
      'Ensure node_modules entries exist under "packages" in package-lock.json, or try one of the built-in samples.'
    )
  }

  // Helper to resolve a dependency name from a given lockfile path
  const resolveDepId = (fromPath: string, depName: string): string | null => {
    // Check nested node_modules walking up the path
    let prefix = fromPath
    while (prefix.length > 0) {
      const candidate = `${prefix}/node_modules/${depName}`
      if (pathToId.has(candidate)) return pathToId.get(candidate)!
      const lastIdx = prefix.lastIndexOf('/node_modules/')
      if (lastIdx === -1) break
      prefix = prefix.slice(0, lastIdx)
    }
    const topCandidate = `node_modules/${depName}`
    if (pathToId.has(topCandidate)) return pathToId.get(topCandidate)!
    const fallback = nameToIds.get(depName)
    return fallback && fallback.length > 0 ? fallback[0] : null
  }

  const directIds: string[] = []
  for (const depName of rootDepNames) {
    const resolved = resolveDepId('', depName)
    if (resolved) directIds.push(resolved)
  }

  // Fallback if root entry didn't declare dependencies: treat top-level non-nested paths as direct
  if (directIds.length === 0) {
    warnings.push('Root "" entry had no declared dependencies; inferred top-level packages as direct.')
    for (const [pkgPath, id] of pathToId.entries()) {
      if (!pkgPath.includes('/node_modules/')) directIds.push(id)
    }
  }

  // Build parent -> child edges
  for (const [pkgPath, entry] of Object.entries(packagesObj)) {
    if (pkgPath === '' || !entry || typeof entry !== 'object') continue
    const parentId = pathToId.get(pkgPath)
    if (!parentId || !nodes[parentId]) continue
    const depNames = [
      ...Object.keys((entry.dependencies as Record<string, string>) ?? {}),
      ...Object.keys((entry.optionalDependencies as Record<string, string>) ?? {}),
    ]
    for (const depName of depNames) {
      const childId = resolveDepId(pkgPath, depName)
      if (childId && childId !== parentId && nodes[childId]) {
        nodes[parentId].children.push(childId)
        nodes[childId].parents.push(parentId)
      }
    }
  }

  return finalizeGraph(rootName, rootVersion, 'package-lock', nodes, directIds, warnings)
}

function parsePackageJson(data: Record<string, unknown>): DependencyGraph {
  const warnings: string[] = [
    'Uploaded package.json without a lockfile: only direct dependencies are scanned (transitive blast-radius requires package-lock.json or CycloneDX SBOM).',
  ]
  const rootName = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'unnamed-project'
  const rootVersion = typeof data.version === 'string' && data.version.trim() ? data.version.trim() : '0.0.0'

  const merged: Record<string, string> = {
    ...((data.dependencies as Record<string, string>) ?? {}),
    ...((data.devDependencies as Record<string, string>) ?? {}),
    ...((data.optionalDependencies as Record<string, string>) ?? {}),
  }

  const entries = Object.entries(merged).filter(
    ([name, ver]) => typeof name === 'string' && typeof ver === 'string' && name.trim().length > 0
  )

  if (entries.length === 0) {
    throw new ManifestParseError(
      'NO_DEPENDENCIES',
      'package.json has no dependencies, devDependencies, or optionalDependencies.',
      'Upload a package.json with at least one dependency, or upload package-lock.json / CycloneDX JSON.'
    )
  }

  const nodes: Record<string, DependencyNode> = {}
  const directIds: string[] = []
  for (const [name, rawVer] of entries) {
    const version = cleanSemverVersion(rawVer)
    const id = makePackageId('npm', name, version)
    directIds.push(id)
    nodes[id] = {
      id,
      name,
      version,
      ecosystem: 'npm',
      purl: makePurl('npm', name, version),
      isDirect: true,
      depth: 1,
      parents: [],
      children: [],
      directAncestors: [id],
    }
  }

  return finalizeGraph(rootName, rootVersion, 'package-json', nodes, directIds, warnings)
}

function parseCycloneDx(data: Record<string, unknown>): DependencyGraph {
  const warnings: string[] = []
  const metadata = (data.metadata as Record<string, unknown>) ?? {}
  const rootComp = (metadata.component as Record<string, unknown>) ?? {}
  const rootName = typeof rootComp.name === 'string' && rootComp.name.trim() ? rootComp.name.trim() : 'sbom-application'
  const rootVersion = typeof rootComp.version === 'string' && rootComp.version.trim() ? rootComp.version.trim() : '1.0.0'
  const rootRef = typeof rootComp['bom-ref'] === 'string' ? rootComp['bom-ref'] : ''

  const components = Array.isArray(data.components) ? (data.components as Array<Record<string, unknown>>) : []
  if (components.length === 0) {
    throw new ManifestParseError(
      'EMPTY_LOCKFILE',
      'CycloneDX SBOM contains zero components.',
      'Ensure the CycloneDX JSON includes a non-empty "components" array.'
    )
  }

  const refToId = new Map<string, string>()
  const nodes: Record<string, DependencyNode> = {}

  for (const comp of components) {
    if (!comp || typeof comp !== 'object') continue
    const name = typeof comp.name === 'string' ? comp.name.trim() : ''
    const version = typeof comp.version === 'string' ? comp.version.trim() : ''
    if (!name || !version) {
      warnings.push('Skipped CycloneDX component missing name or version.')
      continue
    }
    const purl = typeof comp.purl === 'string' ? comp.purl : ''
    const ecosystem = ecosystemFromPurl(purl)
    const id = makePackageId(ecosystem, name, version)
    const bomRef = typeof comp['bom-ref'] === 'string' ? comp['bom-ref'] : purl || id
    refToId.set(bomRef, id)
    if (purl) refToId.set(purl, id)

    if (!nodes[id]) {
      nodes[id] = {
        id,
        name,
        version,
        ecosystem,
        purl: purl || makePurl(ecosystem, name, version),
        isDirect: false,
        depth: 999,
        parents: [],
        children: [],
        directAncestors: [],
      }
    }
  }

  if (Object.keys(nodes).length === 0) {
    throw new ManifestParseError(
      'EMPTY_LOCKFILE',
      'No valid components with both name and version were found in this CycloneDX SBOM.',
      'Check that each entry in "components" specifies "name" and "version".'
    )
  }

  const depEntries = Array.isArray(data.dependencies)
    ? (data.dependencies as Array<Record<string, unknown>>)
    : []

  const directIds: string[] = []
  for (const dep of depEntries) {
    const ref = typeof dep.ref === 'string' ? dep.ref : ''
    const dependsOn = Array.isArray(dep.dependsOn) ? (dep.dependsOn as string[]) : []
    if (ref && ref === rootRef) {
      for (const targetRef of dependsOn) {
        const targetId = refToId.get(targetRef)
        if (targetId) directIds.push(targetId)
      }
      continue
    }
    const parentId = refToId.get(ref)
    if (!parentId || !nodes[parentId]) continue
    for (const targetRef of dependsOn) {
      const childId = refToId.get(targetRef)
      if (childId && childId !== parentId && nodes[childId]) {
        nodes[parentId].children.push(childId)
        nodes[childId].parents.push(parentId)
      }
    }
  }

  if (directIds.length === 0) {
    // Nodes with no parents are treated as direct roots
    for (const node of Object.values(nodes)) {
      if (node.parents.length === 0) directIds.push(node.id)
    }
    if (directIds.length === 0) {
      directIds.push(...Object.keys(nodes))
    }
  }

  return finalizeGraph(rootName, rootVersion, 'cyclonedx', nodes, directIds, warnings)
}

export function parseManifest(rawText: string, _filename?: string): DependencyGraph {
  if (!rawText || !rawText.trim()) {
    throw new ManifestParseError(
      'EMPTY_INPUT',
      'The uploaded file is empty.',
      'Upload a valid package-lock.json (v2/v3), package.json, or CycloneDX JSON SBOM.'
    )
  }

  if (rawText.length > MAX_INPUT_BYTES) {
    throw new ManifestParseError(
      'OVERSIZED_INPUT',
      `File exceeds the 15 MB browser safety limit (${(rawText.length / 1024 / 1024).toFixed(1)} MB).`,
      'Trim extraneous metadata or upload a CycloneDX JSON SBOM for very large monorepos.'
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid JSON syntax'
    throw new ManifestParseError(
      'MALFORMED_JSON',
      `Malformed JSON: ${detail}`,
      'Verify there are no trailing commas, truncated braces, or non-JSON log lines in the file.'
    )
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ManifestParseError(
      'UNSUPPORTED_SCHEMA',
      'Expected a JSON object at the root of the manifest.',
      'Supported formats: npm package-lock.json (v2/v3), package.json, or CycloneDX JSON SBOM.'
    )
  }

  const obj = parsed as Record<string, unknown>

  if (obj.bomFormat === 'CycloneDX') {
    return parseCycloneDx(obj)
  }

  if (typeof obj.lockfileVersion === 'number' || (obj.packages && typeof obj.packages === 'object')) {
    return parsePackageLock(obj)
  }

  if (
    obj.dependencies !== undefined ||
    obj.devDependencies !== undefined ||
    obj.optionalDependencies !== undefined
  ) {
    return parsePackageJson(obj)
  }

  throw new ManifestParseError(
    'UNSUPPORTED_SCHEMA',
    'Unrecognized JSON schema — not a package-lock.json, package.json, or CycloneDX SBOM.',
    'Upload a file with "lockfileVersion"/"packages" (npm lockfile), "dependencies" (package.json), or "bomFormat": "CycloneDX".'
  )
}
