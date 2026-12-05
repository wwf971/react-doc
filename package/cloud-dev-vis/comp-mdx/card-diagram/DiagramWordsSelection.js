// The words of a card being read may be selected and copied (doc-vis-words-read, a table's rows: user-select text,
// and nopan, so a drag on them selects). Everywhere else a press pans the canvas, and the pan (d3-zoom) takes the
// press from the browser (it prevents its default), so a click beside the words never let go of what was selected
// there. A press on what cannot be selected lets go of a selection made inside the canvas, as a click on a page does.
// Given to the canvas's wrapper as onPointerDownCapture.

function isSelectable(element, root) {
	if (element.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
	for (let current = element; current && current !== root; current = current.parentElement) {
		const value = getComputedStyle(current).userSelect || getComputedStyle(current).webkitUserSelect;
		if (value === 'text' || value === 'all' || value === 'contain') return true;
		if (value === 'none') return false;
	}
	return false;
}

export function wordsSelectionReleaseOnPress(event) {
	if (event.button !== 0) return;
	const selection = window.getSelection?.();
	if (!selection || selection.isCollapsed || !selection.anchorNode) return;
	const root = event.currentTarget;
	if (!root.contains(selection.anchorNode)) return;
	if (event.target instanceof Element && isSelectable(event.target, root)) return;
	selection.removeAllRanges();
}
