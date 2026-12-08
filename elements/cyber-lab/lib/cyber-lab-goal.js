/**
 * Copyright 2026 djfusco
 * @license Apache-2.0, see LICENSE for full text.
 */
import { LitElement, html, css, nothing } from "lit";
import { DDDSuper } from "@haxtheweb/d-d-d/d-d-d.js";
import { DDDStatusTokens } from "@haxtheweb/d-d-d/lib/DDDStatusTokens.js";
import { I18NMixin } from "@haxtheweb/i18n-manager/lib/I18NMixin.js";
import "@haxtheweb/simple-icon/lib/simple-icon-lite.js";
import "@haxtheweb/simple-icon/lib/simple-icons.js";
import { AnswerKeyWriter } from "./answer-key.js";
import { parseMatch, parseNeed, LIMITS } from "./model.js";
import { compilePattern } from "./pattern.js";
import { GOAL_STRINGS, fill } from "./strings.js";
import { LOCALES } from "./build-flags.js";

const STATUS = {
  met: { icon: "icons:check-circle", key: "statusMet", tone: "correct" },
  partly: { icon: "icons:timelapse", key: "statusPartly", tone: "answered" },
  not_yet: {
    icon: "icons:radio-button-unchecked",
    key: "statusNotYet",
    tone: "incorrect",
  },
};

/**
 * `cyber-lab-goal`: one goal of a `<cyber-lab>` exercise.
 *
 * The goal text is light DOM, edited in place in HAX. A goal is checked one
 * of two ways:
 * - `match="sha256:…"`: the learner types an answer, and its hash is compared.
 *   Authors add accepted answers through the write-only "Add an accepted
 *   answer" setting; only the hash is stored.
 * - `kind="judgement"`: the learner's own AI judges it from what they did.
 *
 * The parent `<cyber-lab>` runs the check and hands each goal its result.
 * Nothing here records anything.
 *
 * @element cyber-lab-goal
 * @fires cyber-lab-goal-input - the learner typed in the answer box
 * @fires cyber-lab-goal-submit - the learner pressed Enter in the answer box
 * @fires cyber-lab-goal-ready - first render, so the parent hands over its state
 */
export class CyberLabGoal extends DDDSuper(I18NMixin(LitElement)) {
  static get tag() {
    return "cyber-lab-goal";
  }

  constructor() {
    super();
    this.goalId = "";
    this.match = "";
    this.kind = "";
    this.prompt = "";
    this.need = "";
    this.pattern = "";
    this.rubric = "";
    this.result = null;
    this.draft = "";
    this.editing = false;
    this.dropped = false;
    this.stale = false;
    this._authorNote = "";
    this.t = { ...(this.t || {}), ...GOAL_STRINGS };
    // the site build has no locales/ folder (build-flags.js): English, no fetch
    if (LOCALES) {
      this.registerLocalization({
        context: this,
        namespace: "cyber-lab-goal",
        localesPath: new URL("../locales/", import.meta.url).href,
        locales: [],
      });
    }
    this._key = new AnswerKeyWriter(this, () => {
      const lab = this.closest("cyber-lab");
      return lab ? lab.getAttribute("lab-id") || "" : "";
    });
  }

  static get properties() {
    return {
      ...super.properties,
      goalId: { type: String, attribute: "goal-id" },
      match: { type: String },
      kind: { type: String },
      prompt: { type: String },
      // "any N of these": how many different accepted answers are needed
      need: { type: String },
      // kind="command": a pattern for the tool's commands (lib/pattern.js)
      pattern: { type: String },
      // kind="judgement": sent to the AI, never shown (but in page source)
      rubric: { type: String },
      // write-only: see answer-key.js. Never reflected, never saved.
      answer: { type: String, noAccessor: true },
      result: { type: Object, state: true },
      draft: { type: String, state: true },
      editing: { type: Boolean, state: true },
      // set by the parent: left out of the lab (bad or repeated goal id)
      dropped: { type: Boolean, state: true },
      // set by the parent: its hashes were made with another lab id
      stale: { type: Boolean, state: true },
      _authorNote: { type: String, state: true },
    };
  }

  /** Always empty: the accepted answer is never kept on the element. */
  get answer() {
    return "";
  }
  set answer(value) {
    this._key.take(value);
    this._authorNote = this._key.pending ? "editPending" : this._authorNote;
  }

