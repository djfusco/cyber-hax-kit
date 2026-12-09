/**
 * Copyright 2026 djfusco
 * @license Apache-2.0, see LICENSE for full text.
 */
import { LitElement, html, css, nothing } from "lit";
import { DDDSuper } from "@haxtheweb/d-d-d/d-d-d.js";
import { DDDStatusTokens } from "@haxtheweb/d-d-d/lib/DDDStatusTokens.js";
import { I18NMixin } from "@haxtheweb/i18n-manager/lib/I18NMixin.js";
import { needsPanel } from "./lib/panel.js";
import { LabSession } from "./lib/session.js";
import { EMBED_STRINGS, fill, hostOf } from "./lib/strings.js";
import { LOCALES } from "../cyber-lab/lib/build-flags.js";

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

const RESULT_KEYS = { met: "resultMet", partly: "resultPartly", not_yet: "resultNotYet" };

/**
 * `lab-embed`: a browser lab from another origin, in a sandboxed iframe.
 *
 * Tier 1: `manifest` is the lab origin's `/.well-known/hax-lab.json`, which
 * lists its labs; `lab` is the id of the one to embed (it may be left out
 * when only one lab is listed). The element reads the manifest, picks that
 * lab's entry, pins `version` through its `versions`, shows what the lab says it
 * needs, and loads it when the learner presses Start the lab. It then
 * speaks the hax-lab protocol (labs/shared/hax-lab.js).
 * Tier 0: with no manifest, or one that fails, a plain `src` is framed with
 * the same sandbox and an "Open the lab in a new tab" link. It never speaks
 * the protocol and never gets `hax-lab-host`.
 *
 * Security rules (tested in test/lab-embed*.test.js):
 * - The manifest is fetched without cookies or redirects, with a size cap,
 *   and checked by validateManifest. Every lab address, including the
 *   pinned version's, is on the manifest's own origin.
 * - A lab on this page's own origin is refused, and so is any address that
 *   is not https (or http on localhost): no blob:, data: or javascript:.
 * - The frame's sandbox is `allow-scripts allow-same-origin`, as
 *   iframe-loader's; `allow` is `clipboard-write`, plus `local-network-access;
 *   local-network; loopback-network` only when the lab's entry says
 *   `needs.localAI` and it speaks protocol 1.
 *   `credentialless` on a cross-origin isolated page.
 * - The lab gets theme and locale only. No learner id, AI settings, keys,
 *   progress or answers: the protocol has no message that could carry them.
 * - What the lab sends is untrusted and shown only as text. Its outcomes
 *   are shown, never counted.
 *
 * @element lab-embed
 * @fires lab-embed-ready - the lab connected: { goals, name, version, labOrigin }
 * @fires lab-embed-outcome - the lab reported a result: { goal, label, result, evidence }
 * @fires lab-embed-error - a problem: { error, fallback }
 * @fires lab-embed-closed - the frame was taken down (not bubbling)
 */
export class LabEmbed extends DDDSuper(I18NMixin(LitElement)) {
  static get tag() {
    return "lab-embed";
  }

  constructor() {
    super();
    this.manifest = "";
    this.lab = "";
    this.version = "";
    this.src = "";
    this.labTitle = "";
    this.startWithoutAsking = false;
    this.hideOutcomes = false;
    this._editing = false;
    this._state = { phase: "idle" };
    this.t = { ...(this.t || {}), ...EMBED_STRINGS };
    // the site build has no locales/ folder (build-flags.js): English, no fetch
    if (LOCALES) {
      this.registerLocalization({
        context: this,
        localesPath: new URL("./locales/", import.meta.url).href,
        locales: [],
      });
    }
    this._session = new LabSession(this, {
      onChange: (s) => {
        this._state = { ...s };
        this.requestUpdate();
      },
    });
  }

  static get properties() {
    return {
      ...super.properties,
      manifest: { type: String },
      lab: { type: String },
      version: { type: String },
      src: { type: String },
      labTitle: { type: String, attribute: "lab-title" },
      startWithoutAsking: {
        type: Boolean,
        attribute: "start-without-asking",
      },
      // for a parent that shows its own checks, such as <cyber-lab>
      hideOutcomes: { type: Boolean, attribute: false },
      _editing: { type: Boolean, state: true },
      _state: { type: Object, state: true },
    };
  }

