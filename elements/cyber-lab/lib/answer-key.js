// The write-only "Add an accepted answer" setting of <cyber-lab-goal>.
//
// An author types the expected answer once, in HAX's settings. HAX writes it
// to the element as an `answer` attribute. The writer takes it at once,
// removes the attribute and keeps the text in memory only. At the next
// commit point (HAX saving the page, the author leaving the block, edit mode
// ending) it is normalized and hashed with the lab id, and only the hash is
// added to `match`. The answer itself is never stored in the page.
// `match-lab` records the lab id the hashes were made with. If it is not the
// current lab id, the old hashes can never match, so they are replaced.
//
// Hashing waits for a commit point because HAX's settings form writes the
// field on every pause in typing: hashing then would accept half an answer.
// Works on anything with getAttribute / setAttribute / removeAttribute, so
// the tests can check it without a browser.

import { addAcceptedAnswer, LIMITS } from './model.js'

export class AnswerKeyWriter {
  #pending = ''
  #host
  #labId
  constructor(host, labId) {
    this.#host = host
    this.#labId = labId
  }

  /** Take a value HAX wrote. The attribute is removed straight away. */
  take(value) {
    if (this.#host.getAttribute('answer') !== null) this.#host.removeAttribute('answer')
    if (typeof value === 'string' && value.trim()) this.#pending = value.slice(0, LIMITS.answer)
  }

  get pending() {
    return this.#pending !== ''
  }

  discard() {
    this.#pending = ''
  }

  /**
   * Hash the pending answer into `match`. Returns { added, error }:
   * error 'lab-id' when the exercise has no valid lab id yet, 'empty' when
   * the answer is only spaces and quotes. The pending text is forgotten
   * either way.
   */
  async commit() {
    if (this.#host.getAttribute('answer') !== null) this.#host.removeAttribute('answer')
    const answer = this.#pending
    this.#pending = ''
    if (!answer) return { added: false, error: '' }
    try {
      const labId = this.#labId()
      const was = this.#host.getAttribute('match-lab')
      const keep = was && was !== labId ? '' : this.#host.getAttribute('match') || ''
      const match = await addAcceptedAnswer(labId, answer, keep)
      this.#host.setAttribute('match', match)
      this.#host.setAttribute('match-lab', labId)
      return { added: true, error: '' }
    } catch (e) {
      return { added: false, error: e && e.message === 'lab-id' ? 'lab-id' : 'empty' }
    }
  }
}
