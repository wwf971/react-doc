import { observer } from 'mobx-react-lite';
import { CARD_SHEET_SWITCH_NOTE_DEFAULT } from './CardSheetSwitchData.js';
import './CardSheet.css';
import './CardSheetSwitch.css';

// the sheet switcher (CardSheetSwitchData.js says what it holds): a workbook's file, as the sheet card's window bar
// shows it, then its sheets one under another, the one shown marked. A sheet with a link opens it on a click (the
// canvas reads data-switch-link, as for a cell of a sheet leading to another); one without is greyed and says why
export const CardSheetSwitch = observer(function CardSheetSwitch({ node, nodeId }) {
	const { data } = node;
	return (
		<div data-node-id={nodeId} className="doc-card-sheet-switch" style={data.accent ? { '--doc-card-sheet-accent': data.accent } : undefined}>
			{data.title ? <div className="doc-card-sheet-switch-title">{data.title}</div> : null}
			<div className="doc-card-sheet-bar">
				<span className="doc-card-sheet-app" aria-hidden="true">X</span>
				<span className="doc-card-sheet-file">{data.fileName}</span>
			</div>
			<ol className="doc-card-sheet-switch-list">
				{(data.sheetList ?? []).map((sheet) => {
					const isActive = sheet.name === data.sheetActive;
					const className = `doc-card-sheet-switch-sheet${isActive ? ' is-active' : ''}${sheet.link ? ' is-link' : ' is-off'}`;
					return (
						<li key={sheet.name} className={className} title={sheet.link ? sheet.note : (sheet.note || CARD_SHEET_SWITCH_NOTE_DEFAULT)}
							aria-current={isActive ? 'page' : undefined} {...(sheet.link && !isActive ? { 'data-switch-link': sheet.link } : {})}>
							{sheet.name}
						</li>
					);
				})}
			</ol>
		</div>
	);
});