  connectedCallback() {
    super.connectedCallback();
    this._editing = haxEditing();
    if (this.hasUpdated && !this._editing) this._resolve();
  }

  disconnectedCallback() {
    if (this._io) this._io.disconnect();
    this._io = null;
    this._nearWait = null;
    this._stop();
    super.disconnectedCallback();
  }

  updated(changed) {
    if (super.updated) super.updated(changed);
    const settings = ["manifest", "lab", "version", "src", "startWithoutAsking"];
    if (!this._editing && (!this._resolvedOnce || settings.some((k) => changed.has(k)))) {
      this._resolve();
    }
  }

  // --------------------------------------------------------------- the API

  /** True once the lab has said ready. */
  get connected() {
    return this._session.connected;
  }

  /** The goals the lab listed in its ready message, or []. */
  get goals() {
    return (this._state.goals || []).map((g) => ({ ...g }));
  }

  /** What the lab reported about itself, by goal id. Shown, never counted. */
  get outcomes() {
    return Object.values(this._session.outcomes).map((o) => ({ ...o }));
  }

  /** Ask the lab what the learner did: { commands, queries, notes, cut }. Rejects unless connected. */
  requestEvidence() {
    return this._session.requestEvidence();
  }

  /** Load the lab, as Start the lab does. Returns false when there is nothing to start. */
  async start({ focus = false } = {}) {
    if (this._editing || this._state.phase !== "ask") return false;
    // the lab whose panel the learner saw: if the settings change while we
    // wait for the render, a different lab is never started in its place
    const seen = this._state.resolved;
    await this.updateComplete;
    const box = this.shadowRoot && this.shadowRoot.querySelector("#frame");
    const ok = this._session.start(box, { title: this._frameTitle(), resolved: seen });
    if (ok && focus) {
      await this.updateComplete;
      const f = box.querySelector("iframe");
      if (f) f.focus();
    }
    return ok;
  }

  // --------------------------------------------------------------- inside

  /**
   * Resolve the lab for the current settings. HAX moves blocks around the
   * page (disconnect, connect) and sets the same attributes again; while the
   * lab is only waiting for Start, or has failed, the same settings are not
   * fetched again.
   */
  async _resolve() {
    this._resolvedOnce = true;
    // the manifest is fetched once the block is within about a screen of
    // view, not for every lab further down the page (it is still before Start)
    await this._near();
    if (!this.isConnected || this._editing) return;
    const settings = {
      manifest: this.manifest || "",
      lab: this.lab || "",
      version: this.version || "",
      src: this.src || "",
      startWithoutAsking: this.startWithoutAsking === true,
    };
    const key = JSON.stringify(settings);
    if (key === this._key && ["ask", "error"].includes(this._state.phase)) {
      if (this._state.phase === "ask" && this._state.autoStart) await this.start();
      return;
    }
    this._key = key;
    this._clearFrame();
    const state = await this._session.resolve(settings);
    if (state.phase === "ask" && state.autoStart && !this._editing) {
      await this.start();
    }
  }

  /** Resolves once this block has come near the viewport. */
  _near() {
    if (this._isNear || typeof globalThis.IntersectionObserver !== "function")
      return Promise.resolve();
    if (!this._nearWait) {
      this._nearWait = new Promise((resolve) => {
        this._io = new globalThis.IntersectionObserver(
          (entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            this._isNear = true;
            if (this._io) this._io.disconnect();
            this._io = null;
            resolve();
          },
          { rootMargin: "600px 0px" },
        );
        this._io.observe(this);
      });
    }
    return this._nearWait;
  }

  _stop() {
    // a frame that is taken down must be started again; a waiting panel need not be
    const framed = ["loaded", "connected"].includes(this._state.phase);
    if (!["ask", "error"].includes(this._state.phase)) this._key = "";
    if (framed) {
      // for a parent such as <cyber-lab>: the lab is gone until started again
      this.dispatchEvent(new CustomEvent("lab-embed-closed", { bubbles: false, composed: false }));
    }
    this._session.close();
    this._clearFrame();
  }

