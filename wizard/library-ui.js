// The library's filters as form controls, shared by the instructor's Kit page
// (kit-maker/) and the student's "Add more from the library" (wizard/).
// DOM only; the filtering itself is src/library-filter.js. Every text is set
// with textContent.

import { CONNECTIONS } from '../src/kit.js'
import { KINDS, normalizeFilter } from '../src/library-filter.js'

export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue
    if (k === 'text') n.textContent = v
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v === true ? '' : v)
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c)
  return n
}

/**
 * The filter controls: search, connection, kind and "Nothing to install".
 * @param {string} prefix a unique id prefix
 * @param {string} controls the id of the list the filter controls
 * @param {string} statusId the id of the live region that says what is shown
 * @param {() => void} onChange called on every change
 */
export function filterControls(prefix, controls, statusId, onChange) {
  const id = (s) => `${prefix}-${s}`
  const box = el('div', { class: 'library-filter', role: 'search', 'aria-label': 'Filter the library' },
    el('div', { class: 'field' },
      el('label', { for: id('text'), text: 'Search' }),
      el('input', { id: id('text'), type: 'search', autocomplete: 'off', maxlength: '100', 'aria-controls': controls, 'aria-describedby': statusId })),
    el('div', { class: 'field' },
      el('label', { for: id('connection'), text: 'How it connects' }),
      el('select', { id: id('connection'), 'aria-controls': controls },
        el('option', { value: '', text: 'Any way' }),
        ...Object.entries(CONNECTIONS).map(([v, c]) => el('option', { value: v, text: c.label })))),
    el('div', { class: 'field' },
      el('label', { for: id('kind'), text: 'Kind' }),
      el('select', { id: id('kind'), 'aria-controls': controls },
        el('option', { value: '', text: 'Skills and missions' }),
        ...Object.entries(KINDS).map(([v, t]) => el('option', { value: v, text: t })))),
    el('label', { class: 'opt' }, el('input', { type: 'checkbox', id: id('install'), 'aria-controls': controls }), ' Nothing to install: only labs that run in the browser'))
  let typing = 0
  box.addEventListener('input', (e) => {
    if (e.target.type !== 'search') return
    clearTimeout(typing)
    typing = setTimeout(onChange, 150)
  })
  box.addEventListener('change', (e) => {
    if (e.target.type === 'search') return
    onChange()
  })
  return box
}

/** The filter the controls show now. */
export function readFilter(prefix) {
  const v = (s) => document.getElementById(`${prefix}-${s}`)
  return normalizeFilter({ text: v('text').value, connection: v('connection').value, kind: v('kind').value, nothingToInstall: v('install').checked })
}
