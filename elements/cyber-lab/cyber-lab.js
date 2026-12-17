/**
 * Copyright 2026 djfusco
 * @license Apache-2.0, see LICENSE for full text.
 */
import { LitElement, html, css, nothing } from "lit";
import { DDDSuper } from "@haxtheweb/d-d-d/d-d-d.js";
import {
  DDDBlockStyles,
  renderDDDBlockHeader,
} from "@haxtheweb/d-d-d/lib/DDDBlock.js";
import { DDDStatusTokens } from "@haxtheweb/d-d-d/lib/DDDStatusTokens.js";
import { I18NMixin } from "@haxtheweb/i18n-manager/lib/I18NMixin.js";
import { activityId } from "@haxtheweb/user-action/lib/xapi.js";
import * as aiSettings from "../../labs/shared/ai-settings.js";
import * as aiStore from "./lib/ai-store.js";
import * as local from "./lib/local.js";
import "./lib/cyber-lab-goal.js";
import { CHANGED as AI_CHANGED, openAiSettings } from "./lib/cyber-lab-settings.js";
import { AiError, PART, aiReady, complete } from "./lib/ai-complete.js";
import { checkLab, needsAi } from "./lib/check.js";
import "../lab-embed/lab-embed.js";
import { isSupplierUrl } from "../lab-embed/lib/resolve.js";
import { readLab } from "./lib/model.js";
import {
  XAPI_VOCABULARY,
  engagementDetail,
  outcomeStatement,
  restoreResults,
} from "./lib/outcome.js";
import { LAB_STRINGS, fill } from "./lib/strings.js";
import { LOCALES } from "./lib/build-flags.js";

function haxEditing() {
  try {
    const store =
      globalThis.HaxStore &&
      typeof globalThis.HaxStore.requestAvailability === "function"
        ? globalThis.HaxStore.requestAvailability()
        : null;
    return !!(store && store.editMode);
  } catch {
    return false;
  }
}

/**
 * `cyber-lab`: a cyber lab exercise. Goals and hints are light-DOM HTML,
 * edited in HAX; the tool (a terminal, a log console) runs in a sandboxed
 * iframe on its own origin and talks to this element over the hax-lab
 * protocol. "Check my progress" asks the tool for what the learner did,
 * checks answer goals by hash and judgement goals with the learner's own AI,
 * shows each goal's result and records one outcome.
 *
 * Security rules (tested in test/cyber-lab*.test.js):
 * - No answer is in the page: answer goals hold sha256("<lab id>:<answer>").
 * - AI settings and keys stay on this site's origin. The tool gets only
 *   theme and locale. The key is kept in memory unless the learner
 *   chooses Remember (lib/ai-store.js).
 * - What the tool sends is untrusted and only ever shown as text.
 * - Outcomes are claims made in the learner's browser: practice, not grades.
 *
 * @element cyber-lab
 * @fires user-engagement - once per check: one xAPI statement (answered)
 * @fires learner-progress-request - on window, when the learner view loads
 */
export class CyberLab extends DDDSuper(I18NMixin(LitElement)) {
  static get tag() {
    return "cyber-lab";
  }

  static get xapiVocabulary() {
    return XAPI_VOCABULARY;
  }

  constructor() {
    super();
    this.labId = "";
    this.tool = "";
    this.toolLab = "";
    this.toolVersion = "";
    this.toolApproved = "";
    this._lab = readLab(null);
    this._results = {};
    this._answers = {};
    this._status = "";
    this._checking = false;
    this._editing = false;
    this._directions = false;
    this._toolState = { phase: "none" };
    this._ai = aiStore.load(globalThis);
    this._record = null;
    this._recordMessage = "";
    this._done = false;
    this._doneSent = false;
    this.t = { ...(this.t || {}), ...LAB_STRINGS };
    // the site build has no locales/ folder (build-flags.js): English, no fetch
    if (LOCALES) {
      this.registerLocalization({
        context: this,
        localesPath: new URL("./locales/", import.meta.url).href,
        locales: [],
      });
    }
    this._onGoalInput = this._onGoalInput.bind(this);
    this._onGoalSubmit = this._onGoalSubmit.bind(this);
    this._onStorage = this._onStorage.bind(this);
    this._onGoalReady = () => this._readLab();
  }

