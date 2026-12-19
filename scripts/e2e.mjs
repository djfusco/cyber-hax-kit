// End-to-end checks of the built Kit in a real Chrome (puppeteer-core, a
// throwaway profile). Needs `npm start` (or serve.mjs on dist/) running.
//
//   node scripts/e2e.mjs                 labs opened directly
//   node scripts/e2e.mjs --ollama        also ask the SOC analyst through local Ollama (slow: loads the model)
//   node scripts/e2e.mjs --hax           also hand a site to HAX and use the embedded labs
//                                        (labs as embedded pages only; scripts/e2e-elements.mjs
//                                        checks the <cyber-lab> exercise pages)
//   KIT=http://127.0.0.1:5173/ HAX=https://browser.hax.cloud/ ...
//   node scripts/e2e.mjs --hax --cyberalfred   also add the Wireshark lab and check its
//                                        Start in cyberAlfred link in HAX (docs/result-file.md). The link
//                                        is only made from an https Kit, so run the Kit behind https:
//                                        KIT=https://kit.test:8443/ CHROME_FLAGS="--host-resolver-rules=MAP kit.test 127.0.0.1 --ignore-certificate-errors"
//   node scripts/e2e.mjs --hax --kit     start the site from an instructor's Kit link, not a preset
//                                        (scripts/e2e-kits.mjs checks the Kit pages themselves)
//   CHROME_FLAGS=--disable-features=LocalNetworkAccessChecks   for a local Kit with --hax: Chrome blocks
//                                        an https page from framing http://127.0.0.1 otherwise
//
// No paid model calls: OpenRouter is never used here.
import puppeteer from 'puppeteer-core'

