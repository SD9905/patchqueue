import { chromium } from 'playwright'
import path from 'node:path'

const browser = await chromium.launch({
  headless: true,
  executablePath: '/home/box/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto('file:///workspace/beyondtomorrow-summit/patchqueue/deck/deck.html', {
  waitUntil: 'networkidle',
})
await page.pdf({
  path: '/workspace/beyondtomorrow-summit/patchqueue/docs/PatchQueue-Pitch-Deck.pdf',
  width: '1280px',
  height: '720px',
  printBackground: true,
  margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
})
await browser.close()
console.log('PDF exported successfully')