  static get properties() {
    return {
      ...super.properties,
      labId: { type: String, attribute: "lab-id" },
      tool: { type: String },
      toolLab: { type: String, attribute: "tool-lab" },
      toolVersion: { type: String, attribute: "tool-version" },
      toolApproved: { type: String, attribute: "tool-approved" },
      _lab: { type: Object, state: true },
      _results: { type: Object, state: true },
      _status: { type: String, state: true },
      _checking: { type: Boolean, state: true },
      _editing: { type: Boolean, state: true },
      _directions: { type: Boolean, state: true },
      _toolState: { type: Object, state: true },
      _ai: { type: Object, state: true },
      _record: { type: Object, state: true },
      _recordMessage: { type: String, state: true },
    };
  }

  connectedCallback() {
    super.connectedCallback();
    this._editing = haxEditing();
    this.addEventListener("cyber-lab-goal-input", this._onGoalInput);
    this.addEventListener("cyber-lab-goal-submit", this._onGoalSubmit);
    this.addEventListener("cyber-lab-goal-ready", this._onGoalReady);
    globalThis.addEventListener("storage", this._onStorage);
    globalThis.addEventListener(AI_CHANGED, this._onStorage);
    this._observer = new MutationObserver(() => this._readLab());
    this._observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    this._readLab();
  }

  disconnectedCallback() {
    this.removeEventListener("cyber-lab-goal-input", this._onGoalInput);
    this.removeEventListener("cyber-lab-goal-submit", this._onGoalSubmit);
    this.removeEventListener("cyber-lab-goal-ready", this._onGoalReady);
    globalThis.removeEventListener("storage", this._onStorage);
    globalThis.removeEventListener(AI_CHANGED, this._onStorage);
    if (this._observer) this._observer.disconnect();
    super.disconnectedCallback();
  }

  firstUpdated(changed) {
    if (super.firstUpdated) super.firstUpdated(changed);
    this._enterLearnerView();
  }

  willUpdate(changed) {
    if (super.willUpdate) super.willUpdate(changed);
    if (["tool", "toolLab", "toolVersion", "toolApproved"].some((k) => changed.has(k))) {
      this._toolState = { phase: this.tool ? "waiting" : "none" };
    }
  }

  // ------------------------------------------------------------ light DOM

  _goalEls() {
    return Array.from(this.children).filter(
      (c) => c.localName === "cyber-lab-goal",
    );
  }

  _readLab() {
    this._lab = readLab(this);
    this._syncGoals();
  }

  /**
   * Hand each goal its state. Only goals readLab kept get any: a goal with a
   * bad or repeated id is hidden from learners (and listed for authors).
   */
  _syncGoals() {
    const kept = new Map(this._lab.goals.map((g) => [g.id, g]));
    const used = new Set();
    for (const el of this._goalEls()) {
      const id = el.getAttribute("goal-id") || "";
      const goal = kept.has(id) && !used.has(id) ? kept.get(id) : null;
      if (goal) used.add(id);
      el.editing = this._editing;
      el.dropped = !goal;
      el.stale = !!goal && goal.kind === "stale";
      el.result =
        goal && !this._editing && Object.hasOwn(this._results, id)
          ? this._results[id]
          : null;
      el.draft =
        goal && Object.hasOwn(this._answers, id) ? this._answers[id] : "";
    }
  }

  // --------------------------------------------------------- learner view

  _enterLearnerView() {
    if (this._editing) return;
    this._readLab();
    this._restore();
    this._toolState = { phase: this.tool ? "waiting" : "none" };
  }

