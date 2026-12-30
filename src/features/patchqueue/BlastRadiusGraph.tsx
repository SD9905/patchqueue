import { useMemo, useState } from 'react'
import {
  Background,
  Controls,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ArrowRight, Flame, Layers, ShieldCheck, Wrench } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { AnalysisReport, RiskTier, ScoredFinding } from '@/engine/types'
import { KevBadge, RiskBadge } from './RiskBadge'

interface BlastRadiusGraphProps {
  report: AnalysisReport | null
  onNavigate: (tab: 'triage' | 'graph' | 'plan') => void
}

function nodeColors(tier: RiskTier | 'ROOT' | 'CLEAN') {
  switch (tier) {
    case 'ROOT':
      return { bg: '#0f172a', border: '#38bdf8', text: '#f8fafc' }
    case 'CRITICAL':
      return { bg: '#450a0a', border: '#ef4444', text: '#fecaca' }
    case 'HIGH':
      return { bg: '#431407', border: '#f97316', text: '#fed7aa' }
    case 'MEDIUM':
      return { bg: '#451a03', border: '#f59e0b', text: '#fde68a' }
    case 'LOW':
      return { bg: '#1e293b', border: '#64748b', text: '#e2e8f0' }
    case 'CLEAN':
      return { bg: '#052e16', border: '#22c55e', text: '#bbf7d0' }
  }
}

