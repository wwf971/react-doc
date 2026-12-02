import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from '../../../../main/frontend/UICommon.js';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { useEditOutsidePointer } from '../../../../main/comp-doc/edit/use-edit-outside-pointer.js';
import './OaTimePicker.css';

// The picker of a month (a field of kind month: the expiry of a bank card), chosen, never typed: its year
// stepped, its month one of twelve. A click on a month keeps it and closes; Escape or a pointer elsewhere
// leaves it as it was; Remove takes it away. It floats under the value it sets, in the top layer, at the
// size of the screen (the frame of the time picker, OaTimePicker.css).
//
//   anchorRef   what it floats under
//   value       the month as kept, YYYY-MM ('' none yet: the picker opens on this year)
//   onSave(value | ''), onClose()
const MONTH_SHORT_LIST = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (value) => String(value).padStart(2, '0');

export function OaMonthPicker({ anchorRef, value = '', label = 'Month', onSave, onClose }) {
	const rootRef = useRef(null);
	const kept = /^\d{4}-\d{2}$/.test(value) ? value : '';
	const [year, yearSet] = useState(() => (kept ? Number(kept.slice(0, 4)) : new Date().getFullYear()));
	useEditOutsidePointer(rootRef, true, onClose);
	useEffect(() => {
		const keyDown = (event) => {
			if (event.key !== 'Escape' || event.target?.closest?.('.doc-edit-popup:not(.oa-month-picker)')) return;
			event.stopPropagation();
			event.preventDefault();
			onClose();
		};
		document.addEventListener('keydown', keyDown, true);
		return () => document.removeEventListener('keydown', keyDown, true);
	}, [onClose]);
	const choose = (month) => {
		const next = `${year}-${pad(month)}`;
		if (next !== kept) onSave(next);
		onClose();
	};
	return (
		<AnchoredPopover anchorRef={anchorRef} isTracked className="oa-time-picker oa-month-picker doc-edit-popup nodrag nopan">
			<div ref={rootRef} className="oa-time-picker-body" role="dialog" aria-label={`Choose the ${label.toLowerCase()}`}>
				<span className="oa-time-year">
					<button type="button" className="doc-button-icon" aria-label="The year before" onClick={() => yearSet(year - 1)}><ChevronLeft size={14} /></button>
					<strong>{year}</strong>
					<button type="button" className="doc-button-icon" aria-label="The year after" onClick={() => yearSet(year + 1)}><ChevronRight size={14} /></button>
				</span>
				<span className="oa-time-month-grid">
					{MONTH_SHORT_LIST.map((short, index) => (
						<button key={short} type="button" className="oa-time-chip oa-month-chip" aria-pressed={kept === `${year}-${pad(index + 1)}`}
							aria-label={`${short} ${year}`} onClick={() => choose(index + 1)}>
							<strong>{pad(index + 1)}</strong><small>{short}</small>
						</button>
					))}
				</span>
				{kept ? (
					<div className="oa-time-picker-foot">
						<span className="oa-time-summary" />
						<button type="button" className="doc-button" data-danger="" onClick={() => { onSave(''); onClose(); }}><Trash2 size={13} aria-hidden="true" />Remove</button>
					</div>
				) : null}
			</div>
		</AnchoredPopover>
	);
}