  _leaveLearnerView() {
    this._toolState = { phase: this.tool ? "waiting" : "none" };
    this._results = {};
    this._answers = {};
    this._status = "";
    this._record = null;
    this._syncGoals();
  }

  /** Put back saved results: the learner record first, then this browser. */
  _restore() {
    const lab = this._lab;
    if (!lab.id) return;
    const detail = {
      activityId: activityId(this, lab.id),
      tag: CyberLab.tag,
      record: null,
    };
    globalThis.dispatchEvent(
      new CustomEvent("learner-progress-request", { detail }),
    );
    const restored = restoreResults(lab, {
      record: detail.record,
      local: local.loadProgress(lab.id, globalThis),
    });
    this._results = restored.results;
    this._done = restored.done;
    this._answers = local.loadAnswers(lab.id, globalThis);
    this._syncGoals();
  }

  _onGoalInput(e) {
    const { goalId, value } = e.detail || {};
    if (this._editing || typeof goalId !== "string") return;
    if (!this._lab.goals.some((g) => g.id === goalId && g.kind === "answer"))
      return;
    this._answers = { ...this._answers, [goalId]: String(value || "") };
    if (this._lab.id) local.saveAnswers(this._lab.id, this._answers, globalThis);
  }

  _onGoalSubmit() {
    this.checkMyProgress();
  }

  _onStorage() {
    this._ai = aiStore.load(globalThis);
  }

  // ----------------------------------------------------------------- tool
  //
  // The tool is a <lab-embed> (a lab block) that this element renders in its
  // own shadow DOM, from its `tool`, `tool-lab`, `tool-version` and
  // `tool-approved` attributes. `tool` is a lab supplier file's address;
  // `tool-lab` is the lab's <machineName>#<id> reference (a page saved
  // without one gets the supplier's default, and a draft 0 page's bare id
  // still works). `tool-approved` is what the author approved in the
  // Workbench: the lab block refuses a lab that now needs more. The lab
  // block itself is runtime: HAX never sees it as a block, and only the
  // attributes above are saved, on this element.
  // A supplier file address is Tier 1 (it speaks the hax-lab protocol); any
  // other address is Tier 0, a plain embed that can't send evidence.

  _embed() {
    return this.shadowRoot && this.shadowRoot.querySelector("lab-embed");
  }

  _onToolReady(e) {
    const d = e.detail || {};
    this._toolState = { phase: "connected", name: d.name || "" };
  }

  /**
   * What the tool says about itself is never counted (Dave, 2026-12-08).
   * This lab's own checks are what the learner sees, so the tool's claims
   * are neither shown here nor passed on to page code that might count them.
   */
  _onToolOutcome(e) {
    e.stopPropagation();
  }

  _onToolClosed() {
    this._toolState = { phase: this.tool ? "waiting" : "none" };
  }

  /** The author approved a lab in the Workbench: store it on this element, which HAX saves. */
  _onToolApprove(e) {
    e.preventDefault();
    const d = e.detail || {};
    if (!this._editing || typeof d.supplier !== "string" || typeof d.lab !== "string" || typeof d.approved !== "string") return;
    this.setAttribute("tool", d.supplier);
    this.setAttribute("tool-lab", d.lab);
    this.setAttribute("tool-approved", d.approved);
    this.tool = d.supplier;
    this.toolLab = d.lab;
    this.toolApproved = d.approved;
  }

  _onToolError(e) {
    const d = e.detail || {};
    if (!d.fallback) this._toolState = { phase: "error", error: d.error || "" };
  }

  // ---------------------------------------------------------------- check