  _clearFrame() {
    const box = this.shadowRoot && this.shadowRoot.querySelector("#frame");
    if (box) box.replaceChildren();
  }

  _frameTitle() {
    const r = this._state.resolved;
    return (
      String(this.labTitle || "").trim().slice(0, 200) ||
      (r && r.name) ||
      this.t.frameTitle
    );
  }

  _labName() {
    const r = this._state.resolved;
    return (
      String(this.labTitle || "").trim().slice(0, 200) ||
      (r && r.name) ||
      (r ? hostOf(r.labOrigin) : this.t.frameTitle)
    );
  }

  // --------------------------------------------------------------- render

  static get styles() {
    return [
      super.styles,
      DDDStatusTokens,
      css`
        :host {
          display: block;
          color: light-dark(
            var(--ddd-theme-default-coalyGray),
            var(--ddd-theme-default-white)
          );
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        :host([hidden]) {
          display: none;
        }
        p,
        ul {
          margin: var(--ddd-spacing-0);
        }
        * + p,
        * + ul,
        * + .actions,
        * + .outcomes {
          margin-block-start: var(--ddd-spacing-2);
        }
        ul {
          padding-inline-start: var(--ddd-spacing-5);
        }
.panel li,
        .outcomes li {
          margin: var(--ddd-spacing-0);
          font-size: var(--ddd-font-size-4xs);
          line-height: var(--ddd-lh-140);
        }
        .panel {
          padding: var(--ddd-spacing-3) var(--ddd-spacing-4);
          border: var(--ddd-border-sm);
          border-color: light-dark(
            var(--ddd-theme-default-limestoneLight),
            var(--ddd-theme-default-slateGray)
          );
          border-radius: var(--ddd-radius-sm);
          background-color: light-dark(
            var(--ddd-theme-default-white),
            var(--ddd-theme-default-coalyGray)
          );
        }
        .panel.error {
          border-inline-start: var(--ddd-border-size-lg) solid
            var(--ddd-status-missing-signal);
        }
        .claim {
          font-style: italic;
        }
        #frame iframe {
          display: block;
          box-sizing: border-box;
          width: 100%;
          height: var(--lab-embed-height, var(--cyber-lab-tool-height, 600px));
          border: var(--ddd-border-sm);
          border-color: light-dark(
            var(--ddd-theme-default-limestoneLight),
            var(--ddd-theme-default-slateGray)
          );
          border-radius: var(--ddd-radius-sm);
          background-color: light-dark(
            var(--ddd-theme-default-white),
            var(--ddd-theme-default-coalyGray)
          );
        }
        #frame iframe[style*="aspect-ratio"] {
          height: auto;
        }
        @media (max-width: 600px) {
          #frame iframe {
            height: var(
              --lab-embed-height-phone,
              var(--cyber-lab-tool-height-phone, 70vh)
            ) !important;
            min-height: 0 !important;
            aspect-ratio: auto !important;
          }
        }
        .status {
          margin-block-start: var(--ddd-spacing-2);
        }
        .status:empty {
          display: none;
        }
        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ddd-spacing-3);
          align-items: center;
        }
        a {
          color: light-dark(
            var(--ddd-theme-default-link),
            var(--ddd-theme-default-linkLight)
          );
        }
        button {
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
            var(--ddd-theme-default-white),
            var(--ddd-theme-default-coalyGray)
          );
          background-color: light-dark(
            var(--ddd-theme-default-nittanyNavy),
            var(--ddd-theme-default-linkLight)
          );
        }
        :is(button, a, iframe):focus-visible {
          outline: var(--ddd-border-size-md) solid
            var(--ddd-theme-default-keystoneYellow);
          outline-offset: var(--ddd-spacing-1);
        }
        .outcomes-h {
          font-weight: var(--ddd-font-weight-bold);
        }
        .placeholder {
          padding: var(--ddd-spacing-4);
          border: var(--ddd-border-sm);
          border-style: dashed;
          border-radius: var(--ddd-radius-sm);
        }
        @media (forced-colors: active) {
          button {
            forced-color-adjust: none;
            color: ButtonFace;
            background-color: ButtonText;
            border-color: ButtonText;
          }
          .panel,
          #frame iframe {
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
    const st = this._state;
    const framed = !this._editing && (st.phase === "loaded" || st.phase === "connected");
    return html`${this._editing ? this.renderEditing() : this.renderBefore()}
      <div id="frame" ?hidden="${!framed}"></div>
      <p class="status" role="status" aria-live="polite">${this._editing ? "" : this.statusText()}</p>
      ${framed ? this.renderAfter() : nothing}`;
  }

  renderEditing() {
    const where = this.manifest || this.src;
    if (!where) return html`<p class="placeholder">${this.t.editingNone}</p>`;
    return html`<p class="placeholder">${fill(this.t.editing, { where })}</p>`;
  }

  /** Before the frame: loading, the needs panel, or a problem. */
  renderBefore() {
    const st = this._state;
    if (st.phase === "error" || (st.phase === "idle" && !this.manifest && !this.src)) {
      const code = st.phase === "error" ? st.error : "no-lab";
      return html`<div class="panel error">
        <p>${this.t[`error-${code}`] || this.t["error-bad-url"]}</p>
      </div>`;
    }
    if (st.phase !== "ask") return nothing;
    const r = st.resolved;
    const name = this._labName();
    const p = needsPanel(r, { name, t: this.t });
    const body = html`<p id="needs-intro">${p.intro}</p>
      ${p.items.length
        ? html`<ul aria-labelledby="needs-intro">
            ${p.items.map((i) => html`<li>${i}</li>`)}
          </ul>`
        : nothing}
      ${p.claim ? html`<p class="claim">${p.claim}</p>` : nothing}`;
    return html`<div class="panel needs" role="group" aria-label="${name}">
      ${body}
      <div class="actions">
        <button id="start" @click="${() => this.start({ focus: true })}">
          ${this.t.start}
        </button>
        <a href="${r.labUrl}" target="_blank" rel="noopener noreferrer"
          >${this.t.open}</a
        >
      </div>
    </div>`;
  }

  statusText() {
    const st = this._state;
    if (st.phase === "resolving") return this.t.loading;
    if (st.phase === "connected")
      return fill(this.t.connected, { name: this._labName() });
    if (st.phase === "loaded") {
      const r = st.resolved;
      if (r.mode === "plain") return this.t.plainLoaded;
      if (!r.protocol) return this.t.noProtocol;
      return this.t.notConnected;
    }
    return "";
  }

  /** Under the frame: the version note, the link, and the lab's own reports. */
  renderAfter() {
    const r = this._state.resolved;
    const outcomes = Object.values(this._session.outcomes);
    return html`${r.note === "version-unavailable"
        ? html`<p>${fill(this.t.versionNote, { version: this.version })}</p>`
        : nothing}
      <p>
        <a href="${r.labUrl}" target="_blank" rel="noopener noreferrer"
          >${this.t.open}</a
        >
      </p>
      ${outcomes.length && !this.hideOutcomes
        ? html`<section class="outcomes" aria-labelledby="outcomes-h">
            <p class="outcomes-h" id="outcomes-h">${this.t.outcomesHeading}</p>
            <ul>
              ${outcomes.map(
                (o) =>
                  html`<li>
                    ${o.label}: ${this.t[RESULT_KEYS[o.result]]}${o.evidence
                      ? html` (${o.evidence})`
                      : nothing}
                  </li>`,
              )}
            </ul>
            <p class="claim">${this.t.outcomesClaim}</p>
          </section>`
        : nothing}`;
  }

  // ------------------------------------------------------------------ HAX

  haxHooks() {
    return {
      editModeChanged: "haxeditModeChanged",
      activeElementChanged: "haxactiveElementChanged",
    };
  }

  async haxeditModeChanged(value) {
    this._editing = !!value;
    if (value) {
      this._stop();
      this._key = "";
      this._state = { phase: "idle" };
    } else {
      await this.updateComplete;
      this._resolve();
    }
  }

  haxactiveElementChanged(element) {
    return element;
  }

  static get haxProperties() {
    return new URL(`./lib/${this.tag}.haxProperties.json`, import.meta.url)
      .href;
  }
}

if (!globalThis.customElements.get(LabEmbed.tag)) {
  globalThis.customElements.define(LabEmbed.tag, LabEmbed);
}
