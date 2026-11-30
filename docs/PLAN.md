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
   specific rule, so it wins for generated Workbenches. `hax site` was used for the
   reference shape, and every zip goes through HAX's own checker.
2. **`hax skills install --all`** isn't a valid flag. Use `--skill-name all`.
3. **The two Ollama fixes.** `OLLAMA_ORIGINS` and the Chrome local network prompt
   are now real, because lab 1's terminal calls Ollama from the browser. They are
   taught on AI choices, in lab 1's briefing and in Troubleshooting.

## Workbench outline (Everything preset, 37 pages)

1. **Start here.**
2. **Know before you build:** Docker · Splunk · The MCP server · AI choices · Lab
   safety. Each ends with a practice check. The first three appear only with lab 4.
3. **Set up your lab** (lab 4 only): Install the tools · Get the lab and configure
   it · Start and check it.
4. **My lab's controls** (lab 4 only).
5. **Labs:** each lab is a briefing, then Tasks, Hints and Check your understanding.
6. **Troubleshooting.**
7. **Notebook and portfolio:** one notebook per lab, plus My portfolio.
8. **Licences and credits.**