  /** Check my progress: one check, one outcome. */
  async checkMyProgress() {
    if (this._checking || this._editing) return;
    const lab = this._lab;
    if (!lab.id || !lab.goals.length) return;
    this._checking = true;
    this._status = this.t.checking;
    const lines = [];
    try {
      let tool = null;
      const embed = this._embed();
      if (embed && embed.connected) {
        try {
          tool = await embed.requestEvidence();
        } catch {
          tool = null;
        }
      }
      if (this.tool && !tool) lines.push(this.t.toolNoEvidence);
      const s = aiSettings.forPart(aiStore.load(globalThis), PART);
      const ready = aiReady(s);
      let aiError = "";
      const completeFn =
        needsAi(lab) && ready
          ? async (messages) => {
              try {
                return await complete(s, messages);
              } catch (e) {
                aiError =
                  e instanceof AiError
                    ? this.t[`ai-error-${e.code}`] || this.t["ai-error-http"]
                    : this.t["ai-error-http"];
                throw e;
              }
            }
          : null;
      const r = await checkLab(lab, {
        tool,
        answers: this._answers,
        complete: completeFn,
      });
      this._results = r.results;
      this._syncGoals();
      local.saveCheck(
        lab,
        {
          results: r.results,
          complete: r.complete,
          score: r.total ? Math.round((r.met / r.total) * 100) : 0,
        },
        globalThis,
      );
      lines.unshift(
        r.complete
          ? fill(this.t.allMet, { total: r.total })
          : fill(this.t.metOf, { met: r.met, total: r.total }),
      );
      if (r.toolCut) lines.push(fill(this.t.toolCut, { cut: r.toolCut }));
      if (r.aiPending && !r.aiUsed) {
        if (completeFn)
          lines.push(
            fill(this.t.aiFailed, {
              count: r.aiPending,
              error: aiError || this.t["ai-error-http"],
            }),
          );
        else
          lines.push(
            fill(
              s.provider === "openrouter" ? this.t.aiNeedsKey : this.t.aiNeeds,
              { count: r.aiPending },
            ),
          );
      }
      if (r.aiUsed) {
        lines.push(fill(this.t.aiUsed, { where: this._where(s.provider) }));
        if (r.personalRemoved)
          lines.push(fill(this.t.aiRemoved, { count: r.personalRemoved }));
        if (r.evidenceCut)
          lines.push(fill(this.t.aiCut, { cut: r.evidenceCut }));
      }
      lines.push(this._recordOutcome(lab, r));
    } catch {
      lines.length = 0;
      lines.push(this.t.checkFailed);
    } finally {
      this._checking = false;
    }
    this._status = lines.filter(Boolean).join(" ");
  }

  /** One statement per check; none once the lab is complete (PRAW 2e0e8483). */
  _recordOutcome(lab, r) {
    if (this._editing) return "";
    if (this._done || this._doneSent) {
      this._recordMessage = "recordAgain";
      return this.t.recordAgain;
    }
    const statement = outcomeStatement({
      objectId: activityId(this, lab.id),
      lab,
      check: r,
    });
    this.dispatchEvent(
      new CustomEvent("user-engagement", {
        bubbles: true,
        composed: true,
        cancelable: false,
        detail: engagementDetail(lab, r, statement),
      }),
    );
    this._record = {
      met: r.met,
      total: r.total,
      at: statement.timestamp,
    };
    this._recordMessage = "";
    if (r.complete) this._doneSent = true;
    return "";
  }

  _where(provider) {
    return provider === "ollama"
      ? this.t.whereOllama
      : provider === "openrouter"
        ? this.t.whereOpenrouter
        : "";
  }

  // ------------------------------------------------------------ AI settings
  //
  // The settings are the site's, not this lab's: every lab opens the same
  // dialog (lib/cyber-lab-settings.js), and the key stays in page memory.

  _openAi(e) {
    openAiSettings(e && e.currentTarget ? e.currentTarget : null);
  }

  _clearMine() {
    const lab = this._lab;
    if (!lab.id) return;
    local.clear(lab.id, globalThis);
    this._results = {};
    this._answers = {};
    this._done = false;
    this._status = "";
    this._recordMessage = "recordCleared";
    this._syncGoals();
  }

  // --------------------------------------------------------------- render

