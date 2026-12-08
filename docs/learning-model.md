# The learning model: skills, missions, progress

The Cyber Kit is for **anyone** who wants to learn cybersecurity by doing. A person
picks **skills** (guided labs that teach a tool or technique) and **missions**
(real problems to solve as an analyst). The Kit builds a **lab site**, a HAX
site that is theirs, with those labs inside it. They can make as many sites
as they like. Everything is learner-focused: no instructor accounts, no tracking
anyone else can see.

The lab formats come from cyberAlfred (its *Exercise* and *Scenario*), with
three additions for the Kit: `tool`, the evidence each tool reports, and
`builds_on`.

## 1. Two kinds of lab

| | Skill | Mission |
|---|---|---|
| Purpose | Learn to use something (Linux, logs, encodings) | Solve a problem with what you learned |
| Shape | Steps, each with goals | Briefing, evidence, milestones, final questions |
| Done when | Every goal is met (or the weighted score reaches `pass_score`) | Every milestone is met and the final questions are answered |
| cyberAlfred equivalent | Exercise (`expected_outcomes`) | Scenario (`milestones`, `final_questions`, `truth.yaml`) |

A mission lists the skills it `builds_on`, so the Kit can suggest them first.

## 2. Where labs live: the catalog

Each lab is one folder under `catalog/skills/` or `catalog/missions/`, holding:
- **`lab.yaml`:** the lab definition;
- **`fixtures/`:** sample evidence that should pass and should fail.

`npm run build:catalog` validates every lab and compiles the catalog to
`src/data/catalog.js`, which the wizard and builder read. A lab that fails
validation stops the build.

```yaml
id: linux-file-permissions          # letters, digits, dashes
kind: skill                         # skill | mission
order: 20                           # where it sits in its list (lower first)
title: Secure a file with Linux permissions
summary: Create a folder and a file, and make the file private.
level: beginner                     # beginner | intermediate | advanced
minutes: 15
tool: terminal                      # terminal | soc | cyberchef | none
ai_part: terminal                   # which AI setting assesses it (terminal | soc)
pass_score: 100                     # weighted percent needed (skills)
builds_on: []                       # skill ids (missions)
pages: generated                    # generated, or builtin:<id> to use Kit-written pages
instructions: |                     # Markdown-light: paragraphs, 1. lists, `code`
  ...
goals:                              # cyberAlfred expected_outcomes
  - id: directory_created
    title: Create ~/secure-data
    demonstration: >                # what counts as evidence, written for the assessor
      The learner ran a command that creates the directory during this session.
    weight: 20
    evidence: terminal              # terminal | soc | answer
    match: '\bmkdir\b.*secure-data'  # optional: a regex over commands; met without AI
  - id: decoded
    title: Decode the Base64
    evidence: answer                # the learner types it
    answer_sha256: ['…']            # sha256 of "<lab id>:<normalized answer>"; any listed one is right
acceptable_methods: [...]
prohibited_behaviors: [...]
hints: [ { goal: directory_created, text: ... } ]
mentor: { help_level: 2, reveal_answer: false }
```

Missions add:

```yaml
briefing: |
dataset: suspicious-account          # the SOC console scenario the mission loads
milestones:                          # cyberAlfred milestones, judged like goals
  - id: identify_infrastructure
    title: ...
    demonstration: ...
    indicators: { min: 1, sha256: ['…', '…'] }   # hashed truth; see 4
final_questions: [ { id, prompt } ]
```

## 3. Evidence: the tools report what the learner did

In v1 every lab runs in the browser, and the tool itself is the evidence. There's
no screen capture and no OCR. (Screen capture, which cyberAlfred has working, can
be added later for work outside the browser.)

| Tool | Evidence it reports (`window.cyberKitEvidence()`) |
|---|---|
| `terminal` | The recent output transcript. The commands are read from it, from the text after each shell prompt as the shell echoed it, so history, tab completion and backspaces are already applied. Text a program prints is never counted as a command. |
| `soc` | The audit log of every search (as the MCP server records it), the learner's own searches, and the AI-analyst chat |
| `answer` | What the learner typed into the goal's answer box |

The lab runner page (`labs/runner/?lab=<id>`) holds a lab's goals and the tool in
one frame, and reads the evidence from the tool. They share one address.