export function BlastRadiusGraph({ report, onNavigate }: BlastRadiusGraphProps) {
  const [selectedPkgId, setSelectedPkgId] = useState<string | null>(null)
  const [vulnerableOnly, setVulnerableOnly] = useState(false)

  const { nodes, edges, findingsByPkg } = useMemo(() => {
    if (!report) {
      return {
        nodes: [] as Node[],
        edges: [] as Edge[],
        findingsByPkg: new Map<string, ScoredFinding[]>(),
      }
    }

    const byPkg = new Map<string, ScoredFinding[]>()
    for (const f of report.findings) {
      const list = byPkg.get(f.packageId) ?? []
      list.push(f)
      byPkg.set(f.packageId, list)
    }

    const allNodes = Object.values(report.graph.nodes)
    // Determine which packages to display
    const includedIds = new Set<string>()
    for (const n of allNodes) {
      const hasVuln = byPkg.has(n.id)
      if (!vulnerableOnly || hasVuln || n.isDirect) {
        includedIds.add(n.id)
      }
    }

    // Group by depth column: 0 = Root, 1 = Direct, 2 = Depth 2, 3 = Depth 3+
    const columns = new Map<number, typeof allNodes>()
    for (const id of includedIds) {
      const n = report.graph.nodes[id]
      const col = Math.min(3, Math.max(1, n.depth))
      const arr = columns.get(col) ?? []
      arr.push(n)
      columns.set(col, arr)
    }

    // Sort each column by highest finding priority descending
    for (const [, arr] of columns) {
      arr.sort((a, b) => {
        const sa = byPkg.get(a.id)?.[0]?.priorityScore ?? -1
        const sb = byPkg.get(b.id)?.[0]?.priorityScore ?? -1
        if (sb !== sa) return sb - sa
        return a.name.localeCompare(b.name)
      })
    }

    const rfNodes: Node[] = []
    const rfEdges: Edge[] = []

    const maxRows = Math.max(1, ...[...columns.values()].map((c) => c.length))
    const rootY = ((maxRows - 1) * 92) / 2
    const rootCol = nodeColors('ROOT')

    rfNodes.push({
      id: '__root__',
      sourcePosition: Position.Right,
      position: { x: 24, y: rootY },
      data: {
        label: (
          <div className='text-left'>
            <div className='text-[10px] font-semibold uppercase tracking-wider text-sky-300'>
              Root Application
            </div>
            <div className='font-mono text-xs font-bold'>{report.graph.rootName}</div>
            <div className='font-mono text-[10px] opacity-80'>v{report.graph.rootVersion}</div>
          </div>
        ),
      },
      style: {
        background: rootCol.bg,
        border: '2px solid ' + rootCol.border,
        color: rootCol.text,
        borderRadius: 10,
        padding: '10px 14px',
        width: 210,
      },
    })

    for (const [col, arr] of columns.entries()) {
      const x = col * 290 + 24
      const offsetY = ((maxRows - arr.length) * 92) / 2
      arr.forEach((n, idx) => {
        const pkgFindings = byPkg.get(n.id) ?? []
        const top = pkgFindings[0]
        const hasKev = pkgFindings.some((f) => Boolean(f.kev))
        const tier: RiskTier | 'CLEAN' = top ? top.riskTier : 'CLEAN'
        const colors = nodeColors(tier)

        rfNodes.push({
          id: n.id,
          sourcePosition: Position.Right,
          targetPosition: Position.Left,
          position: { x, y: offsetY + idx * 92 },
          data: {
            label: (
              <div className='text-left'>
                <div className='flex items-center justify-between gap-1'>
                  <span className='truncate font-mono text-xs font-semibold'>{n.name}</span>
                  {hasKev && (
                    <span className='rounded bg-rose-500 px-1 py-0.5 font-mono text-[9px] font-bold text-white'>
                      KEV
                    </span>
                  )}
                </div>
                <div className='mt-0.5 flex items-center justify-between font-mono text-[10px] opacity-85'>
                  <span>v{n.version}</span>
                  <span>
                    {top ? 'Score ' + top.priorityScore + ' (' + pkgFindings.length + ')' : 'Clean'}
                  </span>
                </div>
              </div>
            ),
          },
          style: {
            background: colors.bg,
            border: '1.5px solid ' + colors.border,
            color: colors.text,
            borderRadius: 10,
            padding: '8px 12px',
            width: 220,
            cursor: 'pointer',
          },
        })

        if (n.isDirect) {
          rfEdges.push({
            id: '__root__->' + n.id,
            source: '__root__',
            target: n.id,
            animated: tier === 'CRITICAL',
            style: {
              stroke: tier === 'CRITICAL' ? '#ef4444' : tier === 'HIGH' ? '#f97316' : '#64748b',
              strokeWidth: tier === 'CRITICAL' ? 2.2 : 1.5,
            },
          })
        }
      })
    }

    // Internal dependency edges
    for (const id of includedIds) {
      const n = report.graph.nodes[id]
      for (const childId of n.children) {
        if (!includedIds.has(childId)) continue
        const childTop = byPkg.get(childId)?.[0]
        const critical = childTop?.riskTier === 'CRITICAL'
        rfEdges.push({
          id: id + '->' + childId,
          source: id,
          target: childId,
          animated: Boolean(critical),
          style: {
            stroke: critical
              ? '#ef4444'
              : childTop?.riskTier === 'HIGH'
                ? '#f97316'
                : '#475569',
            strokeWidth: critical ? 2 : 1.25,
          },
        })
      }
    }

    return { nodes: rfNodes, edges: rfEdges, findingsByPkg: byPkg }
  }, [report, vulnerableOnly])

  if (!report) {
    return (
      <Card>
        <CardContent className='py-12 text-center text-sm text-muted-foreground'>
          Load a sample or upload a manifest in Triage Desk to explore the Blast-Radius Graph.
        </CardContent>
      </Card>
    )
  }

  const effectivePkgId =
    selectedPkgId && report.graph.nodes[selectedPkgId]
      ? selectedPkgId
      : report.findings[0]?.packageId ?? null
  const activeNode = effectivePkgId ? report.graph.nodes[effectivePkgId] : null
  const activeFindings = effectivePkgId ? findingsByPkg.get(effectivePkgId) ?? [] : []
  const clearingActions = effectivePkgId
    ? report.plan.actions.filter(
        (a) =>
          a.targetPackageId === effectivePkgId ||
          activeNode?.directAncestors.includes(a.targetPackageId)
      )
    : []

  return (
    <div className='space-y-4'>
      <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <h2 className='text-lg font-semibold tracking-tight'>Interactive Blast-Radius Graph</h2>
          <p className='text-xs text-muted-foreground'>
            Root App → Direct Dependencies → Transitive Packages. Click any node to inspect advisories, EPSS %, CISA KEV status, and which direct upgrade clears it.
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <div className='flex items-center gap-2 rounded-md border px-2.5 py-1 text-[11px]'>
            <span className='inline-block size-2.5 rounded-full bg-red-500' /> Critical/KEV
            <span className='inline-block size-2.5 rounded-full bg-orange-500' /> High
            <span className='inline-block size-2.5 rounded-full bg-amber-500' /> Medium
            <span className='inline-block size-2.5 rounded-full bg-emerald-500' /> Clean
          </div>
          <Button
            size='sm'
            variant={vulnerableOnly ? 'default' : 'outline'}
            onClick={() => setVulnerableOnly((v) => !v)}
          >
            <Layers className='mr-1.5 size-3.5' />
            {vulnerableOnly ? 'Showing Vulnerable Paths' : 'Filter Vulnerable Paths'}
          </Button>
        </div>
      </div>

      <div className='grid gap-4 lg:grid-cols-12'>
        <Card className='lg:col-span-8'>
          <CardContent className='p-0'>
            <div className='h-[540px] w-full overflow-hidden rounded-xl bg-slate-950' data-testid='blast-radius-canvas'>
              <ReactFlow
                colorMode='dark'
                nodes={nodes}
                edges={edges}
                fitView
                fitViewOptions={{ padding: 0.16 }}
                onNodeClick={(_ev, node) => {
                  if (node.id !== '__root__') setSelectedPkgId(node.id)
                }}
              >
                <Background color='#334155' gap={20} />
                <Controls />
                <MiniMap
                  style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8 }}
                  nodeColor={(n) => (typeof n.style?.border === 'string' ? n.style.border.split(' ').pop() ?? '#64748b' : '#64748b')}
                  maskColor='rgba(15, 23, 42, 0.7)'
                />
              </ReactFlow>
            </div>
          </CardContent>
        </Card>

        <Card className='lg:col-span-4'>
          <CardHeader className='pb-3'>
            <CardTitle className='text-base'>Node Inspector</CardTitle>
            <CardDescription>
              {activeNode
                ? activeNode.name + '@' + activeNode.version
                : 'Select a package node in the graph'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {activeNode ? (
              <ScrollArea className='h-[450px] pr-3'>
                <div className='space-y-4'>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <Badge variant='outline' className='font-mono text-xs'>
                      {activeNode.isDirect ? 'Direct Dependency' : 'Transitive · Depth ' + activeNode.depth}
                    </Badge>
                    <Badge variant='secondary' className='font-mono text-xs'>
                      {activeNode.ecosystem}
                    </Badge>
                  </div>

                  {clearingActions.length > 0 && (
                    <div className='rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs'>
                      <div className='mb-1 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300'>
                        <Wrench className='size-3.5' />
                        Cleared by Direct Upgrade
                      </div>
                      {clearingActions.map((a) => (
                        <div key={a.targetPackageId} className='mt-1 font-mono text-[11px]'>
                          Step {a.step}: {a.installCommand}
                        </div>
                      ))}
                      <Button
                        size='sm'
                        variant='link'
                        className='mt-1 h-auto p-0 text-xs text-emerald-700 dark:text-emerald-300'
                        onClick={() => onNavigate('plan')}
                      >
                        Go to Upgrade Plan <ArrowRight className='ml-1 size-3' />
                      </Button>
                    </div>
                  )}

                  {activeFindings.length === 0 ? (
                    <div className='flex items-center gap-2 rounded-lg border p-3 text-xs text-emerald-600 dark:text-emerald-400'>
                      <ShieldCheck className='size-4' />
                      No known OSV vulnerabilities matched for this package version.
                    </div>
                  ) : (
                    <div className='space-y-2.5'>
                      <div className='text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                        Advisories ({activeFindings.length})
                      </div>
                      {activeFindings.map((f) => (
                        <div key={f.id} className='space-y-1.5 rounded-lg border p-2.5 text-xs'>
                          <div className='flex flex-wrap items-center justify-between gap-1'>
                            <span className='font-mono font-semibold'>
                              {f.cveId ?? f.advisoryId}
                            </span>
                            <span className='font-mono font-bold'>{f.priorityScore}/100</span>
                          </div>
                          <div className='flex flex-wrap items-center gap-1'>
                            <RiskBadge tier={f.riskTier} />
                            {f.kev && <KevBadge ransomware={f.kev.ransomware} />}
                            {f.epssScore > 0 && (
                              <Badge variant='outline' className='font-mono text-[10px]'>
                                EPSS {(f.epssScore * 100).toFixed(1)}%
                              </Badge>
                            )}
                          </div>
                          <p className='text-muted-foreground'>{f.summary}</p>
                          <div className='font-mono text-[11px] text-emerald-600 dark:text-emerald-400'>
                            {f.fixedVersion ? 'Fixed in ' + f.fixedVersion : 'No upstream fix yet'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {!activeNode.isDirect && activeNode.directAncestors.length > 0 && (
                    <div className='rounded-md border p-2.5 text-xs'>
                      <div className='text-muted-foreground'>Pulled in by direct package(s):</div>
                      <div className='mt-1 flex flex-wrap gap-1'>
                        {activeNode.directAncestors.map((aid) => (
                          <Badge key={aid} variant='secondary' className='font-mono text-[11px]'>
                            <Flame className='mr-1 size-3 text-orange-500' />
                            {report.graph.nodes[aid]?.name ?? aid}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
