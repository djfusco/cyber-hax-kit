// "lit" for the site build (scripts/build-elements.mjs).
//
// The elements import "lit", as HAX core elements do, so they can move into
// HAX core unchanged (QUESTIONS 12). A HAXcms site's own code
// (custom/build/custom.es6.js) can't: the site's import map maps only
// "@haxtheweb/" for it, and a second copy of lit would split the platform
// (PRAW Z61LdOQ98DTTLRwen7tL9T). So the build points "lit" here, and this
// hands back the site's own lit:
// - html, css, svg and unsafeCSS from HAXCMSLitElementTheme.js, which
//   re-exports them for exactly this use, and which every HAXcms theme has
//   already loaded;
// - LitElement: the class under DDD (from @haxtheweb/d-d-d), the one lit
//   marks with its own static _$litElement$ flag;
// - nothing and noChange: lit's global symbols, the same in every copy.
import { DDD } from "@haxtheweb/d-d-d/d-d-d.js";

export {
  html,
  css,
  svg,
  unsafeCSS,
} from "@haxtheweb/haxcms-elements/lib/core/HAXCMSLitElementTheme.js";

export const nothing = Symbol.for("lit-nothing");
export const noChange = Symbol.for("lit-noChange");

/** The LitElement class a HAX base class is built on. */
export function litElementOf(cls) {
  for (let c = cls; typeof c === "function"; c = Object.getPrototypeOf(c)) {
    if (Object.hasOwn(c, "_$litElement$")) return c;
  }
  throw new Error("cyber-lab: no LitElement under DDD");
}

export const LitElement = litElementOf(DDD);
