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
  'error-no-lab': 'No lab is set. Add the lab supplier file’s address, or the lab’s plain address, in this lab block’s settings.',
  'error-bad-url': 'The lab’s address is not a secure web address, so it is not loaded.',
  'error-same-origin': 'The lab is on this site’s own address, where it could not be kept apart from your page. It is not loaded. Host it on a lab address.',
  'error-supplier-url': 'The lab supplier file’s address must end in /.well-known/lab-supplier.json.',
  'error-supplier-fetch': 'The lab’s description could not be loaded. Check your connection, or try again later.',
  'error-supplier-invalid': 'The lab’s description is not valid, so the lab is not loaded.',
  'error-version': 'The lab version asked for is not valid, so the lab is not loaded.',
  'error-lab-needed': 'The lab supplier lists more than one lab. Choose one in this lab block while editing the page.',
  'error-lab-unknown': 'The lab supplier does not list the lab this lab block asks for, so it is not loaded.',
  'error-lab-other-supplier': 'This lab block names a lab from another supplier than the file it points to, so it is not loaded.',
  'error-lab-changed': 'This lab changed since the page’s author chose it: it now asks for more than they approved. It is not loaded until they approve it again.',
  // shown to authors while editing (the Workbench)
  editing: 'The lab loads here for learners: {where}.',
  editingNone: 'No lab is set. Add the lab supplier file’s address in this lab block’s settings.',
  wbCheck: 'Check the lab',
  wbChecking: 'Reading the lab supplier file…',
  wbSupplier: 'Labs from {name} ({host}). Not certified: no trust list is checked here, so it is shown with its origin.',
  wbMoved: 'This page names the lab’s older description file. Approving stores the supplier’s current file instead.',
  wbNeedsClaim: 'What each lab needs is its own claim. Nobody can check it.',
  wbChosen: 'This lab block uses this lab.',
  wbApproved: 'Approved. It asks for nothing more than you approved.',
  wbNew: 'Not approved yet. Learners are always asked before it loads, and “start without asking” stays off until you approve it.',
  wbGrew: 'This lab now asks for more than you approved: {changes}. It does not load for learners until you approve it again.',
  wbApprove: 'Approve and use {name}',
  wbApproveAgain: 'Approve {name} again',
  wbApprovedNow: 'Approved {name}. Save the page to keep it.',
  wbPickOne: 'The supplier lists more than one lab. Choose the one this lab block uses.',
  'wbChange-network': 'it connects to {origin}',
  'wbChange-network-unstated': 'it no longer says which sites it connects to',
  'wbChange-localAI': 'it may reach an AI app on this computer',
  'wbChange-camera': 'it wants a camera',
  'wbChange-protocol': 'it now talks to the page (it can report progress)',
  // tags, from what the supplier file declares only
  'tag-progress': 'Reports progress',
  'tag-computer': 'Reaches your computer',
  'tag-camera': 'Asks for a camera',
  'tag-own-origin': 'Own origin only',
  'cost-free': 'Free',
  'cost-free-with-upgrades': 'Free with upgrades',
  'cost-paid': 'Paid',
  'cost-unknown': 'Cost not stated',
})

/** Short reasons for plainFallback. */
export const REASONS = Object.freeze({
  'bad-url': 'its address is not a secure web address',
  'same-origin': 'it is on this site’s own address',
  'supplier-url': 'its address does not end in /.well-known/lab-supplier.json',
  'supplier-fetch': 'it could not be loaded',
  'supplier-invalid': 'it is not valid',
  version: 'the version asked for is not valid',
  'lab-needed': 'it lists more than one lab and this lab block does not say which',
  'lab-unknown': 'it does not list the lab this lab block asks for',
  'lab-other-supplier': 'this lab block names a lab from another supplier',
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
