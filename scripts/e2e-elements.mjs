// Real-Chrome checks of the <cyber-lab> exercise pages a site carries as its
// own code (docs/packaging-elements.md). Needs `npm start` running.
//
//   node scripts/e2e-elements.mjs           Make (browser.hax.cloud) and, with
//                                           HAXCMS_BOILERPLATE, a static published copy
//   HAXCMS_BOILERPLATE=<haxcms-nodejs>/src/boilerplate/site  the boilerplate the
//                                           static copy is built from (ghpages.html);
//                                           haxcms-nodejs v26.12.0 or later, whose
//                                           ghpages.html says HAXCMSContext="published"
//   KIT=http://127.0.0.1:5173/ HAX=https://browser.hax.cloud/ SHOTS=screenshots/wizard-elements
//   CHROME_FLAGS=--disable-features=LocalNetworkAccessChecks   lets Make (https) reach a local Kit
//
// Make: the wizard builds the site, Open in HAX hands it over; the elements
// must load, register with the HAX editor (elementList, Blocks), and come
// back from the editor with every attribute (a save round trip).
// Static: the site as published, build/ from cdn.hax.cloud; the exercises
// render and run, axe-core finds nothing in them in light and dark, at 360px
// and 1280px, and there is one lit. axe-core is loaded from cdnjs for the
// test only (MPL-2.0, test use, docs/licensing.md). No paid model calls.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const KIT = process.env.KIT || 'http://127.0.0.1:5173/'
const HAX = process.env.HAX || 'https://browser.hax.cloud/'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = path.resolve(root, process.env.SHOTS || 'screenshots/wizard-elements')
const BOILERPLATE = process.env.HAXCMS_BOILERPLATE || ''
const AXE = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js'
const TAGS = ['cyber-lab', 'cyber-lab-goal', 'cyber-lab-settings', 'lab-embed']
const EXERCISES = { 'skills/log-reading': 'log-reading', 'skills/crypto-basics': 'crypto-basics', 'missions/suspicious-account': 'suspicious-account' }
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: CHROME, headless: process.env.HEADFUL ? false : 'new', args: ['--no-first-run', '--no-default-browser-check', ...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean)], defaultViewport: { width: 1280, height: 900 } })
const step = async (name, fn) => {
  try {
    await fn()
  } catch (e) {
    check(name, false, String(e && e.message ? e.message : e).slice(0, 1500))
  }
}

// a page's exercise, read inside the page (shadow roots included)
const readLab = () => {
  const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
  const lab = deep(document).find((e) => e.tagName === 'CYBER-LAB')
  const store = globalThis.HaxStore && globalThis.HaxStore.instance
  return {
    defined: ['cyber-lab', 'cyber-lab-goal', 'cyber-lab-settings', 'lab-embed'].filter((t) => customElements.get(t)),
    rendered: !!(lab && lab.shadowRoot && lab.shadowRoot.textContent.trim()),
    goals: lab ? lab.querySelectorAll('cyber-lab-goal').length : 0,
    registered: store && store.elementList ? ['cyber-lab', 'cyber-lab-goal', 'cyber-lab-settings', 'lab-embed'].filter((t) => store.elementList[t]) : [],
    gizmos: store && store.gizmoList ? store.gizmoList.filter((g) => /^(cyber-lab|lab-embed)/.test(g.tag)).map((g) => g.title) : [],
    lits: Object.keys(globalThis.litElementVersions || {}),
  }
}

