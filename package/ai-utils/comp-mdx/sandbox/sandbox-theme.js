// The look of the page a drawing is given (../../doc/README.md#the-frame-a-drawing-runs-in): the
// colors of the page's theme and its face, read where the drawing stands, under names of the frame
// that a model is told of (tool/tool-component.js). The frame is of no origin of the page, so it
// reads nothing of the page itself: it is handed the values.
//
//   drawThemeRead(element)    { varList: [[name, value]], scheme: light | dark }, from the styles
//                             computed for the element (a page without a DOM: the defaults)
//   DRAW_THEME_LIST           each name of the frame, the variable of the page it is read from, and
//                             what it is where the page has none

export const DRAW_THEME_LIST = [
	{ name: '--text', from: '--color-fd-foreground', fallback: '#1f2328' },
	{ name: '--text-muted', from: '--color-fd-muted-foreground', fallback: '#6b7280' },
	{ name: '--line', from: '--color-fd-border', fallback: '#e5e7eb' },
	{ name: '--background', from: '--color-fd-background', fallback: '#ffffff' },
	{ name: '--surface', from: '--color-fd-card', fallback: '#ffffff' },
	{ name: '--surface-muted', from: '--color-fd-muted', fallback: '#f4f4f5' },
	{ name: '--accent', from: '--color-fd-primary', fallback: '#2563eb' },
	{ name: '--accent-text', from: '--color-fd-primary-foreground', fallback: '#ffffff' },
	{ name: '--danger', from: '--color-fd-destructive', fallback: '#dc2626' },
];

// the page's face may be a font the frame cannot load (it reaches no address): what follows it is
// the face of the system
const FONT_REST = 'system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif';

export function drawThemeDefaultGet() {
	return { varList: [...DRAW_THEME_LIST.map((one) => [one.name, one.fallback]), ['--font', FONT_REST], ['--font-size', '14px']], scheme: 'light' };
}

// dark where the page says so: the class or the attribute of its root, else the scheme computed
function schemeOf(element, style) {
	const root = element.ownerDocument?.documentElement;
	if (root?.classList?.contains('dark') || root?.getAttribute?.('data-theme') === 'dark') return 'dark';
	if (root?.classList?.contains('light') || root?.getAttribute?.('data-theme') === 'light') return 'light';
	return String(style.colorScheme ?? '').includes('dark') ? 'dark' : 'light';
}

export function drawThemeRead(element) {
	const view = element?.ownerDocument?.defaultView;
	if (!element || typeof view?.getComputedStyle !== 'function') return drawThemeDefaultGet();
	const style = view.getComputedStyle(element);
	const varList = DRAW_THEME_LIST.map((one) => [one.name, String(style.getPropertyValue(one.from) ?? '').trim() || one.fallback]);
	const font = String(style.fontFamily ?? '').trim();
	varList.push(['--font', font ? `${font}, ${FONT_REST}` : FONT_REST]);
	varList.push(['--font-size', String(style.fontSize ?? '').trim() || '14px']);
	return { varList, scheme: schemeOf(element, style) };
}

// two readings of the look, the same
export function drawThemeSameIs(one, other) {
	if (!one || !other || one.scheme !== other.scheme) return false;
	return JSON.stringify(one.varList) === JSON.stringify(other.varList);
}
