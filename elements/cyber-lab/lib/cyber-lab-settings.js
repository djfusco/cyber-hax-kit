/**
 * Copyright 2026 djfusco
 * @license Apache-2.0, see LICENSE for full text.
 */
import { LitElement, html, css, nothing } from "lit";
import { DDDSuper } from "@haxtheweb/d-d-d/d-d-d.js";
import { I18NMixin } from "@haxtheweb/i18n-manager/lib/I18NMixin.js";
import * as aiSettings from "../../../labs/shared/ai-settings.js";
import * as aiStore from "./ai-store.js";
import { KEY_REMEMBER, LOCALES } from "./build-flags.js";
import { PART } from "./ai-complete.js";
import { SETTINGS_STRINGS } from "./strings.js";

/** Fired on globalThis whenever the learner changes the AI settings. */
export const CHANGED = "cyber-lab-ai-changed";

const announce = () => {
  globalThis.dispatchEvent(new CustomEvent(CHANGED));
};

/**
 * `cyber-lab-settings`: the learner's AI settings for every `<cyber-lab>`
 * on the site, in one place (Dave, 2026-12-08).
 *
 * There is one set of settings per page (lib/ai-store.js): the OpenRouter
 * key is in this page's memory only, unless the learner ticks Remember.
 * The copy a site carries has no Remember (KEY_REMEMBER in build-flags.js):
 * a site's web address is shared with other sites.
 * It is never in sessionStorage, because every page on the site's web
 * address can read that. A HAXcms site moves between its pages without
 * reloading, so the key stays while the learner goes from lab to lab; a
 * reload or a new tab forgets it.
 *
 * Every lab opens the same settings in a dialog (openAiSettings below), so
 * the learner never has to leave a lab to set them, and a settings page is
 * optional: put this element on a page to show them there too. Every copy
 * reads and writes the same settings and updates when another changes them.
 *
 * @element cyber-lab-settings
 */
export class CyberLabSettings extends DDDSuper(I18NMixin(LitElement)) {
  static get tag() {
    return "cyber-lab-settings";
  }

  constructor() {
    super();
    this._ai = aiStore.load(globalThis);
    this._message = "";
    this.t = { ...(this.t || {}), ...SETTINGS_STRINGS };
    // the site build has no locales/ folder (build-flags.js): English, no fetch
    if (LOCALES) {
      this.registerLocalization({
        context: this,
        namespace: "cyber-lab-settings",
        localesPath: new URL("../locales/", import.meta.url).href,
        locales: [],
      });
    }
    this._reload = () => {
      this._ai = aiStore.load(globalThis);
    };
  }

  static get properties() {
    return {
      ...super.properties,
      _ai: { type: Object, state: true },
      _message: { type: String, state: true },
    };
  }

  connectedCallback() {
    super.connectedCallback();
    globalThis.addEventListener(CHANGED, this._reload);
    globalThis.addEventListener("storage", this._reload);
    this._reload();
  }

  disconnectedCallback() {
    globalThis.removeEventListener(CHANGED, this._reload);
    globalThis.removeEventListener("storage", this._reload);
    super.disconnectedCallback();
  }

  _change(field, value) {
    let all = aiStore.load(globalThis);
    if (field === "remember") all = { ...all, remember: !!value };
    else all = aiSettings.updatePart(all, PART, { [field]: value });
    this._ai = aiStore.save(all, globalThis);
    this._message = this.t.aiSaved;
    announce();
  }

  _forget() {
    this._ai = aiStore.forget(globalThis);
    this._message = this.t.aiForgotten;
    announce();
  }

