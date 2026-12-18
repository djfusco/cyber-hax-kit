// Real-Chrome checks of Kits (docs/for-instructors.md): the instructor's page
// and the student wizard opened from a Kit link, keyboard only, in light and
// dark, at 390 and 320 px, with axe-core. Needs the built Kit served
// (npm start, or serve.mjs on dist/).
//
//   KIT=http://127.0.0.1:5173/ node scripts/e2e-kits.mjs
//
// axe-core is loaded from cdnjs for the run only; nothing here ships.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const KIT = process.env.KIT || 'http://127.0.0.1:5173/'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const AXE = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js'
const NAME = 'Week 3 <img src=x onerror=alert(1)> "logs"'
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`)
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: process.env.HEADFUL ? false : 'new', args: ['--no-first-run', '--no-default-browser-check'] })
const origin = new URL(KIT).origin
await browser.defaultBrowserContext().overridePermissions(origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write'])

async function open(url, width, scheme) {
  const page = await browser.newPage()
  page.__errors = []
  page.__dialogs = 0
  page.on('pageerror', (e) => page.__errors.push(String(e.message)))
  page.on('dialog', async (d) => { page.__dialogs++; await d.dismiss() })
  await page.setViewport({ width, height: 900 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
  await page.goto(url, { waitUntil: 'networkidle0' })
  return page
}

/** Press Tab until the focused element matches; keyboard only. */
async function tabTo(page, selector, max = 150) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((s) => document.activeElement && document.activeElement.matches(s), selector)) return true
    await page.keyboard.press('Tab')
  }
  throw new Error(`Tab never reached ${selector}`)
}
const focusRing = (page) => page.evaluate(() => {
  const s = getComputedStyle(document.activeElement)
  return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2
})
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
async function axe(page, include) {
  await page.addScriptTag({ url: AXE })
  return page.evaluate(async (inc) => {
    const r = await globalThis.axe.run(inc ? { include: inc } : document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })
    return r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`)
  }, include)
}