  static get styles() {
    return [
      super.styles,
      DDDStatusTokens,
      css`
        :host {
          display: block;
          margin-block: var(--ddd-spacing-3);
        }
        .goal {
          --_signal: var(--ddd-status-default-signal);
          --_ink: var(--ddd-status-default-ink);
          --_line: var(--ddd-status-default-line);
          border: var(--ddd-border-size-sm) var(--_line) var(--_signal);
          border-inline-start-width: var(--ddd-spacing-2);
          border-radius: var(--ddd-radius-sm);
          padding: var(--ddd-spacing-3);
          background-color: var(--ddd-status-default-bg);
          color: light-dark(
            var(--ddd-theme-default-coalyGray),
            var(--ddd-theme-default-white)
          );
        }
        .goal[data-status="met"] {
          --_signal: var(--ddd-status-correct-signal);
          --_ink: var(--ddd-status-correct-ink);
          --_line: var(--ddd-status-correct-line);
        }
        .goal[data-status="partly"] {
          --_signal: var(--ddd-status-answered-signal);
          --_ink: var(--ddd-status-answered-ink);
          --_line: dashed;
        }
        .goal[data-status="not_yet"] {
          --_signal: var(--ddd-status-incorrect-signal);
          --_ink: var(--ddd-status-incorrect-ink);
          --_line: var(--ddd-status-incorrect-line);
        }
        .status {
          display: inline-flex;
          align-items: center;
          gap: var(--ddd-spacing-1);
          font-weight: var(--ddd-font-weight-bold);
          font-size: var(--ddd-font-size-4xs);
          color: var(--_ink);
          margin: 0 0 var(--ddd-spacing-1);
        }
        .status[hidden] {
          display: none;
        }
        .status simple-icon-lite {
          --simple-icon-height: var(--ddd-icon-4xs);
          --simple-icon-width: var(--ddd-icon-4xs);
          color: var(--_signal);
        }
        .text {
          font-size: var(--ddd-font-size-xs);
          line-height: var(--ddd-lh-140);
        }
        .text ::slotted(*) {
          margin-block: var(--ddd-spacing-0);
        }
        label {
          display: block;
          margin-block: var(--ddd-spacing-2) var(--ddd-spacing-1);
          font-size: var(--ddd-font-size-4xs);
          font-weight: var(--ddd-font-weight-medium);
        }
        input {
          box-sizing: border-box;
          width: 100%;
          max-width: 100%;
          min-height: var(--ddd-spacing-11);
          padding: var(--ddd-spacing-2);
          font: inherit;
          font-size: var(--ddd-font-size-4xs);
          color: inherit;
          background-color: light-dark(
            var(--ddd-theme-default-white),
            var(--ddd-theme-default-coalyGray)
          );
          border: var(--ddd-border-sm);
          border-color: light-dark(
            var(--ddd-theme-default-slateGray),
            var(--ddd-theme-default-limestoneGray)
          );
          border-radius: var(--ddd-radius-xs);
        }
        input:focus-visible {
          outline: var(--ddd-border-size-md) solid
            var(--ddd-theme-default-keystoneYellow);
          outline-offset: var(--ddd-spacing-1);
        }
        .note,
        .help,
        .author {
          margin: var(--ddd-spacing-2) 0 0;
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        .author {
          font-style: italic;
        }
        button.discard {
          margin-block-start: var(--ddd-spacing-2);
          min-height: var(--ddd-spacing-11);
          padding: var(--ddd-spacing-2) var(--ddd-spacing-4);
          font: inherit;
          font-size: var(--ddd-font-size-4xs);
          font-weight: var(--ddd-font-weight-bold);
          border-radius: var(--ddd-radius-sm);
          cursor: pointer;
          border: var(--ddd-border-size-sm) solid
            light-dark(
              var(--ddd-theme-default-nittanyNavy),
              var(--ddd-theme-default-linkLight)
            );
          color: light-dark(
            var(--ddd-theme-default-nittanyNavy),
            var(--ddd-theme-default-linkLight)
          );
          background-color: var(--ddd-theme-default-potential0, transparent);
        }
        button.discard:focus-visible {
          outline: var(--ddd-border-size-md) solid
            var(--ddd-theme-default-keystoneYellow);
          outline-offset: var(--ddd-spacing-1);
        }
        @media (forced-colors: active) {
          .goal {
            border-color: CanvasText;
          }
          .status simple-icon-lite {
            color: CanvasText;
          }
        }
      `,
    ];
  }

  get hashes() {
    return parseMatch(this.match);
  }

  get goalKind() {
    if (this.hashes.length) return "answer";
    const kind = String(this.kind || "").toLowerCase();
    if (kind === "command") return compilePattern(this.pattern).ok ? "command" : "none";
    return kind === "judgement" ? "judgement" : "none";
  }

  get needCount() {
    return parseNeed(this.need);
  }

  // "any N of these": the learner types a list
  get named() {
    return String(this.need == null ? "" : this.need).trim() !== "";
  }

