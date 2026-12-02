# Keeping the labs in sync

The Kit holds copies of its labs, so it's self-contained. The originals are still
developed in their own repositories:

| Copy in the Kit | Comes from | What uses it |
|---|---|---|
| `labs/linux/app/` | [ai-polylab](https://github.com/djfusco/ai-polylab) `browser-linux-ai-lab/` | Lab 1's terminal (built to static files) |
| `labs/soc-docker/lab/` | [local-ai-cyberlab](https://github.com/djfusco/local-ai-cyberlab) | The real Splunk lab download, and the SOC console's prompt and data |
| `labs/soc/data/*.jsonl.gz` | local-ai-cyberlab's own `datasets/generate.py` | The SOC console's practice logs |
| CyberChef | the pinned GCHQ release | Lab 3, fetched at build time and checked against a sha256 |

The pins are in `labs/labs.lock.json`: an exact commit for each repository, and a
URL plus checksum for CyberChef.

## Updating a lab

1. **Change it upstream.** Work in ai-polylab or local-ai-cyberlab as usual, and
   merge to `main`.
2. **Pin the new commit.** Copy the full 40-character sha into
   `labs/labs.lock.json`.
3. **Sync:**
   ```bash
   npm run sync:labs                # both, or: npm run sync:labs -- linux
   ```
   The script:
   - clones each repo at exactly that commit;
   - replaces the copy;
   - applies the Kit's patches;
   - regenerates the SOC data (the answer keys are discarded);
   - writes `SYNCED.json`.
4. **Review** with `git diff`. It shows exactly what came in.
5. **Check:**
   - `npm test`;
   - `npm run build:pages`;
   - `npm start`, then `node scripts/e2e.mjs`.
6. **Commit and push.** Vercel redeploys.

## Rules

- **Never edit the copied folders by hand.** The next sync replaces them.
- **Changes the Kit needs but upstream doesn't** go in a patch under
  `labs/<lab>/patches/`, applied in name order. Today there's one:
  `labs/linux/patches/0001-static-export-under-kit-base-path.patch` makes the
  terminal export as static files under the Kit's address. If a patch stops
  applying, the sync fails loudly.
- **Two parts of the SOC console are hand-written ports** of the real lab, kept in
  step by tests:
  - `labs/soc/guardrails.js` is a rule-for-rule port of
    `mcp-server/security.py`, and `test/soc-guardrails.test.js` ports
    `tests/test_security.py`;
  - `labs/soc/tools.js` mirrors the five tools in `mcp-server/server.py`: names,
    limits, budget, repeat guard and error codes.

  If either Python file changes in a sync, update the port and its tests in the
  same commit.
- **Answer keys stay out.** The ground truth from `datasets/ground-truth/` is never
  copied, and the generated keys are deleted.