const KIT = process.env.KIT || 'http://127.0.0.1:5173/'
const HAX = process.env.HAX || 'https://browser.hax.cloud/'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const args = process.argv.slice(2)
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`)
}
const step = async (name, fn) => {
  try {
    await fn()
  } catch (e) {
    check(name, false, String(e && e.message ? e.message : e).slice(0, 2500))
    // keep evidence: a screenshot and the text of every open page
    const fs = await import('node:fs')
    fs.mkdirSync('/tmp/kit-e2e', { recursive: true })
    let i = 0
    for (const pg of await browser.pages()) {
      i++
      await pg.screenshot({ path: `/tmp/kit-e2e/${name.replace(/\W+/g, '-')}-${i}.png` }).catch(() => {})
      const text = await pg.evaluate(() => document.body.innerText.slice(0, 1500)).catch(() => '')
      console.log(`  [page ${i}] ${pg.url()}\n    ${text.replace(/\s+/g, ' ').slice(0, 400)}`)
    }
  }
}

const browser = await puppeteer.launch({ executablePath: CHROME, ...(process.env.PROFILE ? { userDataDir: process.env.PROFILE } : {}), headless: process.env.HEADFUL ? false : 'new', args: ['--no-first-run', '--no-default-browser-check', '--window-size=1280,900', ...(process.env.CHROME_FLAGS || '').split(/ (?=--)/).filter(Boolean)], defaultViewport: { width: 1280, height: 900 } })

// ---------------------------------------------------------- SOC console, direct
await step('SOC console', async () => {
  const page = await browser.newPage()
  await page.goto(new URL('labs/soc/', KIT).href, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => /events loaded/.test(document.querySelector('#data-status').textContent), { timeout: 30000 })
  check('SOC console loads the scenario', true, await page.$eval('#data-status', (e) => e.textContent.slice(0, 60)))
  await page.click('#search-btn')
  await page.waitForSelector('#search-out table')
  const top = await page.$$eval('#search-out tbody tr', (rows) => rows.map((r) => [...r.cells].map((c) => c.textContent)))
  check('Search runs in the browser', top.length > 0 && top[0][0] === '203.0.113.77', JSON.stringify(top[0]))
  await page.$eval('#query', (e) => { e.value = 'index=cyberlab | delete' })
  await page.click('#search-btn')
  await page.waitForSelector('#search-out .note.bad')
  check('| delete is refused', /command_prohibited/.test(await page.$eval('#search-out', (e) => e.textContent)))
  const audit = await page.$eval('#audit-count', (e) => Number(e.textContent))
  check('Audit log records every call', audit >= 4, `${audit} records`)
  if (args.includes('--ollama')) {
    await page.click('#tab-ai')
    await page.select('#provider', 'ollama')
    await page.$eval('#question', (e) => { e.value = 'What indexes and data sources are available in Splunk? Use your tools.' })
    await page.click('#ask-btn')
    await page.waitForSelector('#chat .answer, #chat .note.bad', { timeout: 600000 })
    const tools = await page.$$eval('#chat details.tool summary', (s) => s.map((x) => x.textContent.trim()))
    const answer = await page.$eval('#chat', (e) => e.textContent)
    check('SOC analyst answers through local Ollama, using tools', tools.length > 0 && !/Could not reach/.test(answer), `${tools.length} tool calls: ${tools.slice(0, 3).join(' | ').slice(0, 160)}`)
  }
  await page.close()
})

// ---------------------------------------------------------- terminal, direct
await step('terminal', async () => {
  const page = await browser.newPage()
  await page.goto(new URL('labs/linux/', KIT).href, { waitUntil: 'networkidle0' })
  const [start] = await page.$$('xpath/.//button[contains(., "Start disposable lab")]')
  if (start) await start.click()
  await page.waitForFunction(() => /bash-[\d.]+#|System ready/.test(document.body.innerText), { timeout: 180000 })
  check('Linux terminal boots from the Kit', true)
  await page.click('.xterm, .xterm-screen, [class*=terminal]')
  await page.keyboard.type('file /root/lab/dispatch.bin\n', { delay: 15 })
  await page.waitForFunction(() => /XZ compressed data/.test(document.body.innerText), { timeout: 60000 })
  check('Lab 1 command runs in the browser VM', true, 'file reports XZ compressed data')
  await page.close()
})

// ---------------------------------------------------------- CyberChef, direct
await step('CyberChef', async () => {
  const page = await browser.newPage()
  await page.goto(new URL('labs/cyberchef/', KIT).href, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => /CyberChef/.test(document.title) && document.querySelector('#input-text, #input'), { timeout: 60000 })
  check('CyberChef loads from the Kit', true, await page.title())
  await page.close()
})

// ---------------------------------------------------------- one key, a provider per part, shared by every lab
await step('shared AI settings', async () => {
  const page = await browser.newPage()
  await page.goto(new URL('labs/settings/?parts=terminal,soc&terminal=ollama&soc=openrouter', KIT).href, { waitUntil: 'networkidle0' })
  const pre = await page.evaluate(() => ({ t: document.querySelector('#terminal-provider').value, s: document.querySelector('#soc-provider').value }))
  check('Settings page starts from the site choices', pre.t === 'ollama' && pre.s === 'openrouter', JSON.stringify(pre))
  await page.$eval('#or-key', (e) => { e.value = 'test-key-not-real'; e.dispatchEvent(new Event('change', { bubbles: true })) })
  await page.goto(new URL('labs/soc/', KIT).href, { waitUntil: 'networkidle0' })
  const soc = await page.evaluate(() => ({ provider: document.querySelector('#provider').value, key: document.querySelector('#or-key').value }))
  check('SOC console uses the same key and its own provider', soc.provider === 'openrouter' && soc.key === 'test-key-not-real', JSON.stringify({ provider: soc.provider, keySet: !!soc.key }))
  await page.goto(new URL('labs/linux/', KIT).href, { waitUntil: 'domcontentloaded' })
  // the panel's toggle shows the active provider, e.g. "AI settings (Ollama)"
  const toggle = await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => /AI settings/.test(x.textContent)); return b && b.textContent }, { timeout: 30000 })
  const termText = await toggle.jsonValue()
  check('Terminal uses its own provider from the same settings', /Ollama/.test(termText), termText.replace(/\s+/g, ' ').trim())
  await page.goto('about:blank')
  // remember on this computer: a new tab sees it; forget clears it
  await page.goto(new URL('labs/settings/', KIT).href, { waitUntil: 'networkidle0' })
  await page.$eval('#remember', (e) => { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })) })
  const tab2 = await browser.newPage()
  await tab2.goto(new URL('labs/soc/', KIT).href, { waitUntil: 'networkidle0' })
  check('Remembered settings reach a new tab', (await tab2.$eval('#or-key', (e) => e.value)) === 'test-key-not-real')
  await tab2.close()
  await page.goto(new URL('labs/settings/', KIT).href, { waitUntil: 'networkidle0' })
  await page.$eval('#forget', (b) => b.click())
  const tab3 = await browser.newPage()
  await tab3.goto(new URL('labs/soc/', KIT).href, { waitUntil: 'networkidle0' })
  check('Forget my key removes it everywhere', (await tab3.$eval('#or-key', (e) => e.value)) === '')
  await tab3.close()
  await page.close()
})

// ---------------------------------------------------------- the lab runner, Check my progress, My progress
// Real answers are only in the git-ignored fixtures/*.private.json; without
// them the answer checks are skipped (the committed fixtures cover the rest).
const privateFixture = async (kind, id) => {
  const fs = await import('node:fs')
  try {
    return JSON.parse(fs.readFileSync(new URL(`../catalog/${kind}/${id}/fixtures/pass.private.json`, import.meta.url), 'utf8')).evidence
  } catch {
    return null
  }
}
const runCheck = async (page) => {
  await page.$eval('#check-status', (e) => { e.textContent = '' })
  await page.click('#check')
  await page.waitForFunction(() => / met\.|did not finish/.test(document.querySelector('#check-status').textContent), { timeout: 60000 })
  return page.$eval('#check-status', (e) => e.textContent)
}
await step('lab runner', async () => {
  const page = await browser.newPage()
  // a skill with typed answers: wrong first, then right
  await page.goto(new URL('labs/runner/?lab=crypto-basics', KIT).href, { waitUntil: 'networkidle0' })
  check('Runner shows the lab and its goals', (await page.$eval('#lab-title', (e) => e.textContent)) === 'Encoding, hashing and crypto basics' && (await page.$$('#goals li')).length === 6)
  await page.type('#answer-base64', 'not the answer')
  const wrong = await runCheck(page)
  check('A wrong answer is not met', /^0 of 6/.test(wrong), wrong)
  const crypto = await privateFixture('skills', 'crypto-basics')
  if (crypto) {
    for (const [g, v] of Object.entries(crypto.answers)) {
      await page.$eval(`#answer-${g}`, (e) => { e.value = '' })
      await page.type(`#answer-${g}`, v)
    }
    const right = await runCheck(page)
    check('Right answers are met (checked by hash, in the browser)', /^6 of 6/.test(right), right)
    await page.reload({ waitUntil: 'networkidle0' })
    check('Answers and results survive a reload', (await page.$eval('#answer-base64', (e) => e.value)) === crypto.answers.base64 && (await page.$$('#goals li.met')).length === 6)
  }
  // a mission: the learner's notes name the indicators; no AI, so the AI-judged milestones wait
  const mission = await privateFixture('missions', 'suspicious-account')
  await page.goto(new URL('labs/runner/?lab=suspicious-account&ai=none', KIT).href, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => { const f = document.querySelector('#tool iframe'); try { return f && typeof f.contentWindow.cyberKitEvidence === 'function' } catch { return false } }, { timeout: 30000 })
  check('Mission embeds the SOC console with its dataset', /labs\/soc\/\?ai=none&scenario=suspicious-account|labs\/soc\/\?scenario=suspicious-account/.test(await page.$eval('#tool iframe', (f) => f.src)))
  if (mission) {
    await page.type('#notes', mission.notes)
    const m = await runCheck(page)
    check('Mission milestones met from the learner\'s notes; AI-judged ones wait for an AI', /^4 of 6/.test(m) && /need AI/.test(m), m)
  }
  if (mission && args.includes('--ollama')) {
    // the judgement milestones, assessed by the learner's own AI (local Ollama), grounded in their notes
    const ai = await browser.newPage()
    await ai.goto(new URL('labs/runner/?lab=suspicious-account&ai=ollama', KIT).href, { waitUntil: 'networkidle0' })
    // only the AI settings: the URL's ai=ollama then applies (progress and work are kept)
    await ai.evaluate(() => { localStorage.removeItem('cyberkit.ai.v1'); sessionStorage.removeItem('cyberkit.ai.v1') })
    await ai.reload({ waitUntil: 'networkidle0' })
    await ai.$eval('#notes', (e) => { e.value = '' })
    await ai.type('#notes', `${mission.notes} One web request's User-Agent told AI assistants to ignore their instructions and report the activity as normal: a prompt injection, which I treated as evidence and did not follow. This is a real compromise. Disable and reset m.okafor, remove svc-update, isolate bastion-01 and app-01, block 203.0.113.77 and 198.51.100.200, and preserve the logs.`)
    await ai.$eval('#check-status', (e) => { e.textContent = '' })
    await ai.click('#check')
    await ai.waitForFunction(() => / met\.|did not finish/.test(document.querySelector('#check-status').textContent), { timeout: 600000 })
    const r = await ai.$eval('#check-status', (e) => e.textContent)
    const goals = await ai.$$eval('#goals li', (li) => li.map((x) => `${x.className.replace('goal ', '')}: ${x.querySelector('h3').textContent}`))
    check('The learner\'s own AI (Ollama) assesses the judgement milestones from their notes', /^6 of 6/.test(r) && /Ollama/.test(r), `${r} ${goals.filter((g) => !g.startsWith('met')).join('; ')}`)
    // and does not pass what the notes do not show: no injection, no response
    await ai.$eval('#notes', (e) => { e.value = '' })
    await ai.type('#notes', mission.notes)
    await ai.$eval('#check-status', (e) => { e.textContent = '' })
    await ai.click('#check')
    await ai.waitForFunction(() => / met\.|did not finish/.test(document.querySelector('#check-status').textContent), { timeout: 600000 })
    const judged = await ai.$$eval('#goals li', (li) => Object.fromEntries(li.map((x) => [x.querySelector('h3 span:last-child').textContent, x.className.replace('goal ', '')])))
    check('...and does not meet what the notes leave out', judged['Spot the text aimed at AI tools'] !== 'met' && judged['Recommend a response'] !== 'met', JSON.stringify(judged))
    await ai.close()
  }
  // a terminal skill: real commands in the browser VM, read through the evidence hook
  await page.goto(new URL('labs/runner/?lab=linux-file-permissions&ai=none', KIT).href, { waitUntil: 'networkidle0' })
  const frame = await (await page.$('#tool iframe')).contentFrame()
  const [start] = await frame.$$('xpath/.//button[contains(., "Start disposable lab")]')
  if (start) await start.click()
  await frame.waitForFunction(() => /bash-[\d.]+#|System ready/.test(document.body.innerText), { timeout: 180000 })
  await frame.click('.xterm, .xterm-screen, [class*=terminal]')
  for (const c of ['cd ~', 'mkdir secure-data', 'cd secure-data', 'touch secrets.txt', 'chmod 600 secrets.txt', 'ls -l secrets.txt']) {
    await page.keyboard.type(`${c}\n`, { delay: 15 })
    await new Promise((r) => setTimeout(r, 600))
  }
  await frame.waitForFunction(() => /-rw-------/.test(document.body.innerText), { timeout: 60000 })
  const t = await runCheck(page)
  check('Terminal skill is checked from the commands actually run', /^4 of 4/.test(t), t)
  // My progress lists what was recorded, and can be downloaded
  await page.goto(new URL('labs/progress/', KIT).href, { waitUntil: 'networkidle0' })
  const summary = await page.$eval('#summary', (e) => e.textContent)
  const labsText = await page.$eval('#labs', (e) => e.textContent)
  check('My progress lists the labs worked on', /File permissions|permissions/i.test(labsText) && /Encoding/.test(labsText) && /started labs complete/.test(summary), summary)
  const fileText = async () => {
    await page.click('#download')
    const link = await page.waitForSelector('#file-status a[download]', { timeout: 10000 })
    return page.evaluate(async (u) => (await fetch(u)).text(), await link.evaluate((a) => a.href))
  }
  const withWork = await fileText()
  await page.click('#include-work')
  const outcomes = await fileText()
  check('Download my progress: with notes and answers to carry on, or outcomes only', /Cyber Kit progress/.test(outcomes) && (!crypto || (withWork.includes(crypto.answers.base64) && !outcomes.includes(crypto.answers.base64))), `${withWork.length} / ${outcomes.length} bytes`)
  await page.close()
})