async function instructor(width, scheme) {
  const tag = `[${width}px ${scheme}]`
  const page = await open(`${KIT}kit-maker/`, width, scheme)
  check(`${tag} Kit page: the whole library shows`, /Showing all \d+ labs\./.test(await page.$eval('#library-shown', (e) => e.textContent)))
  check(`${tag} Kit page: no link before a name and a lab`, await page.$eval('#copy', (b) => b.disabled) && /Give your Kit a name\./.test(await page.$eval('#link-why', (e) => e.textContent)))
  await tabTo(page, '#kit-name')
  check(`${tag} Kit page: visible focus ring`, await focusRing(page))
  await page.keyboard.type(NAME)
  await tabTo(page, '#lib-text')
  await page.keyboard.type('wireshark')
  await page.waitForFunction(() => /Showing 1 of/.test(document.querySelector('#library-shown').textContent))
  check(`${tag} Kit page: search filters, and the live region says so`, true, await page.$eval('#library-shown', (e) => e.textContent))
  for (let i = 0; i < 9; i++) await page.keyboard.press('Backspace')
  await tabTo(page, '#lib-install')
  await page.keyboard.press('Space')
  const hidden = await page.$eval('#pick-tcp-handshake-wireshark', (e) => e.closest('.lab').hidden)
  check(`${tag} Kit page: "Nothing to install" hides program labs`, hidden)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => /Showing all/.test(document.querySelector('#library-shown').textContent))
  for (const id of ['log-reading', 'dispatch-bin', 'tcp-handshake-wireshark']) {
    await tabTo(page, `#pick-${id}`)
    await page.keyboard.press('Space')
  }
  await tabTo(page, '#suggest-log-reading')
  await page.keyboard.press('Space')
  await tabTo(page, '#suggest-tcp-handshake-wireshark')
  await page.keyboard.press('Space')
  await tabTo(page, '#kit-order button[data-act="up"][data-lab="tcp-handshake-wireshark"]')
  await page.keyboard.press('Enter')
  const order = await page.$$eval('#kit-order li', (li) => li.map((x) => x.dataset.lab))
  await page.waitForFunction(() => /moved to 2 of 3\./.test(document.querySelector('#kit-moved').textContent))
  check(`${tag} Kit page: a move is announced`, true, await page.$eval('#kit-moved', (e) => e.textContent))
  check(`${tag} Kit page: Up moves a lab, and focus stays on it`, order.join() === 'log-reading,tcp-handshake-wireshark,dispatch-bin' && await page.evaluate(() => document.activeElement.dataset.lab === 'tcp-handshake-wireshark'), order.join())
  check(`${tag} Kit page: count in a live region`, (await page.$eval('#kit-count', (e) => e.textContent)) === '3 labs in your Kit, 2 suggested.')
  await tabTo(page, '#copy')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => /Link copied|did not let/.test(document.querySelector('#copied').textContent), { timeout: 5000 })
  const link = await page.$eval('#link', (e) => e.value)
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')
  check(`${tag} Kit page: Copy link copies, and says so in a live region`, clip === link && /Link copied/.test(await page.$eval('#copied', (e) => e.textContent)), `${link.length} characters`)
  check(`${tag} Kit page: the link is the wizard with #kit=`, link.startsWith(`${KIT}#kit=`) && link === await page.$eval('#try', (a) => a.href))
  check(`${tag} Kit page: no sideways scroll`, await noSideScroll(page))
  const v = await axe(page)
  check(`${tag} Kit page: axe finds nothing`, v.length === 0, v.join(' | '))
  check(`${tag} Kit page: no errors, no dialogs`, page.__errors.length === 0 && page.__dialogs === 0, page.__errors.join(' | '))
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/kit-e2e/kit-maker-${width}-${scheme}.png`, fullPage: true })
  // reopened with its own link, the page starts from that Kit
  const again = await open(link.replace(KIT, `${KIT}kit-maker/`), width, scheme)
  check(`${tag} Kit page: opened with a Kit link, it starts from that Kit`, (await again.$eval('#kit-name', (e) => e.value)) === NAME && (await again.$eval('#link', (e) => e.value)) === link)
  await again.close()
  await page.close()
  return link
}

async function student(link, width, scheme) {
  const tag = `[${width}px ${scheme}]`
  const page = await open(link, width, scheme)
  const banner = await page.$eval('#kit-banner', (e) => ({ text: e.innerText, name: e.querySelector('q').textContent, imgs: document.querySelectorAll('img').length }))
  check(`${tag} Wizard: "Made by an instructor — not checked by HAX", and the name as quoted text`, /Made by an instructor — not checked by HAX\./.test(banner.text) && banner.name === NAME && banner.imgs === 0 && page.__dialogs === 0)
  check(`${tag} Wizard: no examples to start from in a Kit`, await page.$eval('.presets', (e) => e.hidden))
  await tabTo(page, '#stepper button[data-goto="3"]')
  await page.keyboard.press('Enter')
  const kitRows = await page.$$eval('#kit-labs input[name=labs]', (x) => x.map((i) => [i.value, i.checked]))
  check(`${tag} Wizard: the Kit's labs first, in its order, suggested ones ticked`, JSON.stringify(kitRows) === JSON.stringify([['log-reading', true], ['tcp-handshake-wireshark', true], ['dispatch-bin', false]]), JSON.stringify(kitRows))
  await tabTo(page, '#kit-labs input[value="log-reading"]')
  await page.keyboard.press('Space')
  check(`${tag} Wizard: a suggested lab can be unticked`, !(await page.$eval('#kit-labs input[value="log-reading"]', (e) => e.checked)))
  await tabTo(page, '#select-all')
  await page.keyboard.press('Enter')
  const all = await page.$$eval('#labs input[name=labs]', (x) => x.every((i) => i.checked || i.disabled))
  check(`${tag} Wizard: Select all`, all, await page.$eval('#pick-status', (e) => e.textContent))
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  check(`${tag} Wizard: Clear`, (await page.$$eval('#labs input[name=labs]:checked', (x) => x.length)) === 0 && /Cleared/.test(await page.$eval('#pick-status', (e) => e.textContent)))
  check(`${tag} Wizard: Clear keeps focus on its button`, await page.evaluate(() => document.activeElement.id === 'clear-all'))
  await tabTo(page, '#stepper button[data-goto="4"]', 300)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => /Pick at least one lab/.test(document.querySelector('#pick-status').textContent))
  check(`${tag} Wizard: with nothing chosen, step 4 is not reached, and a note says why`, await page.evaluate(() => document.querySelector('.step[data-step="4"]').hidden && document.activeElement.id === 's3'))
  await tabTo(page, '#more-text')
  await page.keyboard.type('permissions')
  await page.waitForFunction(() => /Showing 1 of/.test(document.querySelector('#more-shown').textContent))
  check(`${tag} Wizard: Add more from the library, with a search`, true, await page.$eval('#more-shown', (e) => e.textContent))
  await tabTo(page, '#more-labs input[value="linux-file-permissions"]')
  await page.keyboard.press('Space')
  await tabTo(page, '#kit-labs input[value="tcp-handshake-wireshark"]', 300)
  await page.keyboard.press('Space')
  check(`${tag} Wizard: no sideways scroll`, await noSideScroll(page))
  const v = await axe(page)
  check(`${tag} Wizard with a Kit: axe finds nothing`, v.length === 0, v.join(' | '))
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/kit-e2e/wizard-kit-${width}-${scheme}.png`, fullPage: true })
  await tabTo(page, '#stepper button[data-goto="4"]', 300)
  await page.keyboard.press('Enter')
  const summary = await page.$eval('#summary', (e) => e.innerText)
  check(`${tag} Wizard: builds the labs the student chose`, /Linux file permissions|Secure a file/.test(summary) && /Wireshark/.test(summary) && !/Reading logs|Splunk lab/.test(summary.split('Real Splunk lab')[0]) && /Real Splunk lab\s*No/.test(summary), summary.replace(/\s+/g, ' ').slice(0, 200))
  const cdp = await page.createCDPSession()
  fs.mkdirSync('/tmp/kit-e2e/downloads', { recursive: true })
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/kit-e2e/downloads' })
  await tabTo(page, '#download-site')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !document.querySelector('#again-row').hidden)
  check(`${tag} Wizard: "Make another site from this Kit" after building`, true)
  await tabTo(page, '#again')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => /back to the Kit/.test(document.querySelector('#kit-status').textContent))
  const reset = await page.evaluate(() => ({ step1: !document.querySelector('.step[data-step="1"]').hidden, focus: document.activeElement.id, title: document.querySelector('#title').value, kit: !!document.querySelector('#kit-banner'), ticked: [...document.querySelectorAll('input[name=labs]:checked')].map((i) => i.value) }))
  check(`${tag} Wizard: another site keeps the Kit and goes back to its suggested labs`, reset.step1 && reset.focus === 's1' && reset.title === '' && reset.kit && reset.ticked.join() === 'log-reading,tcp-handshake-wireshark', JSON.stringify(reset))
  check(`${tag} Wizard: the address still holds the Kit`, page.url() === link)
  // the shown Kit follows the address: removing the Kit link reloads the usual wizard
  await page.evaluate(() => { setTimeout(() => { location.hash = '' }, 0) })
  await new Promise((r) => setTimeout(r, 300))
  await page.waitForFunction(() => document.readyState === 'complete' && document.querySelector('#presets') && document.querySelector('#presets').children.length > 0 && !document.querySelector('#kit-banner'), { timeout: 15000 })
  check(`${tag} Wizard: removing the Kit from the address shows the usual wizard`, !(await page.$('#kit-banner')) && !(await page.$eval('.presets', (e) => e.hidden)))
  check(`${tag} Wizard: no errors, no dialogs`, page.__errors.length === 0 && page.__dialogs === 0, page.__errors.join(' | '))
  await page.close()
}

async function unchanged(width, scheme) {
  const tag = `[${width}px ${scheme}]`
  const snap = async (url) => {
    const page = await open(url, width, scheme)
    const out = await page.evaluate(() => ({ form: document.querySelector('#wizard').outerHTML, presets: document.querySelector('.presets').outerHTML, banner: !!document.querySelector('#kit-banner') }))
    out.noScroll = await noSideScroll(page)
    out.errors = page.__errors
    await page.close()
    return out
  }
  const plain = await snap(KIT)
  for (const frag of ['#', '#main', '#kit=', '#kit=not-a-kit', '#kit=eyJ2IjoyLCJuIjoiSyIsImwiOlsibG9nLXJlYWRpbmciXSwicyI6W119']) {
    const other = await snap(KIT + frag)
    check(`${tag} Wizard with ${frag}: offers exactly what it offers without`, other.form === plain.form && other.presets === plain.presets && !other.banner && other.errors.length === 0)
  }
  check(`${tag} Wizard without a Kit: no sideways scroll`, plain.noScroll)
  const page = await open(`${KIT}#kit=not-a-kit`, width, scheme)
  check(`${tag} Wizard: an unreadable Kit link says so in plain words`, /could not be read, so the wizard shows its usual choices/.test(await page.$eval('#kit-unreadable', (e) => e.textContent)))
  await page.close()
}

