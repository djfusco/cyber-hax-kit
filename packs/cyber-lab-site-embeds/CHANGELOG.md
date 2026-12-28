# Changelog

## 26.12.2

- Accessibility (from Bryan's review): the Skills and Missions pages put
  each lab's title in an h2, not an h3, so no heading level is skipped.
- Every lab frame has a title ("<lab> lab"; My progress and AI settings use
  their page names), so screen readers can name it.

## 26.12.1

- Every lab page uses the shared lab layout: what you need, the lab,
  briefing and steps, hints, practice questions and a reflection.
- The skeleton carries the layout as a site-scope page template
  (`build.config.templates`, `cyber-lab-page`).
- The lab runner no longer repeats the briefing and hints; they are on the
  page.

## 26.12.0

- First version: the wizard's default site (every lab embedded, cloud AI
  with OpenRouter) as a `kind: pack` file Kit with one skeleton.