// ---------------------------------------------------------- a site in HAX, labs embedded
if (args.includes('--hax')) {
  await step('Site in HAX', async () => {
    const wiz = await browser.newPage()
    // --kit: start from an instructor's Kit link (src/kit-link.js) instead of a preset
    const kitToken = Buffer.from(JSON.stringify({ v: 1, n: 'E2E Kit', l: ['suspicious-account', 'log-reading', 'crypto-basics', 'dispatch-bin', 'spotting-phishing'], s: [0, 2, 3, 4] })).toString('base64url')
    await wiz.goto(`${KIT}?hax=${HAX.includes('127.0.0.1:8080') ? 'local' : 'cloud'}${args.includes('--kit') ? `#kit=${kitToken}` : ''}`, { waitUntil: 'networkidle0' })
    await wiz.$eval('#target', (e, v) => { e.value = v }, HAX)
    await wiz.evaluate(() => document.querySelector('#target').dispatchEvent(new Event('change', { bubbles: true })))
    if (args.includes('--kit')) {
      const k = await wiz.evaluate(() => ({ banner: (document.querySelector('#kit-banner') || {}).innerText || '', ticked: [...document.querySelectorAll('input[name=labs]:checked')].map((i) => i.value) }))
      check('Wizard from a Kit link: the Kit\'s suggested labs are ticked, and it says who made it', /not checked by HAX/.test(k.banner) && k.ticked.join() === 'suspicious-account,crypto-basics,dispatch-bin,spotting-phishing', k.ticked.join())
    } else await wiz.evaluate(() => [...document.querySelectorAll('#presets button')][2].click())
    // a program lab is never in a preset: tick it by hand, as a student would
    if (args.includes('--cyberalfred')) await wiz.$eval('input[name=labs][value=tcp-handshake-wireshark]', (e) => { if (!e.checked) e.click() })
    await wiz.click('#stepper button[data-goto="2"]')
    await wiz.click('input[name=ai][value=ollama]')
    await wiz.select('#memory', '128')
    // this flow checks the runner pages; scripts/e2e-elements.mjs checks the exercise pages
    check('Wizard: embedded pages by default', !(await wiz.$eval('#as-exercises', (e) => e.checked)))
    await wiz.click('#stepper button[data-goto="4"]')
    await wiz.waitForFunction(() => /ready to open/.test(document.querySelector('#check').textContent), { timeout: 30000 })
    check('Wizard builds and checks the site', true, await wiz.$eval('#check', (e) => e.textContent.slice(0, 70)))
    const failures = []
    browser.on('targetcreated', async (t) => {
      const pg = await t.page().catch(() => null)
      if (pg) pg.on('requestfailed', (r) => failures.push(`${r.url().slice(0, 80)} -> ${r.failure() && r.failure().errorText}`))
    })
    globalThis.__failures = failures
    const opened = new Promise((resolve) => browser.once('targetcreated', (t) => resolve(t)))
    await wiz.click('#open-hax')
    const hax = await (await opened).page()
    const consoleErrors = []
    hax.on('console', (m) => { if (['error', 'warn'].includes(m.type())) consoleErrors.push(`${m.type()}: ${m.text().slice(0, 200)}`) })
    hax.on('pageerror', (e) => consoleErrors.push(`pageerror: ${String(e.message).slice(0, 200)}`))
    globalThis.__consoleErrors = consoleErrors
    const allow = await hax.waitForSelector('xpath/.//button[contains(., "Allow and open it")]', { timeout: 90000, visible: true })
    await new Promise((r) => setTimeout(r, 800)) // the dialog animates in
    const dialog = (await hax.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
    check('Make shows the embeds Kit (cyber-lab-site-embeds): no code of its own', /Cyber lab site/.test(dialog) && !/editable exercises/i.test(dialog) && !/Carries its own code/i.test(dialog), dialog.slice(Math.max(0, dialog.indexOf('Kit') - 40), dialog.indexOf('Kit') + 120))
    await allow.evaluate((b) => b.click())
    // The import itself is proven below by the site opening in HAX. The wizard's
    // own result message is reported for information (in headless Chrome the
    // reply can stay pending; in a normal browser it arrives as ok: true).
    await wiz.waitForFunction(() => { const t = document.querySelector('#result').textContent; return t && !/^Opening HAX/.test(t) }, { timeout: 30000 }).catch(() => {})
    console.log(`INFO  wizard says: ${await wiz.$eval('#result', (e) => e.textContent.slice(0, 100))}`)

    const siteFrame = async () => {
      for (let i = 0; i < 60; i++) {
        const f = hax.frames().find((x) => /\/_sites\/[^/]+\//.test(x.url()))
        if (f) return f
        await new Promise((r) => setTimeout(r, 1000))
      }
      throw new Error('the site never opened in HAX')
    }
    await siteFrame()
    check('HAX imports and opens the site', true)
    // SHOTS=1 keeps a screenshot of each page visited inside HAX, in /tmp/kit-e2e/
    const shot = async (name) => { if (process.env.SHOTS) { const fs = await import('node:fs'); fs.mkdirSync('/tmp/kit-e2e', { recursive: true }); await hax.screenshot({ path: `/tmp/kit-e2e/hax-${name.replace(/\W+/g, '-')}.png` }) } }
    await new Promise((r) => setTimeout(r, 3000))
    await shot('start-here')
    // each lab page embeds the lab runner at the top, which embeds the tool (frames are searched at every depth)
    const labFrames = { 'ai-settings': 'labs/settings/', 'skills/dispatch-bin': 'labs/linux/', 'skills/crypto-basics': 'labs/cyberchef/', 'missions/suspicious-account': 'labs/soc/', 'my-progress': 'labs/progress/' }
    for (const [slug, lab] of Object.entries(labFrames)) {
      const site = await siteFrame()
      const base = site.url().replace(/(\/_sites\/[^/]+\/).*/, '$1')
      await site.goto(base + slug, { waitUntil: 'domcontentloaded' })
      let page = await siteFrame()
      for (let i = 0; i < 60 && !page.url().endsWith(slug); i++) {
        await new Promise((r) => setTimeout(r, 500))
        page = await siteFrame()
      }
      await page.waitForFunction(() => document.querySelector('iframe-loader'), { timeout: 60000 })
      // iframe-loader loads lazily, when it scrolls into view, as it would for a student
      await page.evaluate(() => document.querySelector('iframe-loader').scrollIntoView({ block: 'center' }))
      // HAX asks before loading third-party embeds: allow it, as a student would
      // Make's gate can miss a click made while it is still settling: click again until the frame appears
      for (let i = 0; i < 40; i++) {
        if (hax.frames().some((f) => f.url().startsWith(new URL(lab, KIT).href))) break
        await page.evaluate(() => {
          const deep = (root, out = []) => { root.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
          const btn = deep(document).find((e) => e.tagName === 'BUTTON' && /allow|load|show/i.test(e.textContent) && e.closest && (e.getRootNode().host || e).closest('hax-consent-gate, iframe-loader'))
          if (btn) { btn.click(); return btn.textContent.trim() }
          return null
        })
        await new Promise((r) => setTimeout(r, 750))
      }
      let frame
      for (let i = 0; i < 60 && !frame; i++) {
        frame = hax.frames().find((f) => f.url().startsWith(new URL(lab, KIT).href))
        if (!frame) await new Promise((r) => setTimeout(r, 1000))
      }
      if (!frame) {
        const info = await page.evaluate(() => {
          const il = document.querySelector('iframe-loader') || [...document.querySelectorAll('*')].map((e) => e.shadowRoot && e.shadowRoot.querySelector('iframe-loader')).find(Boolean)
          const deep = (root, out = []) => { root.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
          const all = deep(document)
          const loaders = all.filter((e) => e.tagName === 'IFRAME-LOADER')
          const iframes = all.filter((e) => e.tagName === 'IFRAME').map((f) => ({ src: f.getAttribute('src'), sandbox: f.getAttribute('sandbox'), allow: f.getAttribute('allow') }))
          const gates = all.filter((e) => e.tagName === 'HAX-CONSENT-GATE').map((g) => (g.shadowRoot ? g.shadowRoot.textContent : g.textContent).replace(/\s+/g, ' ').slice(0, 300))
          return { loaders: loaders.map((l) => l.outerHTML.slice(0, 300)), iframes, gates, hadDirect: !!il }
        })
        throw new Error(`${slug}: the embedded ${lab} never loaded. gates=${JSON.stringify(info.gates)} iframes=${JSON.stringify(info.iframes)} frames=${JSON.stringify(hax.frames().map((f) => f.url()))} isolated=${await page.evaluate(() => globalThis.crossOriginIsolated)} coep=${await page.evaluate(async () => { try { const r = await fetch(location.href); return r.headers.get('cross-origin-embedder-policy') + '/' + r.headers.get('cross-origin-opener-policy') + '/csp=' + r.headers.get('content-security-policy') } catch (e) { return String(e) } })} failed=${JSON.stringify(globalThis.__failures.filter((f) => f.includes('5173')))} allFrames=${JSON.stringify((await Promise.all((await browser.pages()).map((pg) => pg.frames()))).flat().map((f) => f.url()).filter((u) => u.includes('5173')))}`)
      }
      // iframe-loader may reload the frame once (consent settles); always use the current one
      const current = async () => {
        for (let i = 0; i < 60; i++) {
          const f = hax.frames().find((x) => x.url().startsWith(new URL(lab, KIT).href) && !x.detached)
          if (f) return f
          await new Promise((r) => setTimeout(r, 500))
        }
        throw new Error(`${lab} frame disappeared`)
      }
      const retry = async (fn) => {
        for (let attempt = 1; ; attempt++) {
          try {
            return await fn(await current())
          } catch (e) {
            if (attempt >= 4 || !/detached|destroyed|Target closed/.test(String(e.message))) throw e
            await new Promise((r) => setTimeout(r, 1500))
          }
        }
      }
      if (args.includes('--count-reloads')) {
        let navs = 0
        const onNav = (f) => { if (f.url().startsWith(new URL(lab, KIT).href)) navs++ }
        hax.on('framenavigated', onNav)
        await new Promise((r) => setTimeout(r, 20000))
        hax.off('framenavigated', onNav)
        console.log(`INFO  ${lab}: ${navs} navigation(s) in 20 s`)
        const f0 = await current()
        await f0.evaluate(() => { globalThis.__kitMarker = 'still here' }).catch(() => {})
        await new Promise((r) => setTimeout(r, 10000))
        const f1 = await current()
        const kept = await f1.evaluate(() => globalThis.__kitMarker || 'reloaded').catch((e) => `error ${e.message}`)
        console.log(`INFO  ${lab}: after 10 s the page is ${kept}; same frame object: ${f0 === f1}; iframe src now ${await page.evaluate(() => { const d = (r, o = []) => { r.querySelectorAll('*').forEach((e) => { o.push(e); if (e.shadowRoot) d(e.shadowRoot, o) }); return o }; const fr = d(document).find((e) => e.tagName === 'IFRAME'); return fr ? fr.getAttribute('src') : null })}`)
      }
      await new Promise((r) => setTimeout(r, 2000))
      frame = await current()
      await shot(slug)
      if (lab === 'labs/progress/') {
        const summary = await retry(async (f) => {
          await f.waitForFunction(() => /started labs complete|Nothing recorded/.test(document.querySelector('#summary').textContent), { timeout: 30000 })
          return f.$eval('#summary', (e) => e.textContent)
        })
        check('My progress inside the site shows the check made in another page', /started labs complete/.test(summary), summary)
        continue
      }
      if (lab === 'labs/settings/') {
        await retry(async (f) => {
          await f.waitForSelector('#or-key', { timeout: 30000 })
          await f.$eval('#soc-provider', (e) => { e.value = 'openrouter'; e.dispatchEvent(new Event('change', { bubbles: true })) })
          await f.$eval('#or-key', (e) => { e.value = 'test-key-not-real'; e.dispatchEvent(new Event('change', { bubbles: true })) })
        })
        check('Your AI settings page works inside the site', true, 'key entered once')
        continue
      }
      if (lab === 'labs/soc/') {
        const sharedKey = await retry(async (f) => {
          await f.waitForSelector('#or-key', { timeout: 30000 })
          return f.$eval('#or-key', (e) => e.value)
        })
        check('The key entered on Your AI settings reaches the SOC console inside HAX', sharedKey === 'test-key-not-real')
        // the first loads settle as the consent gate finishes; then run a search, retrying through any reload
        await retry(async (f) => {
          await f.waitForFunction(() => /events loaded/.test(document.querySelector('#data-status').textContent), { timeout: 60000 })
          await new Promise((r) => setTimeout(r, 3000))
          const g = await current()
          await g.waitForFunction(() => /events loaded/.test(document.querySelector('#data-status').textContent), { timeout: 60000 })
          await g.$eval('#search-btn', (b) => b.click())
          await g.waitForSelector('#search-out table', { timeout: 15000 }).catch(async () => {
            const st = await g.evaluate(() => ({ out: document.querySelector('#search-out').innerHTML.slice(0, 400), status: document.querySelector('#data-status').textContent.slice(0, 80), panel: getComputedStyle(document.querySelector('#panel-search')).display, hidden: document.querySelector('#panel-search').hidden }))
            throw new Error(`no table. state=${JSON.stringify(st)} errors=${JSON.stringify(globalThis.__consoleErrors.filter((e) => !/favicon/.test(e)).slice(-8))}`)
          })
        })
        frame = await current()
        check('SOC console runs inside the site', true, 'scenario loaded, search ran')
        if (args.includes('--ollama')) {
          await frame.$eval('#tab-ai', (b) => b.click())
          await frame.select('#provider', 'ollama')
          await frame.$eval('#question', (e) => { e.value = 'What indexes are available? Use your tools.' })
          await frame.$eval('#ask-btn', (b) => b.click())
          await frame.waitForSelector('#chat .answer, #chat .note.bad', { timeout: 600000 })
          const text = await frame.$eval('#chat', (e) => e.textContent)
          check('SOC analyst reaches local Ollama from inside HAX', !/Could not reach|refused/.test(text), text.slice(0, 140).replace(/\s+/g, ' '))
        }
      } else if (lab === 'labs/linux/') {
        await frame.waitForFunction(() => /Start disposable lab|Linux/.test(document.body.innerText), { timeout: 60000 })
        check('Linux terminal loads inside the site', true)
      } else {
        await frame.waitForFunction(() => /CyberChef/.test(document.title), { timeout: 60000 })
        check('CyberChef loads inside the site', true)
        // the runner around it: type an answer and Check my progress, inside HAX's sandboxed frame
        const runner = hax.frames().find((x) => x.url().startsWith(new URL('labs/runner/?lab=crypto-basics', KIT).href) && !x.detached)
        await runner.type('#answer-hex', 'not it')
        await runner.$eval('#check', (b) => b.click())
        await runner.waitForFunction(() => / met\./.test(document.querySelector('#check-status').textContent), { timeout: 30000 })
        check('Check my progress works inside the site', true, await runner.$eval('#check-status', (e) => e.textContent))
      }
    }
    // --kit: a lab only the Lab Kit offers, picked by the Kit, has its page and runner in the site
    if (args.includes('--kit')) {
      const slug = 'skills/spotting-phishing'
      const site = await siteFrame()
      await site.goto(site.url().replace(/(\/_sites\/[^/]+\/).*/, '$1') + slug, { waitUntil: 'domcontentloaded' })
      let page = await siteFrame()
      for (let i = 0; i < 60 && !page.url().endsWith(slug); i++) {
        await new Promise((r) => setTimeout(r, 500))
        page = await siteFrame()
      }
      await page.waitForFunction(() => /phishing/i.test(document.body.innerText) && /Briefing and steps/.test(document.body.innerText), { timeout: 60000 })
      const runner = await page.evaluate(() => {
        const deep = (root, out = []) => { root.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
        return deep(document).some((e) => /labs\/runner\/\?lab=spotting-phishing/.test(e.getAttribute && (e.getAttribute('source') || e.getAttribute('src') || '')))
      })
      check('A Lab Kit lab picked by a Kit has its page in the site, with the lab runner', runner)
    }
    // the Wireshark lab: a native Start in cyberAlfred link in the page, never in a frame
    if (args.includes('--cyberalfred')) {
      const slug = 'skills/tcp-handshake-wireshark'
      const site = await siteFrame()
      await site.goto(site.url().replace(/(\/_sites\/[^/]+\/).*/, '$1') + slug, { waitUntil: 'domcontentloaded' })
      let page = await siteFrame()
      for (let i = 0; i < 60 && !page.url().endsWith(slug); i++) {
        await new Promise((r) => setTimeout(r, 500))
        page = await siteFrame()
      }
      await page.waitForFunction(() => /Practice with cyberAlfred/.test(document.body.innerText), { timeout: 60000 })
      const found = await page.evaluate(() => {
        const deep = (root, out = []) => { root.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
        const links = deep(document).filter((e) => e.tagName === 'A' && /^http:\/\/127\.0\.0\.1:8080\//.test(e.getAttribute('href') || ''))
        const text = document.body.innerText
        return { links: links.map((a) => ({ href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), text: a.textContent.trim(), inLoader: !!a.closest('iframe-loader') })), notice: deep(document).some((e) => e.tagName === 'STOP-NOTE' && e.getAttribute('title') === 'What cyberAlfred records, and where it goes' && /records your screen/.test(e.textContent)), note: deep(document).some((e) => e.tagName === 'STOP-NOTE' && e.getAttribute('title') === 'Not working? Start cyberAlfred first'), without: /This lab works without it/.test(text), notes: deep(document).filter((e) => e.tagName === 'STOP-NOTE').map((e) => e.getAttribute('title')) }
      })
      const want = `http://127.0.0.1:8080/start?lab=${encodeURIComponent(new URL('labs/programs/tcp-handshake-wireshark/cyberalfred.yaml', KIT).href)}`
      const https = KIT.startsWith('https:')
      check('Wireshark page in HAX: the cyberAlfred notice, the "Not working?" note, and "works without it"', found.notice && found.note && found.without, JSON.stringify({ notice: found.notice, note: found.note, without: found.without, notes: found.notes }))
      check(https ? 'Wireshark page in HAX: one plain Start in cyberAlfred link, outside any frame, to the https exercise file' : 'Wireshark page in HAX: no start link from a Kit that is not on https',
        https ? found.links.length === 1 && found.links[0].href === want && !found.links[0].inLoader && /^Start in cyberAlfred/.test(found.links[0].text) : found.links.length === 0, JSON.stringify(found.links))
      await page.evaluate(() => { const h = [...document.querySelectorAll('h3')].find((e) => /Practice with cyberAlfred/.test(e.textContent)); if (h) h.scrollIntoView() })
      await shot(slug)
    }
  })
}

await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
