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

## 3. Lab 1 terminal (with the new AI settings)

The deployed https://ai-polylab.vercel.app/ still runs `main`, whose AI is
OpenAI on a server. The Ollama / OpenRouter version is on the
`student-ai-provider` branch:

```bash
cd ~/ai-polylab && git switch student-ai-provider
cd browser-linux-ai-lab && npm run dev -- -p 3100   # http://localhost:3100/
```

Once that branch is deployed, `TERMINAL.url` in `src/data/facts.js` stays as it
is. If you use a different host, change it there.

## 4. Lab 4, word for word (needs you: two steps can't be automated)

Run it twice: once with local Ollama, once with OpenRouter. Each run follows a
generated Workbench's **Set up your lab** pages exactly. Two steps are yours
alone:

- **The Splunk terms.** `make env` asks you to accept the Splunk General Terms.
  Only you can accept them.
- **The OpenRouter key.** You paste your own key into `.env`.

Until `openrouter-provider` is merged and pushed (the repo is private), clone
from your local checkout instead of GitHub. That clone line is the only change
from the page:

```bash
cd ~
git clone --branch openrouter-provider ~/code/local-ai-cyberlab local-ai-cyberlab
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
