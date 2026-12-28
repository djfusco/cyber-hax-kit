// Small helpers that write HAX page HTML.
//
// Only elements that exist in the HAX registry with haxProperties are written
// here (checked against hax 26.8.1, see docs/hax-elements.md). Every piece of
// text goes through esc(), so nothing a student types can become markup.

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Trusted markup produced by these helpers. Plain strings are escaped. */
class Html {
  constructor(value) {
    this.value = value
  }
  toString() {
    return this.value
  }
}
export const raw = (s) => new Html(String(s))
const out = (v) => (v instanceof Html ? v.value : Array.isArray(v) ? v.map(out).join('') : esc(v))

/** Join parts; strings are escaped, helper output is kept. */
export const h = (...parts) => raw(parts.flat(Infinity).filter((p) => p !== false && p != null).map(out).join('\n'))

// Inline text with `code` and **bold** marks, everything else escaped.
export function inline(text) {
  return raw(
    esc(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>'),
  )
}

export const p = (text) => raw(`<p>${out(typeof text === 'string' ? inline(text) : text)}</p>`)
export const h2 = (text) => raw(`<h2>${esc(text)}</h2>`)
export const h3 = (text) => raw(`<h3>${esc(text)}</h3>`)
export const ul = (items) => raw(`<ul>\n${items.map((i) => `  <li>${out(typeof i === 'string' ? inline(i) : i)}</li>`).join('\n')}\n</ul>`)
export const ol = (items) => raw(`<ol>\n${items.map((i) => `  <li>${out(typeof i === 'string' ? inline(i) : i)}</li>`).join('\n')}\n</ol>`)
export const a = (href, text) => raw(`<a href="${esc(href)}">${esc(text)}</a>`)
/** A link that opens another site in a new tab, and says so. */
export const ext = (href, text) => raw(`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)} (opens in a new tab)</a>`)

export function table(head, rows, caption) {
  const th = head.map((c) => `<th scope="col">${out(c)}</th>`).join('')
  const tr = rows.map((r) => `  <tr>${r.map((c) => `<td>${out(typeof c === 'string' ? inline(c) : c)}</td>`).join('')}</tr>`).join('\n')
  return raw(`<table>${caption ? `\n  <caption>${esc(caption)}</caption>` : ''}\n  <thead><tr>${th}</tr></thead>\n  <tbody>\n${tr}\n  </tbody>\n</table>`)
}

/**
 * Commands or file contents, with a copy button. code-sample defaults to
 * type="html" and has no shell type, so commands and output get an empty type
 * (header label "Code") unless a real one is given.
 */
export function code(text, type = '') {
  const t = ` type="${esc(type)}"`
  return raw(`<code-sample copy-clipboard-button${t}><template preserve-content="preserve-content">${esc(text)}</template></code-sample>`)
}

/** stop-note statuses: info, tip, warning, success, new, stop. */
export function note(status, title, body) {
  return raw(`<stop-note status="${esc(status)}" title="${esc(title)}">\n<div slot="message">${out(typeof body === 'string' ? p(body) : body)}</div>\n</stop-note>`)
}

export function sidenote(label, body) {
  return raw(`<lrndesign-sidenote label="${esc(label)}" icon="icons:bookmark">${out(typeof body === 'string' ? p(body) : body)}</lrndesign-sidenote>`)
}

export function collapse(heading, body) {
  return raw(`<a11y-collapse heading="${esc(heading)}" heading-button>\n${out(body)}\n</a11y-collapse>`)
}

export function steps(items) {
  const li = items
    .map((s, i) => `<ddd-steps-list-item step="${i + 1}" title="${esc(s.title)}">\n${out(s.body)}\n</ddd-steps-list-item>`)
    .join('\n')
  return raw(`<ddd-steps-list>\n${li}\n</ddd-steps-list>`)
}

/**
 * Embed a Kit lab page in the site (HAX iframe-loader), with a new-tab link.
 * `localNetwork` turns on iframe-loader's "Allow apps on this computer"
 * (`local-network`), off by default: only for a lab page whose AI may be the
 * learner's own Ollama. The browser still asks the learner, and Ollama still
 * answers only origins listed in OLLAMA_ORIGINS.
 * `frameTitle` names the frame for screen readers (WCAG 4.1.2, axe
 * frame-title); iframe-loader passes it to its iframe. Every frame needs one.
 */
export function embed(src, title, height = '720px', { localNetwork = false, frameTitle } = {}) {
  if (!frameTitle) throw new Error('embed: a frame needs a title')
  return raw(`<iframe-loader source="${esc(src)}" title="${esc(frameTitle)}" height="${esc(height)}" width="100%"${localNetwork ? ' local-network' : ''}></iframe-loader>\n<p>${out(ext(src, `Open ${title} in its own tab`))}: use this if the frame is too small, or for local Ollama if your browser blocks it inside the page.</p>`)
}

export function cta(link, label) {
  return raw(`<simple-cta link="${esc(link)}" label="${esc(label)}"></simple-cta>`)
}

// Question elements share one base class: feedbackIncorrect / hint (after a
// wrong answer), feedbackCorrect / evidence (after a right answer).
function slots(fb = {}) {
  return [
    fb.incorrect && `<div slot="feedbackIncorrect">${out(p(fb.incorrect))}</div>`,
    fb.hint && `<div slot="hint">${out(p(fb.hint))}</div>`,
    fb.correct && `<div slot="feedbackCorrect">${out(p(fb.correct))}</div>`,
    fb.evidence && `<div slot="evidence">${out(p(fb.evidence))}</div>`,
  ]
    .filter(Boolean)
    .join('\n')
}

const inputs = (answers) =>
  answers.map((x) => `<input type="checkbox" value="${esc(x.text)}"${x.correct ? ' data-correct="true"' : ''}>`).join('\n')

/** One right answer (radio buttons) unless several answers are marked correct. */
export function choice(question, answers, fb) {
  const single = answers.filter((x) => x.correct).length === 1 ? ' single-option' : ''
  return raw(`<multiple-choice question="${esc(question)}"${single} randomize>\n${inputs(answers)}\n${slots(fb)}\n</multiple-choice>`)
}

/** Exact-match answer; accepted spellings are each an input. */
export function shortAnswer(question, accepted, fb) {
  const i = accepted.map((v) => `<input type="checkbox" value="${esc(v)}" data-correct="true">`).join('\n')
  return raw(`<short-answer-question question="${esc(question)}">\n${i}\n${slots(fb)}\n</short-answer-question>`)
}

/** Items in the right order; HAX shuffles them for the learner. */
export function sorting(question, ordered, fb) {
  const i = ordered.map((v) => `<input value="${esc(v)}">`).join('\n')
  return raw(`<sorting-question question="${esc(question)}">\n${i}\n${slots(fb)}\n</sorting-question>`)
}

/** The learner selects the words in a statement that match the question. */
export function markWords(question, statement, correctWords, fb) {
  const i = correctWords.map((v) => `<input data-correct="true" value="${esc(v)}">`).join('\n')
  return raw(`<mark-the-words question="${esc(question)}" statement="${esc(statement)}">\n${i}\n${slots(fb)}\n</mark-the-words>`)
}

/** Prompt, then a revealed model answer: for explanations. */
export function selfCheck(title, question, answer) {
  return raw(`<self-check title="${esc(title)}">\n<p slot="question">${out(inline(question))}</p>\n${out(typeof answer === 'string' ? p(answer) : answer)}\n</self-check>`)
}

/** Says plainly that practice answers are in the page (v1 has no hidden keys). */
export const practiceNote = () =>
  note('info', 'Practice check', 'These questions are for practice. The answers are in this page, so they are not hidden from anyone who looks; nothing here is graded.')
