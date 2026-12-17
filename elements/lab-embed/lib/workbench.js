// What the author sees in the Workbench (HAX's editor) before a lab goes on
// a page: the supplier, its labs with their tags and needs, and whether the
// lab this block uses changed since it was approved (the lab spec,
// "Approving a lab"). Pure, so it is tested in Node (test/lab-embed.test.js).
//
//   checkForWorkbench({ supplier, lab, approved }, { pageOrigin, fetchImpl })
//   approvalFor(check, ref)   the attributes to store when the author approves
//
// At pick time the Workbench records the supplier file's SHA-256 and the
// chosen lab's needs and protocol. When they grow, the author approves
// again before the lab loads; removals and narrowing apply without asking.
// This Workbench checks no trust lists, so every supplier is shown as not
// certified, with its origin.

import { DRAFT_0_PATH, SUPPLIER_PATH, approvalOf, labRef, labTags, needsGrowth, needsOfLab, parseApproved, parseLabRef, pickLab, supplierSha256 } from '../../../labs/shared/lab-supplier.js'
import { labUrl, loadSupplier, sizeOf } from './resolve.js'

/** The version 1 file on the same origin as a draft 0 address, or ''. */
function v1Beside(href) {
  try {
    const u = new URL(href)
    return u.pathname === DRAFT_0_PATH ? new URL(SUPPLIER_PATH, u.origin).href : ''
  } catch {
    return ''
  }
}

/**
 * Check the block's lab for the author. A page that names a draft 0 file is
 * offered its origin's version 1 file when that lists the same lab, so the
 * approval stores the new address and the full reference.
 * Returns { ok: false, error } or { ok: true, supplier, moved, identity,
 * origin, sha256, labs, chosen, status, changes, refresh }:
 *   labs     every lab in the file: { id, ref, name, description, tags, cost, needs, protocol, minHeight }
 *   chosen   the reference the block now uses ('' when the file can't say which)
 *   status   'new' (never approved), 'approved', or 'grew' (approve again)
 *   changes  for 'grew': what it now needs more of
 *   refresh  true when it was approved and the file changed without asking
 *            for more: the record is brought up to date without asking
 */
export async function checkForWorkbench({ supplier = '', lab = '', approved = '' } = {}, { pageOrigin = '', fetchImpl = globalThis.fetch, timeoutMs } = {}) {
  const at = labUrl(supplier, { pageOrigin })
  if (!at) return { ok: false, error: supplier ? 'bad-url' : 'no-lab' }
  let loaded = null
  let moved = false
  let ref = typeof lab === 'string' ? lab.trim() : ''
  const beside = v1Beside(at.href)
  if (beside) {
    const v1 = await loadSupplier(beside, { pageOrigin, fetchImpl, timeoutMs })
    if (v1.ok) {
      // a bare id from a draft 0 page names a lab on this origin
      const r = parseLabRef(ref)
      const want = r && !r.machineName ? labRef(v1.checked.identity.machineName, r.id) : ref
      const p = pickLab(v1.checked, want)
      if (p.ok) {
        loaded = v1
        moved = true
        ref = p.ref
      }
    }
  }
  if (!loaded) {
    loaded = await loadSupplier(at.href, { pageOrigin, fetchImpl, timeoutMs })
    if (!loaded.ok) return { ok: false, error: loaded.error }
  }
  const { checked, url } = loaded
  const origin = url.origin
  const sha256 = await supplierSha256(loaded.file)
  const record = parseApproved(typeof approved === 'string' ? approved : '')
  const picked = pickLab(checked, ref)
  const labs = checked.labs.map((l) => {
    const r = labRef(checked.identity.machineName, l.id)
    const n = needsOfLab(l)
    // as resolve.js keeps them, for needsOf and the needs panel
    const needs = { known: n.stated, network: n.network, localAI: n.localAI, camera: n.camera }
    return {
      id: l.id,
      ref: r,
      name: String(l.name).trim().slice(0, 120),
      description: typeof l.description === 'string' ? l.description.trim().slice(0, 500) : '',
      ...labTags(l, origin),
      needs,
      protocol: Array.isArray(l.protocol) && l.protocol.includes(1),
      minHeight: sizeOf(l).minHeight,
    }
  })
  let status = 'new'
  let changes = []
  let refresh = false
  if (picked.ok && record && record.lab === picked.ref) {
    changes = needsGrowth(record.needs, picked.lab, origin)
    if (!record.protocol.includes(1) && Array.isArray(picked.lab.protocol) && picked.lab.protocol.includes(1)) changes.push({ what: 'protocol' })
    status = changes.length ? 'grew' : 'approved'
    refresh = status === 'approved' && (record.sha256 !== sha256 || moved)
  }
  return {
    ok: true,
    supplier: url.href,
    moved,
    identity: {
      name: String(checked.identity.name).trim().slice(0, 60),
      machineName: checked.identity.machineName,
      // where cost levels are explained: an https link the file was checked for
      plans: typeof checked.identity.plans === 'string' ? checked.identity.plans : '',
    },
    origin,
    draft0: checked.draft0 === true,
    sha256,
    labs,
    chosen: picked.ok ? picked.ref : '',
    chosenError: picked.ok ? '' : picked.error,
    status,
    changes,
    refresh,
    // kept for approvalFor; not shown
    _checked: checked,
  }
}

/**
 * What to store when the author approves the lab `ref` from a check: the
 * supplier file's address, the reference, and the approval record (JSON).
 * Returns null when the check doesn't list that lab.
 */
export function approvalFor(check, ref) {
  if (!check || check.ok !== true) return null
  const p = pickLab(check._checked, ref)
  if (!p.ok) return null
  return { supplier: check.supplier, lab: p.ref, approved: JSON.stringify(approvalOf(p.ref, p.lab, check.sha256)) }
}