  static get styles() {
    return [
      super.styles,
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
        h3 {
          margin: 0 0 var(--ddd-spacing-2);
          font-size: var(--ddd-font-size-xs);
        }
        .field {
          margin-block: var(--ddd-spacing-3);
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
        .help {
          margin: var(--ddd-spacing-1) 0 0;
        }
        button {
          font: inherit;
          font-weight: var(--ddd-font-weight-bold);
          min-height: var(--ddd-spacing-11);
          margin-block-start: var(--ddd-spacing-2);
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
        :is(button, input, select):focus-visible {
          outline: var(--ddd-border-size-md) solid
            var(--ddd-theme-default-keystoneYellow);
          outline-offset: var(--ddd-spacing-1);
        }
      `,
    ];
  }

  render() {
    const all = this._ai;
    const p = all.parts[PART];
    const names = {
      none: this.t.aiOff,
      ollama: this.t.aiOllama,
      openrouter: this.t.aiOpenrouter,
    };
    return html`<section aria-labelledby="ai-h">
      <h3 id="ai-h">${this.t.aiHeading}</h3>
      <p class="help">${this.t.aiIntro}</p>
      <div class="field">
        <label for="ai-provider">${this.t.aiProvider}</label>
        <select
          id="ai-provider"
          @change="${(e) => this._change("provider", e.target.value)}"
        >
          ${aiSettings.PROVIDERS.map(
            (v) =>
              html`<option value="${v}" ?selected="${p.provider === v}">
                ${names[v]}
              </option>`,
          )}
        </select>
      </div>
      ${p.provider === "ollama"
        ? html`<div class="field">
              <label for="ai-ollama-url">${this.t.aiOllamaUrl}</label>
              <input
                id="ai-ollama-url"
                type="url"
                spellcheck="false"
                .value="${all.ollamaUrl}"
                @change="${(e) => this._change("ollamaUrl", e.target.value)}"
              />
            </div>
            <div class="field">
              <label for="ai-ollama-model">${this.t.aiModel}</label>
              <input
                id="ai-ollama-model"
                type="text"
                spellcheck="false"
                .value="${p.ollamaModel}"
                @change="${(e) => this._change("ollamaModel", e.target.value)}"
              />
            </div>`
        : nothing}
      ${p.provider === "openrouter"
        ? html`<div class="field">
              <label for="ai-key">${this.t.aiKey}</label>
              <input
                id="ai-key"
                type="password"
                autocomplete="off"
                spellcheck="false"
                .value="${all.openrouterKey}"
                @change="${(e) => this._change("openrouterKey", e.target.value)}"
              />
              <p class="help">${this.t.aiKeyHelp}</p>
              <button type="button" @click="${() => this._forget()}">
                ${this.t.aiForget}
              </button>
            </div>
            <div class="field">
              <label for="ai-or-model">${this.t.aiModel}</label>
              <input
                id="ai-or-model"
                type="text"
                spellcheck="false"
                .value="${p.openrouterModel}"
                @change="${(e) =>
                  this._change("openrouterModel", e.target.value)}"
              />
            </div>
            <p class="help">${this.t.aiCloudWarning}</p>`
        : nothing}
      ${KEY_REMEMBER
        ? html`<div class="field">
            <label class="check"
              ><input
                type="checkbox"
                .checked="${all.remember}"
                @change="${(e) => this._change("remember", e.target.checked)}"
              /><span>${this.t.aiRemember}</span></label
            >
            <p class="help">${this.t.aiRememberHelp}</p>
          </div>`
        : html`<p class="help">${this.t.aiMemoryOnly}</p>`}
      <p class="help" role="status">${this._message}</p>
    </section>`;
  }

  static get haxProperties() {
    return new URL(`./${this.tag}.haxProperties.json`, import.meta.url).href;
  }
}

if (!globalThis.customElements.get(CyberLabSettings.tag)) {
  globalThis.customElements.define(CyberLabSettings.tag, CyberLabSettings);
}

/**
 * `cyber-lab-settings-dialog`: the one dialog every lab opens. It lives on
 * document.body, outside the page content, so HAX never saves it.
 */
export class CyberLabSettingsDialog extends DDDSuper(I18NMixin(LitElement)) {
  static get tag() {
    return "cyber-lab-settings-dialog";
  }

  constructor() {
    super();
    this._opener = null;
    this.t = { ...(this.t || {}), ...SETTINGS_STRINGS };
  }

  static get styles() {
    return [
      super.styles,
      css`
        dialog {
          box-sizing: border-box;
          width: min(36rem, calc(100vw - 2 * var(--ddd-spacing-4)));
          max-height: calc(100vh - 2 * var(--ddd-spacing-4));
          padding: var(--ddd-spacing-4);
          border: var(--ddd-border-sm);
          border-radius: var(--ddd-radius-md);
          color: light-dark(
            var(--ddd-theme-default-coalyGray),
            var(--ddd-theme-default-white)
          );
          background-color: light-dark(
            var(--ddd-theme-default-white),
            var(--ddd-theme-default-coalyGray)
          );
        }
        dialog::backdrop {
          background-color: rgb(0 0 0 / 0.5);
        }
        .close {
          display: flex;
          justify-content: flex-end;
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
        button:focus-visible {
          outline: var(--ddd-border-size-md) solid
            var(--ddd-theme-default-keystoneYellow);
          outline-offset: var(--ddd-spacing-1);
        }
      `,
    ];
  }

  render() {
    return html`<dialog
      aria-label="${this.t.aiHeading}"
      @close="${this._closed}"
    >
      <cyber-lab-settings></cyber-lab-settings>
      <div class="close">
        <button type="button" @click="${() => this.close()}">
          ${this.t.aiDone}
        </button>
      </div>
    </dialog>`;
  }

  async open(opener) {
    this._opener = opener || null;
    await this.updateComplete;
    const d = this.shadowRoot.querySelector("dialog");
    if (d && !d.open) d.showModal();
  }

  close() {
    const d = this.shadowRoot && this.shadowRoot.querySelector("dialog");
    if (d && d.open) d.close();
  }

  _closed() {
    const back = this._opener;
    this._opener = null;
    if (back && typeof back.focus === "function") back.focus();
  }
}

if (!globalThis.customElements.get(CyberLabSettingsDialog.tag)) {
  globalThis.customElements.define(CyberLabSettingsDialog.tag, CyberLabSettingsDialog);
}

/** Open the site's AI settings in the shared dialog; focus goes back to `opener`. */
export function openAiSettings(opener) {
  const doc = globalThis.document;
  let d = doc.querySelector(CyberLabSettingsDialog.tag);
  if (!d) {
    d = doc.createElement(CyberLabSettingsDialog.tag);
    doc.body.appendChild(d);
  }
  return d.open(opener);
}