  static get styles() {
    return [
      super.styles,
      DDDBlockStyles,
      DDDStatusTokens,
      css`
        :host {
          display: block;
          margin-block: var(--ddd-spacing-6);
          color: light-dark(
            var(--ddd-theme-default-coalyGray),
            var(--ddd-theme-default-white)
          );
        }
        :host([hidden]) {
          display: none;
        }
        .ddd-block-body {
          padding-block: var(--ddd-spacing-3) var(--ddd-spacing-4);
          padding-inline: var(--ddd-surface-padding, var(--ddd-spacing-4));
        }
        .ddd-block-body > * + * {
          margin-block-start: var(--ddd-spacing-4);
        }
        .practice {
          margin: var(--ddd-spacing-0);
          padding: var(--ddd-spacing-2) var(--ddd-spacing-3);
          border-inline-start: var(--ddd-border-size-lg) solid
            var(--ddd-status-answered-signal);
          background-color: var(--ddd-status-answered-bg);
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        .directions {
          margin: var(--ddd-spacing-0);
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        h4 {
          margin: 0 0 var(--ddd-spacing-2);
          font-size: var(--ddd-font-size-xs);
        }
        .tool-status,
        .help {
          margin: var(--ddd-spacing-2) 0 0;
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        .placeholder {
          padding: var(--ddd-spacing-4);
          border: var(--ddd-border-sm);
          border-style: dashed;
          border-radius: var(--ddd-radius-sm);
          font-size: var(--ddd-font-size-4xs);
        }
        a {
          color: light-dark(
            var(--ddd-theme-default-link),
            var(--ddd-theme-default-linkLight)
          );
        }
        details {
          border: var(--ddd-border-xs);
          border-color: light-dark(
            var(--ddd-theme-default-limestoneLight),
            var(--ddd-theme-default-slateGray)
          );
          border-radius: var(--ddd-radius-sm);
          padding: var(--ddd-spacing-2) var(--ddd-spacing-3);
          font-size: var(--ddd-font-size-4xs);
        }
        summary {
          cursor: pointer;
          font-weight: var(--ddd-font-weight-medium);
          min-height: var(--ddd-spacing-6);
        }
        .field {
          margin-block: var(--ddd-spacing-2);
        }
        label {
          display: block;
          font-weight: var(--ddd-font-weight-medium);
          margin-block-end: var(--ddd-spacing-1);
        }
        label.check {
          display: flex;
          gap: var(--ddd-spacing-2);
          align-items: flex-start;
          font-weight: var(--ddd-font-weight-regular);
        }
        input:not([type="checkbox"]),
        select {
          box-sizing: border-box;
          width: 100%;
          max-width: 100%;
          min-height: var(--ddd-spacing-11);
          padding: var(--ddd-spacing-2);
          font: inherit;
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
        input[type="checkbox"] {
          width: var(--ddd-icon-4xs);
          height: var(--ddd-icon-4xs);
          margin: var(--ddd-spacing-0);
        }
        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: var(--ddd-spacing-0);
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border: 0;
        }
        button:not(.ddd-block-action) {
          font: inherit;
          font-weight: var(--ddd-font-weight-bold);
          min-height: var(--ddd-spacing-11);
          padding: var(--ddd-spacing-2) var(--ddd-spacing-4);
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
        button.primary {
          color: light-dark(
            var(--ddd-theme-default-white),
            var(--ddd-theme-default-coalyGray)
          );
          background-color: light-dark(
            var(--ddd-theme-default-nittanyNavy),
            var(--ddd-theme-default-linkLight)
          );
        }
        button[disabled] {
          cursor: progress;
          opacity: 0.7;
        }
        :is(button, input, select, summary, a):focus-visible {
          outline: var(--ddd-border-size-md) solid
            var(--ddd-theme-default-keystoneYellow);
          outline-offset: var(--ddd-spacing-1);
        }
        .ddd-block-footer {
          justify-content: space-between;
        }
        .summary {
          flex: 1 1 220px;
          margin: var(--ddd-spacing-0);
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        .problems {
          padding: var(--ddd-spacing-2) var(--ddd-spacing-3);
          border: var(--ddd-border-size-sm) var(--ddd-status-missing-line)
            var(--ddd-status-missing-signal);
          border-radius: var(--ddd-radius-sm);
          font-size: var(--ddd-font-size-4xs);
        }
        .problems ul,
        .record ul {
          margin: var(--ddd-spacing-1) 0;
          padding-inline-start: var(--ddd-spacing-5);
        }
        @media (forced-colors: active) {
          button.primary {
            forced-color-adjust: none;
            color: ButtonFace;
            background-color: ButtonText;
            border-color: ButtonText;
          }
          .practice,
          .problems,
          details {
            border-color: CanvasText;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          * {
            transition: none !important;
            animation: none !important;
          }
        }
      `,
    ];
  }