// ------------------------------------------------------------- Make
await step('Make', async () => {
  const wiz = await browser.newPage()
  await wiz.goto(`${KIT}?hax=${HAX.includes('127.0.0.1:8080') ? 'local' : 'cloud'}`, { waitUntil: 'networkidle0' })
  await wiz.evaluate(() => [...document.querySelectorAll('#presets button')][2].click()) // everything
  await wiz.click('#stepper button[data-goto="2"]')
  await wiz.click('input[name=ai][value=none]')
  // the default is embedded pages; exercises are the Advanced choice
  check('Wizard: "Labs as editable exercises" is off by default', !(await wiz.$eval('#as-exercises', (e) => e.checked)))
  await wiz.$eval('#as-exercises', (e) => e.click())
  await wiz.click('#stepper button[data-goto="4"]')
  await wiz.waitForFunction(() => /ready to open/.test(document.querySelector('#check').textContent), { timeout: 30000 })
  const note = await wiz.$eval('#check', (e) => e.textContent)
  check('Wizard checks the site; the checker names its own code', /custom\/build\/custom\.es6\.js/.test(note), note.slice(0, 90))
  await wiz.screenshot({ path: path.join(SHOTS, 'wizard-ready.png') })
  const opened = new Promise((resolve) => browser.once('targetcreated', resolve))
  await wiz.click('#open-hax')
  const hax = await (await opened).page()
  const missing = []
  hax.on('response', (r) => { if (r.status() === 404) missing.push(r.url()) })
  const allow = await hax.waitForSelector('xpath/.//button[contains(., "Allow and open it")]', { timeout: 120000, visible: true })
  await wait(1500)
  const dialog = (await hax.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
  console.log(`INFO  Make asks: ${dialog.slice(dialog.indexOf('wants to send'), dialog.indexOf('wants to send') + 300)}`)
  check('Make shows the code-carrying Kit (cyber-lab-site)', /editable exercises/i.test(dialog) && /Carries its own code/i.test(dialog), dialog.slice(dialog.indexOf('Kit') - 40, dialog.indexOf('Kit') + 80))
  await hax.screenshot({ path: path.join(SHOTS, 'make-consent.png') })
  await allow.evaluate((b) => b.click())
  const siteFrame = async () => {
    for (let i = 0; i < 90; i++) {
      const f = hax.frames().find((x) => /\/_sites\/[^/]+\//.test(x.url()))
      if (f) return f
      await wait(1000)
    }
    throw new Error('the site never opened in HAX')
  }
  await siteFrame()
  check('Make imports the site', true)
  for (const [slug, id] of Object.entries(EXERCISES)) {
    let site = await siteFrame()
    const base = site.url().replace(/(\/_sites\/[^/]+\/).*/, '$1')
    await site.goto(base + slug, { waitUntil: 'domcontentloaded' })
    await wait(6000)
    site = await siteFrame()
    const info = await site.evaluate(readLab)
    check(`Make ${id}: defined and rendered`, info.defined.length === 4 && info.rendered && info.goals > 0, JSON.stringify({ goals: info.goals, defined: info.defined.length }))
    check(`Make ${id}: registered with the HAX editor`, TAGS.every((t) => info.registered.includes(t)) && info.gizmos.length === 4, info.gizmos.join(', '))
    await hax.screenshot({ path: path.join(SHOTS, `make-${id}.png`) })
  }
  check('Make: no locales requests fail (the site build has none)', !missing.some((u) => /\/locales\//.test(u)), missing.filter((u) => /locales/.test(u)).slice(0, 3).join(' '))
  // the AI key: no Remember in a site, kept in page memory across HAX's own
  // page changes (no reload), never in storage
  {
    let f = await siteFrame()
    const base = f.url().replace(/(\/_sites\/[^/]+\/).*/, '$1')
    await f.goto(base + 'ai-settings', { waitUntil: 'domcontentloaded' })
    await wait(6000)
    f = await siteFrame()
    const key = 'sk-or-v1-e2e-memory-only-not-a-real-key'
    const set = await f.evaluate(async (k) => {
      const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
      const el = deep(document).find((e) => e.tagName === 'CYBER-LAB-SETTINGS')
      if (!el) return { why: 'no <cyber-lab-settings>' }
      const sel = el.shadowRoot.querySelector('#ai-provider')
      sel.value = 'openrouter'
      sel.dispatchEvent(new Event('change'))
      await new Promise((r) => setTimeout(r, 500))
      const input = el.shadowRoot.querySelector('#ai-key')
      input.value = k
      input.dispatchEvent(new Event('change'))
      await new Promise((r) => setTimeout(r, 300))
      globalThis.__e2eNoReload = true
      return { why: '', remember: !!el.shadowRoot.querySelector('input[type=checkbox]'), memoryNote: /never stores your key/.test(el.shadowRoot.textContent) }
    }, key)
    check('Make: the site\'s AI settings offer no Remember', !set.why && !set.remember && set.memoryNote, JSON.stringify(set))
    // HAX's own page change (its router; no reload), there and back
    const go = async (slug) => {
      await f.evaluate((u) => { globalThis.history.pushState({}, '', u); globalThis.dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, base + slug)
      await wait(4000)
      f = await siteFrame()
    }
    await go('missions/suspicious-account')
    const there = await f.evaluate(() => {
      const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
      const lab = deep(document).find((e) => e.tagName === 'CYBER-LAB')
      return { same: globalThis.__e2eNoReload === true, lab: lab ? lab.getAttribute('lab-id') : null }
    })
    await go('ai-settings')
    const back = await f.evaluate((k) => {
      const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
      const el = deep(document).find((e) => e.tagName === 'CYBER-LAB-SETTINGS')
      const input = el && el.shadowRoot.querySelector('#ai-key')
      const stored = [globalThis.localStorage, globalThis.sessionStorage].some((st) => { for (let i = 0; i < st.length; i++) if (String(st.getItem(st.key(i))).includes(k)) return true; return false })
      return { same: globalThis.__e2eNoReload === true, key: input ? input.value === k : false, stored }
    }, key)
    check('Make: the key lasts across HAX page changes (no reload) and is never stored', there.same && there.lab === 'suspicious-account' && back.same && back.key && !back.stored, JSON.stringify({ there, back }))
    // a reload forgets it
    await f.goto(base + 'ai-settings', { waitUntil: 'domcontentloaded' })
    await wait(6000)
    f = await siteFrame()
    const after = await f.evaluate(() => {
      const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
      const el = deep(document).find((e) => e.tagName === 'CYBER-LAB-SETTINGS')
      const input = el && el.shadowRoot.querySelector('#ai-key')
      return input ? input.value : ''
    })
    check('Make: a reload forgets the key', after === '', after ? 'still there' : '')
  }
  // the editor's save path: HAX imports the page into hax-body (importContent,
  // as when editing starts) and serializes it back (haxToContent, what Save sends)
  const site = await siteFrame()
  const authored = fs.readFileSync(path.join(root, 'catalog/missions/suspicious-account/exercise.html'), 'utf8')
  const trip = await site.evaluate(async (source) => {
    const s = globalThis.HaxStore && globalThis.HaxStore.instance
    for (let i = 0; i < 60 && !(s && s.activeHaxBody); i++) await new Promise((r) => setTimeout(r, 500))
    if (!s || !s.activeHaxBody) return { html: '', why: 'no hax-body' }
    await s.activeHaxBody.importContent(source)
    await new Promise((r) => setTimeout(r, 3000))
    const html = await s.activeHaxBody.haxToContent()
    const rendered = !!s.activeHaxBody.querySelector('cyber-lab') && !!s.activeHaxBody.querySelector('cyber-lab').shadowRoot
    return { html, why: /<cyber-lab lab-id="suspicious-account"/.test(html) ? (rendered ? '' : 'not rendered in hax-body') : 'no <cyber-lab> in what HAX would save' }
  }, authored)
  if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, trip.html)
  const attrs = (h) => [...h.matchAll(/<cyber-lab-goal\b([^>]*)>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])))
  const before = attrs(authored)
  const after = attrs(trip.html)
  const norm = (v) => v.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  const lost = before.flatMap((g, i) => Object.entries(g).filter(([k, v]) => !after[i] || norm(after[i][k] || '') !== norm(v)).map(([k]) => `${g['goal-id']}.${k}`))
  check('Make: HAX imports and saves the exercise with every goal and attribute', !trip.why && after.length === before.length && !lost.length, lost.length ? `lost: ${lost.join(', ')}` : `${after.length} of ${before.length} goals${trip.why ? `, ${trip.why}` : ''}`)
  // and through the Edit button, as an author: a real click, then what Save would send
  const btn = await site.evaluateHandle(() => {
    const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
    return deep(document).find((e) => e.id === 'editbutton') || null
  })
  if (btn && (await btn.evaluate((e) => !!e))) {
    await site.goto((await siteFrame()).url().replace(/(\/_sites\/[^/]+\/).*/, '$1') + 'missions/suspicious-account', { waitUntil: 'domcontentloaded' })
    await wait(6000)
    const f = await siteFrame()
    const b2 = await f.evaluateHandle(() => {
      const deep = (r, out = []) => { r.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
      return deep(document).find((e) => e.id === 'editbutton')
    })
    await b2.click()
    await wait(8000)
    const edit = await f.evaluate(async () => {
      const s = globalThis.HaxStore.instance
      const body = s.activeHaxBody
      return { editMode: !!(body && body.hasAttribute('edit-mode')), html: body ? await body.haxToContent() : '' }
    })
    if (process.env.DUMP) fs.writeFileSync(`${process.env.DUMP}.edit.html`, edit.html)
    const inEdit = attrs(edit.html)
    const lostEdit = before.flatMap((g, i) => Object.entries(g).filter(([k, v]) => !inEdit[i] || norm(inEdit[i][k] || '') !== norm(v)).map(([k]) => `${g['goal-id']}.${k}`))
    check('Make: in edit mode (Edit clicked), Save would keep every goal and attribute', edit.editMode && inEdit.length === before.length && !lostEdit.length, `edit mode ${edit.editMode}, ${inEdit.length} goals${lostEdit.length ? `, lost: ${lostEdit.slice(0, 6).join(', ')}` : ''}`)
  }
  await hax.screenshot({ path: path.join(SHOTS, 'make-editing.png') })
  await hax.close()
  await wiz.close()
})

// ------------------------------------------------------------- a static published copy
if (!BOILERPLATE) console.log('SKIP  static copy: set HAXCMS_BOILERPLATE to haxcms-nodejs src/boilerplate/site')
else {
  await step('static', async () => {
    // Before haxcms-nodejs v26.12.0 (7a0de886f), ghpages.html said
    // HAXCMSContext="php". Every page of the static copy then loaded
    // ../../system/api/v1/session/connection-settings as a script, which a
    // static host answers with a 404 or, on a host that serves index.html for
    // a route, an HTML page: "Unexpected token '<'" on every page.
    const shell = fs.readFileSync(path.join(BOILERPLATE, 'ghpages.html'), 'utf8')
    const context = (shell.match(/HAXCMSContext\s*=\s*["']([^"']*)["']/) || [])[1]
    check('static: the boilerplate\'s ghpages.html says HAXCMSContext="published"', context === 'published', context === 'published' ? '' : `it says "${context}"; HAXCMS_BOILERPLATE is older than haxcms-nodejs v26.12.0, update it`)
    const { buildSite } = await import('../src/build-site.js')
    const out = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'kit-static-'))
    try {
      fs.cpSync(BOILERPLATE, out, { recursive: true, filter: (s) => !/\/(pages|files|custom|docker|node_modules)(\/|$)/.test(s.slice(BOILERPLATE.length)) })
      const { files, siteJson } = buildSite({ labs: Object.values(EXERCISES), ai: 'openrouter', memoryGb: 16, title: 'Static copy', embedsOnly: false }, { siteId: 'static-1', now: 1796000000, kitUrl: KIT })
      for (const [p, v] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(out, p)), { recursive: true })
        fs.writeFileSync(path.join(out, p), v)
      }
      const gh = shell.replaceAll('{{ title }}', siteJson.title).replaceAll('{{ hexCode }}', '#001e44').replaceAll('{{ metaDescription }}', '').replaceAll('{{ socialImage }}', '').replace(/\{%[^%]*%\}/g, '')
      fs.writeFileSync(path.join(out, 'index.html'), gh)
      fs.writeFileSync(path.join(out, '404.html'), gh)
      const types = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.png': 'image/png', '.css': 'text/css', '.svg': 'image/svg+xml' }
      // a static host: files as they are, a 404 for a missing file, index.html for a route
      const srv = http.createServer((q, r) => {
        const rel = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '')
        let f = path.resolve(out, rel)
        if (!f.startsWith(out)) return r.writeHead(404).end()
        if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html')
        if (!fs.existsSync(f)) {
          if (path.extname(rel)) return r.writeHead(404, { 'content-type': 'text/plain' }).end('not found')
          f = path.join(out, 'index.html')
        }
        r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' })
        fs.createReadStream(f).pipe(r)
      }).listen(5197, '127.0.0.1')
      try {
        const page = await browser.newPage()
        const errors = []
        page.on('pageerror', (e) => errors.push(`${e.message.slice(0, 160)} (${page.url().replace(/^https?:\/\/[^/]+/, '')})`))
        // a script answered with a page (a 404 page, or index.html for a route)
        const htmlScripts = new Set()
        page.on('response', (r) => {
          if (r.request().resourceType() === 'script' && /html/.test(r.headers()['content-type'] || '')) htmlScripts.add(`${r.url().replace(/^https?:\/\/127\.0\.0\.1:5197/, '')} (on ${page.url().replace(/^https?:\/\/[^/]+/, '')})`)
        })
        for (const [slug, id] of Object.entries(EXERCISES)) {
          for (const scheme of ['light', 'dark']) {
            for (const width of [360, 1280]) {
              await page.setViewport({ width, height: 900 })
              await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
              await page.goto(`http://127.0.0.1:5197/${slug}`, { waitUntil: 'networkidle0', timeout: 90000 })
              await page.waitForFunction(() => customElements.get('cyber-lab'), { timeout: 30000 })
              await wait(2500)
              const info = await page.evaluate(readLab)
              const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
              await page.addScriptTag({ url: AXE })
              const axe = await page.evaluate(async () => {
                const r = await globalThis.axe.run({ include: [['cyber-lab']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })
                return r.violations.map((v) => `${v.id} (${v.nodes.length})`)
              })
              const tag = `${id}-${scheme}-${width}`
              check(`static ${tag}: renders, one lit, axe clean${width === 360 ? ', no sideways scroll' : ''}`, info.rendered && info.goals > 0 && info.lits.length === 1 && !axe.length && (width !== 360 || scroll <= 0), JSON.stringify({ goals: info.goals, lits: info.lits, axe, scroll }))
              await page.screenshot({ path: path.join(SHOTS, `static-${tag}.png`), fullPage: width === 360 })
            }
          }
        }
        // the exercise runs: a wrong answer is not met
        await page.setViewport({ width: 1280, height: 900 })
        await page.goto('http://127.0.0.1:5197/skills/log-reading', { waitUntil: 'networkidle0' })
        await page.waitForFunction(() => customElements.get('cyber-lab'), { timeout: 30000 })
        await wait(1500)
        const run = await page.evaluate(async () => {
          const goal = document.querySelector('cyber-lab-goal')
          const input = goal.shadowRoot.querySelector('input, textarea')
          input.value = 'not the answer'
          input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
          const lab = document.querySelector('cyber-lab')
          const btn = [...lab.shadowRoot.querySelectorAll('button')].find((b) => /Check my progress/.test(b.textContent))
          btn.click()
          await new Promise((r) => setTimeout(r, 2000))
          return { status: lab.shadowRoot.textContent.replace(/\s+/g, ' ').match(/\d+ of \d+[^.]*\./) }
        })
        check('static: Check my progress runs in the published copy', !!run.status && /^0 of/.test(run.status[0]), run.status && run.status[0])
        // the SOC mission's tool: the Kit's lab supplier file lists the SOC
        // console as "soc", its default; the page names it
        // (tool-lab="<Kit host>#soc"), Start loads it from the Kit's origin,
        // and it connects and answers a request
        const soc = async (dropToolLab) => {
          await page.goto('http://127.0.0.1:5197/missions/suspicious-account', { waitUntil: 'networkidle0', timeout: 90000 })
          await page.waitForFunction(() => customElements.get('cyber-lab'), { timeout: 30000 })
          return page.evaluate(async (drop) => {
            const lab = document.querySelector('cyber-lab')
            const toolLab = lab.getAttribute('tool-lab')
            // a page saved before tool-lab existed
            if (drop) { lab.removeAttribute('tool-lab'); await lab.updateComplete }
            const embed = () => lab.shadowRoot.querySelector('lab-embed')
            const want = drop ? '' : toolLab
            for (let i = 0; i < 60 && !(embed() && embed().lab === want && embed()._state && embed()._state.phase === 'ask' && embed()._key && JSON.parse(embed()._key).lab === want); i++) await new Promise((r) => setTimeout(r, 250))
            const e = embed()
            const st = e && e._state
            if (!st || st.phase !== 'ask') return { toolLab, why: `phase ${st && st.phase} ${st && st.error}` }
            const r = st.resolved
            const ready = new Promise((resolve) => e.addEventListener('lab-embed-ready', (ev) => resolve(ev.detail), { once: true }))
            const started = await e.start()
            const detail = await Promise.race([ready, new Promise((resolve) => setTimeout(() => resolve(null), 30000))])
            const f = e.shadowRoot.querySelector('iframe')
            let evidence = null
            try { evidence = await e.requestEvidence() } catch (err) { evidence = { error: String(err) } }
            return { toolLab, lab: e.lab, resolvedLab: r.lab, labUrl: r.labUrl, started, ready: !!detail, goals: detail ? detail.goals.length : 0, allow: f && f.getAttribute('allow'), src: f && f.getAttribute('src'), evidence: evidence && Object.keys(evidence) }
          }, dropToolLab)
        }
        const named = await soc(false)
        const socRef = `${new URL(KIT).hostname}#soc`
        check('static SOC: the exercise names its lab (tool-lab="<Kit host>#soc")', named.toolLab === socRef && named.lab === socRef, JSON.stringify({ toolLab: named.toolLab, lab: named.lab, why: named.why }))
        check('static SOC: resolved from the lab supplier file, the SOC console on the Kit origin', named.resolvedLab === 'soc' && new URL(named.labUrl || 'x:').href === new URL('labs/soc/', KIT).href, JSON.stringify({ resolvedLab: named.resolvedLab, labUrl: named.labUrl }))
        check('static SOC: Start loads it, it connects and lists its goals', named.started && named.ready && named.goals > 0, JSON.stringify({ started: named.started, ready: named.ready, goals: named.goals }))
        check('static SOC: the frame has hax-lab-host and the local network permissions (needs.localAI)', /hax-lab-host=http%3A%2F%2F127\.0\.0\.1%3A5197/.test(named.src || '') && named.allow === 'clipboard-write; local-network-access; local-network; loopback-network', JSON.stringify({ allow: named.allow }))
        check('static SOC: requestEvidence answers', Array.isArray(named.evidence) && named.evidence.includes('commands'), JSON.stringify(named.evidence))
        await page.screenshot({ path: path.join(SHOTS, 'static-soc-connected.png') })
        const old = await soc(true)
        check('static SOC: a page saved without tool-lab still gets the SOC console (the default)', old.resolvedLab === 'soc' && old.started && old.ready, JSON.stringify({ lab: old.lab, resolvedLab: old.resolvedLab, ready: old.ready, why: old.why }))
        check('static: no script is answered with an HTML page', !htmlScripts.size, [...htmlScripts].slice(0, 3).join(' | '))
        check('static: no page errors', !errors.length, errors.slice(0, 3).join(' | '))
        await page.close()
      } finally {
        srv.close()
      }
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  })
}

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length} of ${results.length} passed`)
process.exit(failed.length ? 1 : 0)
