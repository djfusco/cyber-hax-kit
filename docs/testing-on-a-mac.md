# Testing the whole loop on a Mac

## 1. The wizard

```bash
cd ~/code/cyber-hax-kit && nvm use && npm start   # http://127.0.0.1:5173/
```

## 2. HAX

- **browser.hax.cloud.** Nothing to run: it's the wizard's default.
- **Local HAX.**
  1. Clone https://github.com/haxtheweb/haxcms-browser and run `npm start` (the
     first build takes several minutes).
  2. Open the wizard as http://127.0.0.1:5173/?hax=local, or pick "HAX on this
     computer" under Advanced in step 4.

Each preset should report "Checked with HAX's own site checker … ready to open",
and Open in HAX should end with "Your Workbench … is open in HAX".

## 3. The labs and Check my progress

Everything runs from `dist/`: the terminal, CyberChef, the SOC console, the lab
runner and My progress. `node scripts/e2e.mjs` runs all of this in a throwaway
Chrome profile. By hand:

1. Open http://127.0.0.1:5173/labs/runner/?lab=linux-file-permissions, start
   the VM, do the four steps, and press **Check my progress**. Expect 4 of 4,
   with no AI.
2. Open `?lab=crypto-basics`, type a wrong answer, and check: 0 of 6. Then type
   the real ones (from `fixtures/pass.private.json` if you have it).
3. Open `?lab=suspicious-account`, write notes as you investigate, and check.
   The four fact milestones are checked from your notes; the last two need an
   AI.
4. Open http://127.0.0.1:5173/labs/progress/: both labs are listed. Download the
   file, delete your progress, then load the file again.

HAX itself can't frame `127.0.0.1` (Chrome's local network access rules), so
the embedded checks inside HAX (`--hax`) run against the deployed Kit:
`KIT=https://cyber-hax-kit.vercel.app/ node scripts/e2e.mjs --hax`.

## 4. The real Splunk lab, word for word (needs you: two steps can't be automated)

Run it twice: once with local Ollama, once with OpenRouter. Each run follows a
generated Workbench's **Set up your lab** pages exactly. Two steps are yours
alone:

- **The Splunk terms.** `make env` asks you to accept the Splunk General Terms.
  Only you can accept them.
- **The OpenRouter key.** You paste your own key into `.env`.

The lab is public and the OpenRouter support is on `main`, so the page's clone
command works as written. (The earlier test cloned the branch from the local
checkout.)

```bash
cd ~
git clone https://github.com/djfusco/local-ai-cyberlab.git
cd local-ai-cyberlab
make env          # type y after reading the terms
# Ollama run: no edits.  OpenRouter run: set AI_PROVIDER, OPENROUTER_API_KEY, DEFAULT_MODEL
make preflight
make setup
make ingest
make status
make smoke        # want: 6/6 checks passed
```

To switch the same clone to OpenRouter for the second run, edit the three AI lines
in `.env`, then `make start` and `make smoke`. You don't need to set up again.

If any expected output on the page differs from what you see, the fix belongs in
`src/content/setup.js`. Note the difference and it is a one-line change there.

## What was already verified on this Mac (30 November 2026)

- **Unit tests.** `npm test`: 48/48 pass.
- **Presets.** `npm run build:zips --check`: all 6 preset/AI zips pass
  hax-site-check with no errors or warnings.
- **Opening in HAX:**
  - browser.hax.cloud returned `ok: true`; the theme, picture and every element
    loaded with none undefined;
  - local haxcms-browser returned `ok: true`; Don't allow returned `declined`,
    with a plain message.
- **Downloads.** Both downloads work, and the config zip holds placeholders only.
- **Editing.** An edit and save on a 360px-wide page round-trips. Pathauto is now
  off, so slugs stay stable.
- **Accessibility.** axe finds 0 violations on all wizard steps and in Workbench
  content.
- **Lab 1:**
  - boots;
  - every hint command works (`file`, `xz -dc`, `head`, `wc -l`, `hexdump -C`);
  - AI help through local Ollama answers from the browser.
- **Lab 4 preflight.** On the `openrouter-provider` branch, Ollama mode passes,
  matching the page's expected output.
- **Lab 4 end to end, following the Workbench pages** (clone of `openrouter-provider`):
  - OpenRouter: `make preflight` passed, then `make setup`, `make ingest` and `make status`, and `make smoke` gave 6/6;
  - Ollama (same clone, AI lines switched, `make start`): `make smoke` gave 6/6;
  - fixed along the way: the `.env.example` comments looked like settings; python.org Python has no root certificates (smoke now uses certifi); and repeated smoke runs trip the repeat guard (now documented).

## In-Workbench labs (verified 2 December 2026)

`node scripts/e2e.mjs` drives a throwaway Chrome profile (puppeteer-core):

| Run | Result |
|---|---|
| `KIT=http://127.0.0.1:5173/ HAX=http://127.0.0.1:8080/haxcms-browser/ node scripts/e2e.mjs --hax --ollama` (local Kit, local HAX) | 14/14: each lab directly; the Workbench imported into HAX; the terminal, CyberChef and SOC console running inside it; the SOC analyst answering through local Ollama from inside HAX |
| `KIT=https://cyber-hax-kit.vercel.app/ HAX=https://browser.hax.cloud/ node scripts/e2e.mjs --hax` (live) | 12/12: the same, without Ollama |
| axe-core on the SOC console: 1280px and 360px, light and dark | 0 WCAG 2.0 AA violations; no sideways scroll at 360px |
| CodeQL security-and-quality (Kit code; synced copies excluded) | 0 alerts in 38 files |

**Not run yet (needs you):**

- **Ollama from the live Kit.** The live Kit (https://cyber-hax-kit.vercel.app) asking local Ollama needs `launchctl setenv OLLAMA_ORIGINS "https://cyber-hax-kit.vercel.app"` and an Ollama restart on the Mac. Inside browser.hax.cloud, Chrome may also block it as a local-network request from an embedded page. If it does, the "open in its own tab" link is the way around, and the HAX team has an `iframe-loader` request (`docs/v2-elements.md`).
- **OpenRouter in the SOC console.** That needs your own key, pasted into its AI settings.

## Skills, missions and progress (verified 2 December 2026)

| Run | Result |
|---|---|
| `npm test` | 96/96, including the catalog build (5 labs, 11 fixtures valid) |
| `node scripts/e2e.mjs --ollama` (local Kit) | 24/24. The runner checks a terminal skill from the commands run (4 of 4, no AI), typed answers by hash (wrong 0 of 6, right 6 of 6, kept on reload) and a mission's notes (4 of 6 without AI). Local Ollama meets the two judgement milestones when the notes show them, and doesn't when they don't. My progress lists the labs and downloads with or without notes and answers. |
| `KIT=https://cyber-hax-kit.vercel.app/ node scripts/e2e.mjs --hax` (live) | 30/30. The same without Ollama, plus Check my progress and My progress working inside a Workbench on browser.hax.cloud. |
| CodeQL security-and-quality | 0 alerts |
