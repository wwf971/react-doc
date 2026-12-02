import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, LoaderCircle, Lock, RefreshCw } from '../../../../main/frontend/UICommon.js';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { useEditOutsidePointer } from '../../../../main/comp-doc/edit/use-edit-outside-pointer.js';
import { oaSealPassphraseGenerate, oaSealPassphraseProblem, oaSealPassphraseStrength } from './oa-seal.js';

// What a sealed card asks of the reader, at the card (doc/sealed.md#its-passphrase): a small form under
// its seal pill, in the top layer, at the size of the screen whatever holds the card.
//
//   open     its passphrase: the card opens (a wrong one is said so, nothing else happens)
//   set      a passphrase for a card with none: typed twice, its strength shown, or drawn (Generate); a
//            passphrase too easy to guess is refused, with why
//   change   its current passphrase, then a new one, typed twice: the card is sealed again with the new
//            one (its values unchanged)
//
// The passphrase is never kept: it goes to the key derivation and is dropped (the page remembers the
// last ones given while it is open, in its memory: oa-seal-session.js).
//
//   mode, anchorRef, name (what the card is called), onSubmit({ passphrase, passphraseNew }) ->
//   Promise<{ code, message }>, onClose()
const TITLE_BY_MODE = { open: 'Unlock', set: 'Seal', change: 'Change the passphrase' };

export function OaSealPrompt({ mode, anchorRef, name, onSubmit, onClose }) {
	const rootRef = useRef(null);
	const firstRef = useRef(null);
	const [now, nowSet] = useState('');
	const [next, nextSet] = useState('');
	const [again, againSet] = useState('');
	const [isShown, isShownSet] = useState(false);
	const [run, runSet] = useState({ isBusy: false, message: '' });
	const [isCopied, isCopiedSet] = useState(false);
	const isNew = mode === 'set' || mode === 'change';
	useEditOutsidePointer(rootRef, !run.isBusy, onClose);
	useEffect(() => { firstRef.current?.focus(); }, []);
	useEffect(() => {
		const keyDown = (event) => {
			if (event.key !== 'Escape' || event.target?.closest?.('.doc-edit-popup:not(.oa-seal-prompt)')) return;
			event.stopPropagation();
			event.preventDefault();
			onClose();
		};
		document.addEventListener('keydown', keyDown, true);
		return () => document.removeEventListener('keydown', keyDown, true);
	}, [onClose]);
	const strength = isNew ? oaSealPassphraseStrength(next) : null;
	// why the button is greyed out: said under it, and as its title
	const reason = mode === 'open'
		? (!now ? 'Type its passphrase.' : '')
		: mode === 'change' && !now ? 'Type its current passphrase.'
			: oaSealPassphraseProblem(next) || (again !== next ? 'The two new passphrases differ.' : '') || (mode === 'change' && next === now ? 'The new passphrase is the current one.' : '');
	const submit = async () => {
		if (reason || run.isBusy) return;
		runSet({ isBusy: true, message: '' });
		const result = await onSubmit(mode === 'open' ? { passphrase: now } : mode === 'set' ? { passphrase: next } : { passphrase: now, passphraseNew: next });
		if (result.code === 0) onClose();
		else runSet({ isBusy: false, message: result.message });
	};
	const generate = () => {
		const drawn = oaSealPassphraseGenerate();
		nextSet(drawn);
		againSet(drawn);
		isShownSet(true);
		isCopiedSet(false);
	};
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(next);
			isCopiedSet(true);
		} catch {
			// no clipboard: the passphrase is shown, to be written down
		}
	};
	const field = (label, value, valueSet, { ref = null, autoComplete = 'off' } = {}) => (
		<label className="oa-seal-field">
			<span className="oa-seal-label">{label}</span>
			<input ref={ref} className="oa-seal-input" type={isShown ? 'text' : 'password'} value={value} autoComplete={autoComplete} spellCheck={false}
				disabled={run.isBusy} onChange={(event) => { valueSet(event.target.value); runSet((before) => ({ ...before, message: '' })); }}
				onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void submit(); } }} />
		</label>
	);
	return (
		<AnchoredPopover anchorRef={anchorRef} isTracked isShownFirst className="oa-seal-prompt doc-edit-popup nodrag nopan">
			<div ref={rootRef} className="oa-seal-prompt-body" role="dialog" aria-label={`${TITLE_BY_MODE[mode]}: ${name}`}>
				<div className="oa-seal-prompt-head">
					<Lock aria-hidden="true" />
					<strong>{TITLE_BY_MODE[mode]}</strong>
					<span className="oa-seal-prompt-name">{name}</span>
				</div>
				{mode === 'set' ? <p className="oa-seal-note">What the card holds is encrypted in this page with a key made from the passphrase. Nobody opens it without the passphrase, and it cannot be recovered: keep it somewhere safe.</p> : null}
				{mode === 'open' ? field('Passphrase', now, nowSet, { ref: firstRef, autoComplete: 'current-password' }) : null}
				{mode === 'change' ? field('Current passphrase', now, nowSet, { ref: firstRef, autoComplete: 'current-password' }) : null}
				{isNew ? (
					<>
						{field(mode === 'change' ? 'New passphrase' : 'Passphrase', next, nextSet, { ref: mode === 'set' ? firstRef : null, autoComplete: 'new-password' })}
						{field('Again', again, againSet, { autoComplete: 'new-password' })}
						<div className="oa-seal-strength" data-level={next ? strength.level : undefined}>
							<span className="oa-seal-strength-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (strength.bits / 100) * 100)}%` }} /></span>
							<span className="oa-seal-strength-text">{next ? `${strength.text}, about ${strength.bits} bits` : 'At least 40 bits: a few words, or the one drawn'}</span>
						</div>
					</>
				) : null}
				{run.message ? <div className="oa-seal-message" role="alert">{run.message}</div> : null}
				<div className="oa-seal-prompt-foot">
					<button type="button" className="doc-button-icon" aria-pressed={isShown} title={isShown ? 'Hide what is typed' : 'Show what is typed'} aria-label={isShown ? 'Hide what is typed' : 'Show what is typed'}
						onClick={() => isShownSet(!isShown)}>{isShown ? <EyeOff size={14} /> : <Eye size={14} />}</button>
					{isNew ? <button type="button" className="doc-button" disabled={run.isBusy} title="Draw a passphrase: six groups of four letters and digits, about 118 bits" onClick={generate}><RefreshCw size={13} aria-hidden="true" />Generate</button> : null}
					{isNew && next && isShown ? <button type="button" className="doc-button" onClick={() => void copy()} title="Copy the passphrase, to keep it somewhere safe">{isCopied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}Copy</button> : null}
					<span className="oa-seal-gap" />
					<button type="button" className="doc-button" disabled={run.isBusy} onClick={onClose}>Cancel</button>
					<button type="button" className="doc-button" data-primary="" disabled={Boolean(reason) || run.isBusy} title={reason || undefined} onClick={() => void submit()}>
						{run.isBusy ? <LoaderCircle size={13} className="doc-spin" aria-hidden="true" /> : null}{TITLE_BY_MODE[mode] === 'Change the passphrase' ? 'Change it' : TITLE_BY_MODE[mode]}
					</button>
				</div>
				{reason && (next || now) ? <div className="oa-seal-reason">{reason}</div> : null}
			</div>
		</AnchoredPopover>
	);
}