  render() {
    const lab = this._lab;
    return html`<div class="ddd-block" role="group" aria-labelledby="hdr">
      ${renderDDDBlockHeader({
        id: "hdr",
        icon: "hardware:computer",
        label: this.t.label,
        title: html`<slot name="title"></slot>`,
        actions: html`<button
          class="ddd-block-action"
          aria-expanded="${this._directions ? "true" : "false"}"
          aria-controls="directions"
          @click="${() => (this._directions = !this._directions)}"
        >
          <simple-icon-lite
            icon="icons:info-outline"
            aria-hidden="true"
          ></simple-icon-lite
          ><span class="sr-only">${this.t.directionsButton}</span>
        </button>`,
      })}
      <div class="ddd-block-body">
        <p class="directions" id="directions" ?hidden="${!this._directions}">
          ${this.t.directions}
        </p>
        <p class="practice">${this.t.practice}</p>
        ${this._editing ? this.renderProblems(lab) : nothing}
        <section aria-labelledby="tool-h">
          <h4 id="tool-h">${this.t.toolHeading}</h4>
          ${this._editing && !this.tool
            ? html`<p class="placeholder">${this.t.toolEditingNone}</p>`
            : nothing}
          <div id="tool">
            ${!this.tool
              ? nothing
              : html`<lab-embed
                  .editing="${this._editing}"
                  .supplier="${isSupplierUrl(this.tool) ? this.tool : ""}"
                  .src="${isSupplierUrl(this.tool) ? "" : this.tool}"
                  .lab="${isSupplierUrl(this.tool) ? this.toolLab || "" : ""}"
                  .approved="${isSupplierUrl(this.tool) ? this.toolApproved || "" : ""}"
                  .version="${this.toolVersion || ""}"
                  .hideOutcomes="${true}"
                  @lab-embed-outcome="${this._onToolOutcome}"
                  @lab-embed-ready="${this._onToolReady}"
                  @lab-embed-error="${this._onToolError}"
                  @lab-embed-closed="${this._onToolClosed}"
                  @lab-embed-approve="${this._onToolApprove}"
                ></lab-embed>`}
          </div>
          ${this._editing ? nothing : this.renderToolStatus()}
        </section>
        <section aria-labelledby="goals-h">
          <h4 id="goals-h">${this.t.goalsHeading}</h4>
          <slot></slot>
        </section>
        <slot name="hint"></slot>
        ${!this._editing && needsAi(lab) ? this.renderAi() : nothing}
        ${this._editing ? nothing : this.renderRecord()}
      </div>
      <div class="ddd-block-footer">
        <p class="summary" role="status" aria-live="polite" id="summary">
          ${this._status || (this._editing ? "" : this.t.notChecked)}
        </p>
        <button
          class="primary"
          id="check"
          ?disabled="${this._checking || this._editing || !lab.goals.length}"
          @click="${() => this.checkMyProgress()}"
        >
          ${this._checking ? this.t.checking : this.t.check}
        </button>
      </div>
    </div>`;
  }

