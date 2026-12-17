// Read a lab's files without following links. A link in catalog/ could pull
// a file from outside the repository into src/data (which CI prints when it
// is out of step), so every folder from catalog/ down, and the file itself,
// must be a plain folder or file. Used by build-catalog and check:lab.
// Parse errors never echo the file's text.

import fs from 'node:fs'
import path from 'node:path'

/**
 * Why a path under root is not a plain file (or folder), or ''. Each part
 * from root down is checked with lstat, so a linked lab folder fails too.
 * @param {string} root the repository
 * @param {string} abs the path to check, under root
 * @param {'file'|'dir'} [kind]
 */
export function plainProblem(root, abs, kind = 'file') {
  const rel = path.relative(root, abs)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return `${abs} is outside the repository`
  const parts = rel.split(path.sep)
  let at = root
  for (let i = 0; i < parts.length; i++) {
    at = path.join(at, parts[i])
    let st
    try {
      st = fs.lstatSync(at)
    } catch {
      return `${parts.slice(0, i + 1).join('/')} is missing`
    }
    const shown = parts.slice(0, i + 1).join('/')
    if (st.isSymbolicLink()) return `${shown} is a link. Put the ${i === parts.length - 1 ? 'file' : 'folder'} itself there, not a link to it`
    const last = i === parts.length - 1
    if (!last && !st.isDirectory()) return `${shown} is not a folder`
    if (last && kind === 'file' && !st.isFile()) return `${shown} is not a plain file`
    if (last && kind === 'dir' && !st.isDirectory()) return `${shown} is not a folder`
  }
  return ''
}

/** A plain file's text; throws an Error saying why when it is not one. */
export function readPlain(root, abs) {
  const why = plainProblem(root, abs)
  if (why) throw new Error(why)
  return fs.readFileSync(abs, 'utf8')
}

/** Parse JSON; a failure says where, never what the file holds. */
export function parseJson(text) {
  try {
    return { value: JSON.parse(text), problem: '' }
  } catch (e) {
    const m = /position (\d+)/.exec(String(e && e.message))
    let where = ''
    if (m) {
      const before = text.slice(0, Number(m[1]))
      where = ` near line ${before.split('\n').length}`
    }
    return { value: undefined, problem: `is not valid JSON${where}` }
  }
}