async function missing(link) {
  const token = link.split('#kit=')[1]
  const kit = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'))
  kit.l.push('gone-lab', 'spotting-phishing')
  const page = await open(`${KIT}#kit=${Buffer.from(JSON.stringify(kit)).toString('base64url')}`, 390, 'light')
  const note = await page.$eval('#kit-banner .note', (e) => e.textContent)
  check('Wizard: labs not in the library are skipped, with a note naming them', /2 labs in this Kit are not in this library, so they were skipped: gone-lab, spotting-phishing\./.test(note), note)
  // ?hax=local is kept on the way out of the Kit
  const local = await open(`${KIT}?hax=local#kit=${Buffer.from(JSON.stringify(kit)).toString('base64url')}`, 390, 'light')
  const out = await local.$eval('#kit-banner a', (a) => a.href)
  check('Wizard: "Use the wizard without this Kit" keeps the query, drops the Kit', out === `${KIT}?hax=local`, out)
  await local.close()
  await page.close()
}

const combos = [[390, 'light'], [320, 'dark'], [390, 'dark'], [320, 'light']]
let link = ''
for (const [w, s] of combos) {
  try {
    link = await instructor(w, s)
    await student(link, w, s)
    await unchanged(w, s)
  } catch (e) {
    check(`[${w}px ${s}] run`, false, String(e.message).slice(0, 400))
  }
}
if (link) await missing(link)
await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