## 4. Completion: deterministic first, AI for the rest

**Check my progress** decides each goal in this order:

1. **`answer` goals:** the typed answer is normalized (lower case, trimmed,
   spaces collapsed), hashed as `sha256("<lab id>:<answer>")`, and compared. No AI.
2. **`match` goals:** the regex is run over the commands. If it matches, the goal
   is met. No AI.
3. **Mission indicators:** every token in the learner's answers and notes (IPs,
   domains, file names, accounts) is hashed and compared with `indicators.sha256`.
   The milestone's indicators are found when at least `min` match. No AI, and the
   true answers are never shipped in plain text. (That is the old runner.
   In `<cyber-lab>`, an indicator milestone is a `need="N"` goal, and each
   comma-separated item is matched only as a whole: see its README.)
4. **Everything else goes to the learner's own AI** (Ollama or OpenRouter, from
   Your AI settings). It gets:
   - the goal's `demonstration`, the acceptable methods and the prohibited
     behaviours;
   - the evidence;
   - never any hashes or answers.

   It returns, for each goal, `met`, `partly` or `not_yet`, a short quote of the
   evidence it relied on, and one line of feedback.
5. **Grounding check.** A `met` result whose quoted evidence doesn't appear in the
   evidence is downgraded to `partly`, so the model can't invent proof.

The deterministic checks also work with AI turned off. A lab is **complete** when:
- **for a skill:** the weighted score of met goals reaches `pass_score`;
- **for a mission:** every milestone is met.

## 5. Progress: one record per person, kept where they choose

- **The record.** There's one progress record for the person, across all their
  sites (`cyberkit.progress.v1`). It's outcomes only:

  ```json
  { "version": 1, "labs": { "linux-file-permissions": { "kind": "skill", "title": "…",
      "started": "…", "updated": "…", "complete": true, "completedAt": "…", "checks": 3,
      "goals": { "directory_created": { "status": "met", "at": "…", "how": "match", "note": "…" } } } } }
  ```

- **Where it's kept:** in this browser (localStorage) by default. The person can
  **Download my progress** to a file and keep it anywhere (a cloud drive, a USB
  stick), and **Load my progress** from that file on another computer or in a
  new browser. Loading merges, and the newer result for each goal wins.
- **Seeing it.** The **My progress** page in every site shows everything
  recorded, what counts toward completion, and offers download, load and clear.
  Nothing is recorded that the page can't show.
- **What's never kept:** keystrokes, the transcript itself, or the AI's raw text.
  Only each goal's status, its time, how it was decided, and a short note.

## 6. Publishing a lab

1. **Write `lab.yaml`.** Start from a catalog lab, or have AI draft it from a
   description (the authoring page is planned). Review it yourself: AI-drafted
   content is a draft.
2. **Hash the answers:** `node scripts/hash-answer.mjs <lab-id> "<answer>"…`,
   and paste the hashes into `answer_sha256` (or a milestone's
   `indicators.sha256`). Keep the real answers in `fixtures/pass.private.json`:
   that file is git-ignored, and when it's present the build proves the hashes
   against it.
3. **Add fixtures:** `fixtures/pass.json` and `fixtures/fail.json`, sample
   evidence the deterministic checks must accept or reject.
4. **`npm run build:catalog`** validates the lab:
   - its fields, and that every goal has demonstration text or a deterministic
     check;
   - that no plain answers are present;
   - that the tool and dataset exist;
   - that the fixtures behave.
5. **Commit.** The wizard lists every lab in the catalog.

## 7. What the person sees

1. **The Kit:** pick skills and missions (grouped, with level and time), choose
   the AI for each part, and open the site in HAX. Machine questions appear
   only for the optional Docker lab.
2. **The site:**
   - **Start here:** your path, and how to come back.
   - **Your AI settings.**
   - **My progress.**
   - One page per lab, containing:
     - the briefing;
     - the lab runner (goals, the tool, and Check my progress);
     - hints;
     - practice checks;
     - a notebook.
3. **Coming back:** open browser.hax.cloud and pick your site (it's saved in
   this browser), or load the downloaded copy. Progress is already there, or can be
   loaded from the progress file.