  render() {
    // a goal the lab left out is not shown to learners at all
    if (this.dropped && !this.editing) return nothing;
    const kind = this.stale ? "stale" : this.goalKind;
    const r = this.editing ? null : this.result;
    const st = r ? STATUS[r.status] : null;
    const note = r
      ? r.noteKey
        ? fill(this.t[r.noteKey] || "", r.noteValues || {})
        : r.note
      : kind === "stale" && !this.editing
        ? this.t.goalStale
        : "";
    return html`<div
      class="goal"
      data-status="${st ? r.status : "none"}"
      role="group"
      aria-labelledby="status text"
    >
      <p class="status" id="status" ?hidden="${this.editing}">
        <simple-icon-lite
          aria-hidden="true"
          icon="${st ? st.icon : "icons:flag"}"
        ></simple-icon-lite
        ><span>${st ? this.t[st.key] : this.t.statusNone}</span>
      </p>
      <div class="text" id="text"><slot></slot></div>
      ${kind === "answer" && !this.editing
        ? html`<label for="answer"
              >${this.prompt || this.t.yourAnswer}</label
            >${this.named
              ? html`<p class="help" id="answer-help">
                  ${fill(this.t.namedHelp, { need: this.needCount })}
                </p>`
              : nothing}<input
              id="answer"
              type="text"
              autocomplete="off"
              spellcheck="false"
              maxlength="${LIMITS.answer}"
              aria-describedby="${this.named ? "answer-help" : nothing}"
              .value="${this.draft || ""}"
              @input="${this._input}"
              @keydown="${this._keydown}"
            />`
        : nothing}
      ${note ? html`<p class="note">${note}</p>` : nothing}
      ${this.editing ? this.renderAuthorNotes(kind) : nothing}
    </div>`;
  }

  renderAuthorNotes(kind) {
    const what = this.dropped
      ? this.t.editDropped
      : kind === "stale"
        ? this.t.editStale
        : kind === "answer"
          ? this.named
            ? fill(this.t.editNamed, {
                need: this.needCount,
                count: this.hashes.length,
              })
            : fill(this.t.editAnswer, { count: this.hashes.length })
          : kind === "command"
            ? fill(this.t.editCommand, { pattern: this.pattern })
            : kind === "judgement"
              ? this.t.editJudgement
              : this.t.editNone;
    return html`<p class="author">${what}</p>
      ${kind === "judgement" && String(this.rubric || "").trim()
        ? html`<p class="author">${this.t.editRubric}</p>`
        : nothing}
      ${this._authorNote
        ? html`<p class="author" role="status">
            ${this.t[this._authorNote]}
          </p>`
        : nothing}
      ${this._key.pending
        ? html`<button
            class="discard"
            type="button"
            @click="${this.discardAnswer}"
          >
            ${this.t.editDiscard}
          </button>`
        : nothing}`;
  }

  /** Drop a typed accepted answer that has not been hashed yet. */
  discardAnswer() {
    this._key.discard();
    this._authorNote = "editDiscarded";
  }

  // the parent hands each goal its state; a goal that upgrades after the
  // parent restored results asks for it again
  firstUpdated(changed) {
    if (super.firstUpdated) super.firstUpdated(changed);
    this.dispatchEvent(
      new CustomEvent("cyber-lab-goal-ready", { bubbles: true, composed: false }),
    );
  }

  _input(e) {
    this.draft = e.target.value;
    this.dispatchEvent(
      new CustomEvent("cyber-lab-goal-input", {
        bubbles: true,
        composed: false,
        detail: { goalId: this.goalId, value: this.draft },
      }),
    );
  }

  _keydown(e) {
    if (e.key === "Enter") {
      this.dispatchEvent(
        new CustomEvent("cyber-lab-goal-submit", {
          bubbles: true,
          composed: false,
        }),
      );
    }
  }

  /** Hash a pending accepted answer into match (a commit point). */
  async commitAnswer() {
    if (!this._key.pending) return;
    const { added, error } = await this._key.commit();
    this.match = this.getAttribute("match") || "";
    this._authorNote = added ? "editAdded" : error ? `edit-error-${error}` : "";
  }

  // HAX: commit points for the write-only answer, and no learner state while editing
  haxHooks() {
    return {
      editModeChanged: "haxeditModeChanged",
      activeElementChanged: "haxactiveElementChanged",
      preProcessNodeToContent: "haxpreProcessNodeToContent",
    };
  }
  async haxeditModeChanged(value) {
    this.editing = !!value;
    if (!value) await this.commitAnswer();
  }
  async haxactiveElementChanged(element, value) {
    if (!value) await this.commitAnswer();
    return element;
  }
  async haxpreProcessNodeToContent(node) {
    await this.commitAnswer();
    node.removeAttribute("answer");
    return node;
  }

  static get haxProperties() {
    return new URL(`./${this.tag}.haxProperties.json`, import.meta.url).href;
  }
}

if (!globalThis.customElements.get(CyberLabGoal.tag)) {
  globalThis.customElements.define(CyberLabGoal.tag, CyberLabGoal);
}
