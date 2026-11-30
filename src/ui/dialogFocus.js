const FOCUSABLE = 'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

// Keep keyboard and assistive focus in a modal without changing its layout.
// Restore existing inert attributes exactly, including nested overlay state.
export function containDialogFocus(dialog, { initialFocus, restoreFocus } = {}) {
  if (!dialog) return () => {};
  const doc = dialog.ownerDocument;
  const win = doc.defaultView;
  const previous = doc.activeElement;
  const isolated = [];
  let branch = dialog;
  while (branch?.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling === branch || /^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) continue;
      isolated.push([sibling, sibling.getAttribute('inert')]);
      sibling.setAttribute('inert', '');
    }
    if (branch.parentElement === doc.body) break;
    branch = branch.parentElement;
  }
  const focusable = () => [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => {
    if (el.tabIndex < 0 || el.closest('[hidden],[inert]')) return false;
    for (let node = el; node && node !== dialog.parentElement; node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  });
  const first = () => initialFocus?.isConnected && dialog.contains(initialFocus)
    ? initialFocus : focusable()[0] || dialog;
  const focusInside = () => first()?.focus?.({ preventScroll: true });
  const onFocus = (event) => {
    if (!dialog.contains(event.target)) focusInside();
  };
  const onKey = (event) => {
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    const items = focusable();
    const firstItem = items[0] || dialog;
    const lastItem = items.at(-1) || dialog;
    const active = doc.activeElement;
    if (!dialog.contains(active) || active === dialog
      || (event.shiftKey ? active === firstItem : active === lastItem)) {
      event.preventDefault();
      (event.shiftKey ? lastItem : firstItem).focus({ preventScroll: true });
    }
  };
  doc.addEventListener('focusin', onFocus, true);
  doc.addEventListener('keydown', onKey, true);
  focusInside();
  return () => {
    doc.removeEventListener('focusin', onFocus, true);
    doc.removeEventListener('keydown', onKey, true);
    for (const [el, prior] of isolated) {
      if (prior === null) el.removeAttribute('inert');
      else el.setAttribute('inert', prior);
    }
    const target = typeof restoreFocus === 'function' ? restoreFocus() : restoreFocus || previous;
    if (target?.isConnected && !target.closest?.('[inert],[hidden]')) {
      target.focus?.({ preventScroll: true });
    }
  };
}
