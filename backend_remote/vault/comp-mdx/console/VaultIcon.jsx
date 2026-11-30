// The mark of a vault: the door of a vault with the wheel on it. One drawing for the portal of a
// vault service (its icon in the switcher of portals) and for a vault in the console.

// the lines of the mark, in a 24 x 24 box, stroked in the color of the text around it
export const VAULT_ICON_SHAPE_LIST = [
	['rect', { x: 3.5, y: 4, width: 17, height: 15, rx: 2.2 }],
	['circle', { cx: 12, cy: 11.5, r: 3.2 }],
	['path', { d: 'M12 8.3v1.4M12 13.3v1.4M8.8 11.5h1.4M13.8 11.5h1.4M7 19v1.6M17 19v1.6' }],
];

export function VaultIcon({ size = 15 }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			{VAULT_ICON_SHAPE_LIST.map(([Tag, attribute], index) => <Tag key={index} {...attribute} />)}
		</svg>
	);
}
