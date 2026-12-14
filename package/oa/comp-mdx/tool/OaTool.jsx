import { OaCardCopy } from '../oa-card/OaCard.jsx';
import './OaTool.css';

// The look every tool of oa shares (doc/README.md#tools): the surface of a card of oa (OaCard.css), a tile
// with the mark of the tool, Tool over its title, then its sections, one under another. A tool keeps
// nothing in its block: what is typed in it lives as long as the page (the component state of the block).

//   Icon      the mark of the tool;  title: what it does
//   headEnd   what stands at the right of the title (a choice of how the tool is used)
export function OaToolFrame({ Icon, title, headEnd = null, className = '', children }) {
	return (
		<div className={`oa-card oa-tool ${className}`.trim()} data-tone="tool">
			<div className="oa-card-head">
				<span className="oa-card-tile" aria-hidden="true"><Icon /></span>
				<span className="oa-card-main">
					<span className="oa-card-family"><span>Tool</span></span>
					<span className="oa-card-title-row">
						<span className="oa-card-title">{title}</span>
						{headEnd}
					</span>
				</span>
			</div>
			{children}
		</div>
	);
}

// a section of a tool, under a line; its label (optional) over it, what acts on the whole section at the
// right of the label (headEnd: copy all of a result)
export function OaToolSection({ label = '', headEnd = null, className = '', children }) {
	return (
		<div className={`oa-tool-section ${className}`.trim()}>
			{label || headEnd ? (
				<span className="oa-tool-section-head">
					<span className="oa-tool-section-label">{label}</span>
					{headEnd ? <span className="oa-tool-section-end">{headEnd}</span> : null}
				</span>
			) : null}
			{children}
		</div>
	);
}

// a setting of a tool: its label at the left, its control at the right of the row
//   title   what the setting does, or why it cannot be changed now
export function OaToolOption({ label, title = '', children }) {
	return (
		<div className="oa-tool-option" title={title || undefined}>
			<span className="oa-card-entry-key">{label}</span>
			<span className="oa-tool-option-control">{children}</span>
		</div>
	);
}

// a result of a tool: its label at the left, its value at the right of the row, a copy button after it;
// a row with no value keeps its place (a dash, the place of the button), so nothing moves as the input
// changes
//   isMarked   the value is the one the input was read as (a timestamp typed in milliseconds)
export function OaToolResult({ label, value = '', copyText = value, title = '', isMarked = false }) {
	return (
		<div className="oa-card-entry oa-tool-result" data-row="pair" data-marked={isMarked ? '' : undefined}>
			<span className="oa-card-entry-key">{label}</span>
			<span className="oa-card-entry-value">
				<span className="oa-card-code" title={title || undefined}>{value || '—'}</span>
				{value ? <OaCardCopy text={copyText} label={`Copy: ${copyText}`} /> : <span className="oa-card-copy-slot" />}
			</span>
		</div>
	);
}
