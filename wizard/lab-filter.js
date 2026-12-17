// "Nothing to install" for a lab picker (both Kits). A lab row carries
// data-connection (page, window or program, from lab.yaml); with the filter
// on, the program labs are hidden. The status line is a polite live region,
// so a screen reader hears how many labs are shown when the filter changes.
// A hidden lab that is ticked stays ticked, and the status says so. A group
// of rows ([data-lab-group], with its heading) is hidden when all its labs are.

/**
 * @param {HTMLElement} list the element holding the lab rows
 * @param {boolean} on whether to show only labs with nothing to install
 * @param {HTMLElement} status where to say what is shown
 */
export function applyInstallFilter(list, on, status) {
  const rows = [...list.querySelectorAll('[data-connection]')]
  let shown = 0
  let hiddenChosen = 0
  for (const row of rows) {
    const hide = on && row.dataset.connection === 'program'
    row.hidden = hide
    if (!hide) shown++
    else if (row.querySelector('input:checked')) hiddenChosen++
  }
  for (const g of list.querySelectorAll('[data-lab-group]')) {
    const inGroup = [...g.querySelectorAll('[data-connection]')]
    g.hidden = inGroup.length > 0 && inGroup.every((r) => r.hidden)
  }
  const labs = (n) => `${n} lab${n === 1 ? '' : 's'}`
  const text = on
    ? `Showing ${shown} of ${labs(rows.length)}: only those with nothing to install.${hiddenChosen ? ` ${labs(hiddenChosen)} you chose ${hiddenChosen === 1 ? 'is' : 'are'} hidden, and still chosen.` : ''}`
    : `Showing all ${labs(rows.length)}.`
  if (status.textContent !== text) status.textContent = text
}
