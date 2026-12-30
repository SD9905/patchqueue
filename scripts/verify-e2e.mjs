import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import path from 'node:path'

const ROOT = '/workspace/beyondtomorrow-summit/patchqueue'
const SHOTS = path.join(ROOT, 'docs/screenshots')

const server = spawn('npm', ['run', 'preview'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
})

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('vite preview timeout')), 15000)
  server.stdout.on('data', (chunk) => {
    const s = chunk.toString()
    if (s.includes('4173') || s.includes('Local:')) {
      clearTimeout(timer)
      resolve()
    }
  })
  server.stderr.on('data', (chunk) => {
    const s = chunk.toString()
    if (s.includes('4173')) {
      clearTimeout(timer)
      resolve()
    }
  })
})

const consoleErrors = []
const pageErrors = []

const browser = await chromium.launch({ headless: true, executablePath: "/home/box/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome" })
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  colorScheme: 'dark',
})
const page = await context.newPage()

page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => {
  pageErrors.push(err.message)
})

try {
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
  // Wait for KPIs & table to populate
  await page.waitForSelector('[data-testid="kpi-total-risk"]', { timeout: 25000 })
  await page.waitForSelector('[data-testid="findings-table"] tbody tr', { timeout: 25000 })
  await page.waitForTimeout(800)

  const kpiRisk = await page.textContent('[data-testid="kpi-total-risk"]')
  const kpiKev = await page.textContent('[data-testid="kpi-kev"]')
  const kpiRed = await page.textContent('[data-testid="kpi-reduction"]')
  const kpiUpg = await page.textContent('[data-testid="kpi-upgrades"]')
  const rowCount = await page.locator('[data-testid="findings-table"] tbody tr').count()
  console.log('PAYMENTS KPI:', { kpiRisk, kpiKev, kpiRed, kpiUpg, rowCount })

  // 1. Triage Desk screenshot
  await page.screenshot({ path: path.join(SHOTS, '01-triage-desk.png'), fullPage: false })

  // 2. Blast-Radius Graph screenshot
  await page.click('[data-testid="nav-graph"]')
  await page.waitForSelector('[data-testid="blast-radius-canvas"]', { timeout: 10000 })
  await page.waitForTimeout(900)
  await page.screenshot({ path: path.join(SHOTS, '02-blast-radius-graph.png'), fullPage: false })

  // 3. Minimal Upgrade Plan screenshot
  await page.click('[data-testid="nav-plan"]')
  await page.waitForSelector('[data-testid="upgrade-plan-table"] tbody tr', { timeout: 10000 })
  await page.waitForTimeout(900)
  const planRows = await page.locator('[data-testid="upgrade-plan-table"] tbody tr').count()
  console.log('PLAN ROWS:', planRows)
  await page.screenshot({ path: path.join(SHOTS, '03-upgrade-plan.png'), fullPage: false })

  // 4. Edge-case validation screenshot (Malformed JSON)
  await page.click('[data-testid="nav-triage"]')
  await page.waitForSelector('[data-testid="sample-malformed-json"]', { timeout: 10000 })
  await page.click('[data-testid="sample-malformed-json"]')
  await page.waitForSelector('[data-testid="parse-error-alert"]', { timeout: 10000 })
  await page.waitForTimeout(400)
  const errText = await page.textContent('[data-testid="parse-error-alert"]')
  console.log('EDGE CASE ERROR:', errText?.trim().slice(0, 140))
  await page.screenshot({ path: path.join(SHOTS, '04-edge-case-validation.png'), fullPage: false })

  // Test refresh on hash route (#plan) to verify zero 404 on GitHub Pages
  await page.click('[data-testid="sample-fintech-dashboard"]')
  await page.waitForSelector('[data-testid="kpi-total-risk"]', { timeout: 25000 })
  await page.click('[data-testid="nav-plan"]')
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="upgrade-plan-table"]', { timeout: 25000 })
  console.log('HASH RELOAD OK, URL:', page.url())

  console.log('CONSOLE ERRORS:', consoleErrors.length, consoleErrors)
  console.log('PAGE ERRORS:', pageErrors.length, pageErrors)
  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    process.exitCode = 1
  }
} finally {
  await browser.close()
  server.kill('SIGTERM')
}
