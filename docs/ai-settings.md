# AI settings: one key, a provider per part

Every part of the Kit that uses AI goes either to the student's own Ollama or to
OpenRouter with the student's own key. Each part can use a different one.

| Part | Where it runs | Settings |
|---|---|---|
| The terminal's AI hints and checks (terminal skills) | Embedded in the site | Kit-wide store, part `terminal` |
| The SOC analyst (missions) | Embedded in the site | Kit-wide store, part `soc` |
| `<cyber-lab>`'s Check my progress, for goals the AI judges | On the site's own address | Same store, part `check`, on the site's address (see `elements/cyber-lab/README.md`) |
| The real Splunk lab (Open WebUI) | Docker on the laptop | Its own `.env` (`AI_PROVIDER`, `OPENROUTER_API_KEY`) |

## Choosing them

1. **The wizard.** Step 2 sets one AI for everything. "Use a different AI for
   different parts" gives each part its own choice. Each part's default goes into
   the site: in the address of each embedded lab (`?ai=ollama`), and on the
   **Your AI settings** page.
2. **The site.** The site has an **AI settings** page,
   which embeds `labs/settings/`. On it, the student:
   - chooses each part's provider and model;
   - pastes the OpenRouter key once;
   - checks Ollama and the key (the key check spends nothing: it reads
     `/api/v1/key`);
   - chooses how long the settings are kept.
3. **Each lab's own AI settings panel.** It edits the same store, so a change in
   one place shows everywhere.

## Where they are kept

The store is in `labs/shared/ai-settings.js`, and the terminal reads it through
`labs/linux/patches/0002-share-kit-ai-settings.patch`. It's one record,
`cyberkit.ai.v1`, under the Kit's address:

- **This tab only** (the default): `sessionStorage`, gone when the tab closes.
- **Remember on this computer** (the student ticks it): `localStorage`, until
  **Forget my key**. Leave it off on shared computers.

The key is sent only to openrouter.ai. It is never put in a URL, in the
site, or in anything the Kit generates; the tests check this.

Inside a site, every embedded lab shares the store, because they're the
same address in the same browser. A lab opened "in its own tab" is a different
storage context, so the student enters the settings there too. The settings
page says so.

## Tested

- **`test/ai-settings.test.js`:**
  - the key is shared and each part keeps its own provider;
  - settings are tab-only by default, and "remember" moves them;
  - Forget removes the key;
  - URL defaults never carry a key;
  - untrusted stored data is cleaned.
- **The terminal's own tests**, extended by the patch: the store format, sharing
  the key, and remember.
- **`scripts/e2e.mjs`:**
  - in Chrome: a key entered once reaches the SOC console and the terminal, each
    with its own provider; remember carries it to a new tab; Forget clears it;
  - with `--hax`: the same inside a site in HAX.
