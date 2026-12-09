// English chrome for <lab-embed>. The element puts these in `this.t` and the
// i18n manager merges translations over them (locales/lab-embed.<lang>.json).
// Placeholders in braces are filled in by the element, as text.

export const EMBED_STRINGS = Object.freeze({
  frameTitle: 'Lab',
  loading: 'Loading the lab’s description…',
  // the needs panel
  needsIntro: '{name} runs from {host}. Before it loads, here is what it says version {current} needs:',
  needsOtherVersion: 'This page uses version {version}. The lab’s description is for version {current}, so version {version} may need more, and this page always asks before loading it.',
  needsNetworkSelf: 'Network: only its own site.',
  needsNetworkOthers: 'Network: its own site, and {others}.',
  needsNetworkUnknown: 'Network: it does not say.',
  needsLocalAI: 'An AI app on this computer, such as Ollama: yes. This page lets it try.',
  needsCamera: 'Camera: yes. This page does not give embedded labs the camera, so open the lab in a new tab to use it.',
  needsNothingElse: 'No AI app on this computer, and no camera.',
  needsUnknown: '{name} runs from {host}. It does not say what it needs.',
  needsClaim: 'The lab says this about itself. This page can’t check it.',
  plainIntro: 'This lab is a plain embed from {host}. It has no lab description, so this page can’t say what it needs, and the lab can’t send this page your work.',
  plainFallback: 'The lab’s description was not used ({reason}), so it is shown as a plain embed from {host}. This page can’t say what it needs, and the lab can’t send this page your work.',
  start: 'Start the lab',
  open: 'Open the lab in a new tab',
  // after Start
  connected: 'Connected to {name}.',
  notConnected: 'The lab is loading. It has not connected to this page yet.',
  plainLoaded: 'Plain embed: this lab does not talk to this page.',
  noProtocol: 'This lab does not speak the lab protocol this page knows, so it is shown as a plain embed.',
  versionNote: 'This lab does not offer version {version}, so its current version is used.',
  // what the lab reports about itself (shown, never counted)
  outcomesHeading: 'What the lab reports',
  outcomesClaim: 'The lab reports this about itself. It is shown here, not counted or recorded.',
  resultMet: 'Met',
  resultPartly: 'Partly',
  resultNotYet: 'Not yet',
  // problems
  'error-no-lab': 'No lab is set. Add the lab’s description address, or its plain address, in this block’s settings.',
  'error-bad-url': 'The lab’s address is not a secure web address, so it is not loaded.',
  'error-same-origin': 'The lab is on this site’s own address, where it could not be kept apart from your page. It is not loaded. Host it on a lab address.',
  'error-manifest-url': 'The lab’s description address must end in /.well-known/hax-lab.json.',
  'error-manifest-fetch': 'The lab’s description could not be loaded. Check your connection, or try again later.',
  'error-manifest-invalid': 'The lab’s description is not valid, so the lab is not loaded.',
  'error-version': 'The lab version asked for is not valid, so the lab is not loaded.',
  'error-lab-needed': 'The lab’s description lists more than one lab. Set which one in this block’s settings.',
  'error-lab-unknown': 'The lab’s description does not list the lab this block asks for, so it is not loaded.',
  // shown to authors while editing
  editing: 'The lab loads here for learners: {where}.',
  editingNone: 'No lab is set. Add the lab’s description address in this block’s settings.',
})

/** Short reasons for plainFallback. */
export const REASONS = Object.freeze({
  'bad-url': 'its address is not a secure web address',
  'same-origin': 'it is on this site’s own address',
  'manifest-url': 'its address does not end in /.well-known/hax-lab.json',
  'manifest-fetch': 'it could not be loaded',
  'manifest-invalid': 'it is not valid',
  version: 'the version asked for is not valid',
  'lab-needed': 'it lists more than one lab and this block does not say which',
  'lab-unknown': 'it does not list the lab this block asks for',
})

/** Fill {name} placeholders. Values are shown as text. */
export function fill(s, values = {}) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(values, k) ? String(values[k]) : m))
}

/** An origin as a person reads it: the host, with the port when there is one. */
export function hostOf(origin) {
  try {
    return new URL(origin).host
  } catch {
    return String(origin)
  }
}
