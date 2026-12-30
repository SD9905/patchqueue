import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = '/workspace/beyondtomorrow-summit/patchqueue'
const WORKDIR = '/workspace/beyondtomorrow-summit/video-build'
const segData = JSON.parse(readFileSync(path.join(WORKDIR, 'segments.json'), 'utf8'))
const segByKey = Object.fromEntries(segData.segments.map((s) => [s.key, s]))

const server = spawn('npm', ['run', 'preview'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
})

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('vite preview timeout')), 15000)
  const onData = (chunk) => {
    if (chunk.toString().includes('4173')) {
      clearTimeout(timer)
      resolve()
    }
  }
  server.stdout.on('data', onData)
  server.stderr.on('data', onData)
})

const browser = await chromium.launch({
  headless: true,
  executablePath: '/home/box/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
})
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  colorScheme: 'dark',
  recordVideo: { dir: WORKDIR, size: { width: 1280, height: 720 } },
})
const page = await context.newPage()
const startTs = Date.now()
const waitUntilSec = async (targetSec) => {
  const elapsed = (Date.now() - startTs) / 1000
  const ms = Math.max(0, Math.round((targetSec - elapsed) * 1000))
  if (ms > 0) await page.waitForTimeout(ms)
}

try {
  // Preload app immediately
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="kpi-total-risk"]', { timeout: 25000 })

  // 01_intro + 02_problem: show Triage Desk hero + KPIs
  await waitUntilSec(segByKey['02_problem'].end)

  // 03_triage: scroll gently down to show Executive Brief + Prioritized Findings Table
  await page.evaluate(() => window.scrollTo({ top: 430, behavior: 'smooth' }))
  await waitUntilSec(segByKey['03_triage'].end)

  // 04_breakdown: click top finding row (CISA KEV CVE-2021-21315) to open score breakdown sheet
  await page.locator('[data-testid="findings-table"] tbody tr').first().click()
  await page.waitForTimeout(1200)
  await waitUntilSec(segByKey['04_breakdown'].end - 1.2)
  await page.keyboard.press('Escape')
  await waitUntilSec(segByKey['04_breakdown'].end)

  // 05_graph: open Blast-Radius Graph & inspect a transitive node
  await page.evaluate(() => window.scrollTo({ top: 0 }))
  await page.click('[data-testid="nav-graph"]')
  await page.waitForSelector('[data-testid="blast-radius-canvas"]', { timeout: 10000 })
  await page.waitForTimeout(2500)
  // Click lodash transitive node if visible
  const lodashNode = page.locator('.react-flow__node', { hasText: 'lodash' }).first()
  if (await lodashNode.count()) {
    await lodashNode.click({ force: true })
  }
  await waitUntilSec(segByKey['05_graph'].end)

  // 06_plan: open Minimal Upgrade Plan, scroll to table, click Copy PR Checklist
  await page.click('[data-testid="nav-plan"]')
  await page.waitForSelector('[data-testid="upgrade-plan-table"]', { timeout: 10000 })
  await page.waitForTimeout(3500)
  await page.evaluate(() => window.scrollTo({ top: 380, behavior: 'smooth' }))
  await page.waitForTimeout(3500)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await page.waitForTimeout(800)
  await page.click('[data-testid="copy-markdown-pr"]')
  await waitUntilSec(segByKey['06_plan'].end)

  // 07_sbom_edge: return to Triage Desk, load CycloneDX SBOM, then test Malformed JSON edge case
  await page.click('[data-testid="nav-triage"]')
  await page.waitForSelector('[data-testid="sample-cyclonedx-sbom"]', { timeout: 10000 })
  await page.click('[data-testid="sample-cyclonedx-sbom"]')
  await page.waitForSelector('[data-testid="kpi-total-risk"]', { timeout: 25000 })
  await page.waitForTimeout(5500)
  await page.click('[data-testid="sample-malformed-json"]')
  await page.waitForSelector('[data-testid="parse-error-alert"]', { timeout: 10000 })
  await waitUntilSec(segByKey['07_sbom_edge'].end)

  // 08_outro: reload Payments API clean Triage Desk + hold to end
  await page.click('[data-testid="sample-payments-api"]')
  await page.waitForSelector('[data-testid="kpi-total-risk"]', { timeout: 25000 })
  await waitUntilSec(segData.totalDuration)
} finally {
  const vidPath = await page.video()?.path()
  await context.close()
  await browser.close()
  server.kill('SIGTERM')
  console.log('RECORDED_WEBM:', vidPath)
}