  renderProblems(lab) {
    if (!lab.problems.length) return nothing;
    return html`<div class="problems">
      <p>${this.t.editProblems}</p>
      <ul>
        ${lab.problems.map(
          (p) =>
            html`<li>
              ${fill(this.t[`problem-${p.code}${p.reason ? `-${p.reason}` : ''}`] || this.t[`problem-${p.code}`] || p.code, {
                goal: p.goal || "",
                was: p.was || "",
              })}
            </li>`,
        )}
      </ul>
    </div>`;
  }

  renderToolStatus() {
    const st = this._toolState;
    if (st.phase === "none")
      return html`<p class="tool-status">${this.t.toolNone}</p>`;
    if (st.phase === "connected")
      return html`<p class="tool-status">${this.t.toolConnected}</p>`;
    return nothing;
  }

  renderAi() {
    const all = this._ai;
    const p = all.parts[PART];
    const s = aiSettings.forPart(all, PART);
    const ready = aiReady(s);
    const where = this._where(p.provider);
    const count = this._lab.goals.filter((g) => g.kind === "judgement").length;
    const names = {
      none: this.t.aiOff,
      ollama: this.t.aiOllama,
      openrouter: this.t.aiOpenrouter,
    };
    return html`<div class="ai">
      <p class="help" id="ai-notice">
        ${ready
          ? fill(this.t.aiWillSend, { where })
          : fill(this.t.aiNotSet, { count })}
      </p>
      <p class="help">
        ${fill(this.t.aiSummary, { provider: names[p.provider] })}
      </p>
      <button type="button" id="ai-open" @click="${this._openAi}">
        ${this.t.aiButton}
      </button>
    </div>`;
  }

  renderRecord() {
    const r = this._record;
    let last = this.t.recordLastNone;
    if (r) {
      let time = r.at;
      try {
        time = new Date(r.at).toLocaleTimeString();
      } catch {
        // keep the ISO time
      }
      last = fill(this.t.recordLast, { met: r.met, total: r.total, time });
    }
    return html`<details class="record">
      <summary>${this.t.recordSummary}</summary>
      <ul>
        <li>${this.t.recordOne}</li>
        <li>${this.t.recordLocal}</li>
        <li>${this.t.recordNever}</li>
      </ul>
      <p class="help">${this.t.recordClaim}</p>
      <p class="help">${last}</p>
      ${this._recordMessage
        ? html`<p class="help" role="status">
            ${this.t[this._recordMessage]}
          </p>`
        : nothing}
      <button @click="${() => this._clearMine()}">
        ${this.t.recordClear}
      </button>
    </details>`;
  }

  // ------------------------------------------------------------------ HAX

  haxHooks() {
    return {
      editModeChanged: "haxeditModeChanged",
      activeElementChanged: "haxactiveElementChanged",
      preProcessNodeToContent: "haxpreProcessNodeToContent",
    };
  }

  async haxeditModeChanged(value) {
    this._editing = !!value;
    for (const g of this._goalEls()) {
      if (typeof g.haxeditModeChanged === "function")
        await g.haxeditModeChanged(value);
    }
    if (value) {
      this._leaveLearnerView();
    } else {
      await this.updateComplete;
      this._enterLearnerView();
    }
  }

  haxactiveElementChanged(element, value) {
    return element;
  }

  /** Saving: any pending accepted answer is hashed first; nothing runtime is saved. */
  async haxpreProcessNodeToContent(node) {
    for (const g of this._goalEls()) {
      if (typeof g.commitAnswer === "function") await g.commitAnswer();
    }
    return node;
  }

  static get haxProperties() {
    return new URL(`./lib/${this.tag}.haxProperties.json`, import.meta.url)
      .href;
  }
}

if (!globalThis.customElements.get(CyberLab.tag)) {
  globalThis.customElements.define(CyberLab.tag, CyberLab);
}
