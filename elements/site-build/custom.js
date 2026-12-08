// The Kit's elements as a HAXcms site's own code: bundled by
// scripts/build-elements.mjs into one file that a site carries as
// custom/build/custom.es6.js (docs/packaging-elements.md).
//
// HAXcms loads that file on every page (build-haxcms.js), in Make
// (browser.hax.cloud), on a self-run HAXcms and in a published copy. It
// defines the elements, and registers each one's haxProperties with the HAX
// editor when the editor starts, so the blocks can be edited and added from
// Blocks, not only shown. Only this one file travels with a site, so the
// haxProperties are bundled in, not fetched.
import "../cyber-lab/cyber-lab.js";
import labProps from "../cyber-lab/lib/cyber-lab.haxProperties.json" with { type: "json" };
import goalProps from "../cyber-lab/lib/cyber-lab-goal.haxProperties.json" with { type: "json" };
import settingsProps from "../cyber-lab/lib/cyber-lab-settings.haxProperties.json" with { type: "json" };
import embedProps from "../lab-embed/lib/lab-embed.haxProperties.json" with { type: "json" };

export const HAX_PROPERTIES = Object.freeze({
  "cyber-lab": labProps,
  "cyber-lab-goal": goalProps,
  "cyber-lab-settings": settingsProps,
  "lab-embed": embedProps,
});

for (const [tag, props] of Object.entries(HAX_PROPERTIES)) {
  const cls = globalThis.customElements.get(tag);
  if (!cls) continue;
  // the bundled copy, not a URL beside the element that the site doesn't have
  Object.defineProperty(cls, "haxProperties", {
    configurable: true,
    get: () => props,
  });
}

const fresh = (props) => JSON.parse(JSON.stringify(props)) // HAX adds its defaults to what it is given
const known = (tag) => {
  const s = globalThis.HaxStore && globalThis.HaxStore.instance
  return !!(s && s.elementList && s.elementList[tag])
}

// The editor is already up (this file loaded late): hand the schemas to it.
function registerNow() {
  const H = globalThis.HaxStore
  if (!(H && H.instance && H.instance.ready && typeof H.requestAvailability === "function")) return false
  const store = H.requestAvailability()
  for (const [tag, props] of Object.entries(HAX_PROPERTIES)) if (!known(tag)) store.setHaxProperties(fresh(props), tag)
  return true
}

// The editor starts later. HAX fires hax-store-ready just before it sets
// ready, so answer it the way HAXWiring's own slow path does: with a
// hax-register-properties event, which the store takes before ready is set
// (hax-store.js _haxStoreRegisterProperties).
function onReady() {
  for (const [tag, props] of Object.entries(HAX_PROPERTIES)) {
    if (known(tag)) continue
    globalThis.dispatchEvent(new CustomEvent("hax-register-properties", {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { tag, properties: fresh(props) },
    }))
  }
}

if (!registerNow()) globalThis.addEventListener("hax-store-ready", onReady)
