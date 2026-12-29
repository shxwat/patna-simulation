// Keeps Tab inside an open dialog. The HUD buttons sit behind the pause menu, garage and map, and Safari's
// default Tab order leaves buttons out, so the next control is chosen here instead of by the browser.
export function trapFocus(root, isOpen) {
  addEventListener('keydown', (event) => {
    if (event.code !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || !isOpen()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const items = [...root.querySelectorAll('button, input, select, textarea, a[href]')].filter((item) => !item.disabled && item.getClientRects().length);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement), step = event.shiftKey ? -1 : 1;
    items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length].focus();
  }, true);
}
