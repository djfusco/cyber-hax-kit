# Cyber Kit v1: plan as approved (30 November 2026)

## Decisions from the owner

1. **OpenRouter in lab 4.** Approved as a branch in local-ai-cyberlab
   (`openrouter-provider`).
2. **Model.** Students pull `qwen3-coder-next:q4_K_M`, and they also get
   instructions for using other tool-capable models.
3. **Licensing pages.** Use the best wording that works (see `licensing.md`).
4. **Cost.** $1.42 is the estimate for four weeks of the Splunk lab. The
   assumptions that produce it are in `src/data/facts.js` (`COST_MODEL`).
5. **axe-core.** Approved for testing.
6. **AI everywhere.** All AI in every tool goes through local Ollama or the
   student's own OpenRouter key, so lab 1's terminal was changed on an ai-polylab
   branch (`student-ai-provider`).
7. **Node.** Node 24, pinned in `.nvmrc`.

## Where PRAW and the brief differed

1. **"Always scaffold with `hax site` and never hand-write `site.json`"** versus
   the generator contract's pure-function builder. The generator skill is the
   specific rule, so it wins for generated sites. `hax site` was used for the
   reference shape, and every zip goes through HAX's own checker.
2. **`hax skills install --all`** isn't a valid flag. Use `--skill-name all`.
3. **The two Ollama fixes.** `OLLAMA_ORIGINS` and the Chrome local network prompt
   are now real, because lab 1's terminal calls Ollama from the browser. They are
   taught on AI choices, in lab 1's briefing and in Troubleshooting.

## Site outline (Everything preset, 19 pages)

Kept flat and plain, so a person always knows where the lab is:

1. **Start here:** every lab, with an Open button.
2. **Skills** and **Missions:** one page per lab, in the shared lab layout
   (Phase 1, 2026-12-17): what you need, the lab itself (the runner), briefing
   and steps (folded), hints, practice questions, and Look back. See
   adding-a-lab.md, "The lab page". A lab added by pull request (Phase 2,
   add-your-lab.md) brings its own `page.html` in the same layout, and is
   offered unticked, so it is never in this preset.
3. **My progress.**
4. **My notebook:** one page, a section per lab, plus My portfolio.
5. **AI settings** (only when a lab uses AI).
6. **Real Splunk lab (optional),** only when its lab (`real-splunk-lab`, a
   program lab since Phase 1) is chosen: three numbered setup
   steps and Controls.
7. **Help:** Troubleshooting · AI choices · Lab safety · Splunk · The MCP server ·
   Docker · About this site · Licences and credits. You don't need to read
   these to start a lab.
