import type { AnalysisReport } from './types'

export function buildDeterministicBrief(report: AnalysisReport): string {
  const { graph, meta, plan, findings } = report
  const top = findings[0]
  const firstAction = plan.actions[0]

  if (findings.length === 0) {
    return `No known vulnerabilities were matched across ${meta.totalPackages} packages in ${graph.rootName}@${graph.rootVersion}. Keep lockfiles pinned and re-scan on every dependency update.`
  }

  const lines: string[] = []
  lines.push(
    `Executive Brief for ${graph.rootName}@${graph.rootVersion}: PatchQueue scanned ${meta.totalPackages} dependencies (${meta.directPackages} direct, ${meta.transitivePackages} transitive) and identified ${meta.totalFindings} vulnerabilities across ${meta.vulnerablePackages} packages.`
  )

  if (meta.kevCount > 0) {
    lines.push(
      `Urgent attention: ${meta.kevCount} finding(s) appear in CISA's Known Exploited Vulnerabilities (KEV) catalog, indicating active real-world exploitation.`
    )
  }

  if (top) {
    lines.push(
      `Highest-priority risk is ${top.cveId ?? top.advisoryId} in ${top.packageName}@${top.packageVersion} (score ${top.priorityScore}/100, EPSS ${(top.epssScore * 100).toFixed(1)}%, ${top.isDirect ? 'direct dependency' : `transitive depth ${top.depth}`}).`
    )
  }

  if (firstAction) {
    lines.push(
      `Fastest path to impact: executing ${plan.actions.length} minimal direct upgrade(s) eliminates ${plan.totalReductionPct}% of total risk score. Start with "${firstAction.installCommand}" to clear ${firstAction.resolvedCount} finding(s) (${firstAction.riskPointsEliminated} pts).`
    )
  }

  if (plan.unfixable.length > 0) {
    lines.push(
      `Note: ${plan.unfixable.length} finding(s) currently have no upstream patch and require compensating controls listed in the Upgrade Plan.`
    )
  }

  return lines.join(' ')
}

export async function generateLocalAiBrief(
  report: AnalysisReport,
  onProgress?: (event: { status: string; progress?: number }) => void
): Promise<{ text: string; mode: 'local-ai' | 'deterministic-fallback'; note: string }> {
  const deterministic = buildDeterministicBrief(report)
  try {
    onProgress?.({ status: 'Loading Transformers.js runtime in browser...', progress: 10 })
    const transformers = await import('@huggingface/transformers')
    if (transformers.env) {
      transformers.env.allowLocalModels = false
    }
    onProgress?.({ status: 'Downloading compact local model (Xenova/LaMini-Flan-T5-78M)...', progress: 25 })
    const generator = await transformers.pipeline('text2text-generation', 'Xenova/LaMini-Flan-T5-78M', {
      progress_callback: (p: { status?: string; progress?: number }) => {
        if (typeof p.progress === 'number') {
          onProgress?.({
            status: p.status ?? 'Downloading model weights...',
            progress: Math.min(90, Math.round(25 + p.progress * 0.65)),
          })
        }
      },
    })

    onProgress?.({ status: 'Generating plain-language remediation brief locally...', progress: 92 })
    const prompt = `Rewrite this software security triage summary into a clear 3-sentence action memo for a developer team lead:\n${deterministic}`
    const output = (await generator(prompt, {
      max_new_tokens: 140,
      do_sample: false,
    })) as Array<{ generated_text?: string }>

    const generated = output?.[0]?.generated_text?.trim()
    onProgress?.({ status: 'Done', progress: 100 })
    if (generated && generated.length > 40) {
      return {
        text: generated,
        mode: 'local-ai',
        note: 'Generated 100% locally in-browser via Transformers.js (Xenova/LaMini-Flan-T5-78M) — zero data sent to any LLM API.',
      }
    }
    return {
      text: deterministic,
      mode: 'deterministic-fallback',
      note: 'Local model returned a short output; displayed verified deterministic brief.',
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Model unavailable'
    onProgress?.({ status: 'Fallback ready', progress: 100 })
    return {
      text: deterministic,
      mode: 'deterministic-fallback',
      note: `Local in-browser model could not be loaded (${reason}); displayed verified deterministic brief.`,
    }
  }
}
