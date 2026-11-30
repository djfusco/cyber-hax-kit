// Zip a { path: text } map in memory with fflate (MIT). Works the same in the
// browser and in Node. Files go inside one top-level folder, which HAX's
// importer accepts and which unzips tidily for a person who downloads it.

import { strToU8, zipSync } from '../vendor/fflate.js'

/**
 * @param {Record<string, string | Uint8Array>} files
 * @param {string} folder top-level folder name ('' for none)
 * @param {Date} [mtime] modification time stored in the zip
 * @returns {Uint8Array}
 */
export function zipFiles(files, folder = '', mtime = new Date('2026-01-01T00:00:00Z')) {
  const tree = {}
  for (const [p, text] of Object.entries(files)) {
    if (p.startsWith('/') || p.split('/').includes('..')) throw new Error(`unsafe path in zip: ${p}`)
    tree[folder ? `${folder}/${p}` : p] = [typeof text === 'string' ? strToU8(text) : text, { mtime }]
  }
  return zipSync(tree, { level: 6 })
}
