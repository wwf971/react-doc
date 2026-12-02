import { useContext, useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, RotateCw } from '../../../../main/frontend/UICommon.js';
import { CellValue } from '../../../../main/comp-doc/cell/CellValue.jsx';
import { OaCardAddFloat, OaCardEntryList, useOaCardWorked } from '../oa-card/OaCard.jsx';
import { OaCardLayerContext } from '../oa-card/oa-card-layer.js';
import { BANK_CARD_KIND, bankCardBrandOfCard, bankCardDigitsOf, bankCardExpiryText, bankCardFinishOf, bankCardNumberFormat } from './BankCardData.js';
import { BankCardChip, BankCardContactless, BankCardLogo } from './BankCardLogo.jsx';
import './BankCardFace.css';

// The bank card in hand (doc/sealed.md#seen-as-a-card): the view `card` of SealedBankCard (view=card on
// the marker of its block). The card's own proportions (ID-1, 85.60 × 53.98 mm) and its color (its own,
// else its network's), everything sized by the width it is drawn at (container units: a card of a
// diagram is a small card, a block of a document a card in hand):
//
//   front   the issuer (its title) at the top left; the chip and the sign of paying by touch; the number
//           in its groups, in the embossed face of a card (Share Tech Mono, bundled: font/OFL.txt); VALID
//           THRU and the expiry; the name on the card; the logo of its network at the bottom right
//   back    the magnetic stripe; the signature strip with the security code printed at its end; what else
//           it holds (its notes, its entries of its own) as the small print under it
//
// The seal is the layer's (OaCardLayerContext, seal/OaSealedCard.jsx): its pill at the top right; locked,
// the number is dots but the last digits it keeps in the clear, and the line of the seal (Unlock) stands
// over the lower part of the card. Open, the number and the code are masked until their eye shows them,
// copied by their buttons; a click on the card elsewhere turns it over.
//
// Edited (OaCardEdit.jsx gives valueRender, the card is the Render of its edit mode Fields), every value is
// typed where it stands: the issuer, the number, the name; the expiry chosen in its picker; the network at
// its logo (edit.tile); the security code and the small print on the back, which the card turns to while
// one of them is open. Nothing moves as the mode opens: the card is the same card.

const FRONT_ID_SET = new Set(['title', 'number', 'expiry', 'holder']);

function FaceCopy({ text, label }) {
	const [isCopied, isCopiedSet] = useState(false);
	return (
		<button type="button" className="oa-bank-face-tool nodrag nopan" title={label} aria-label={label}
			onClick={async (event) => {
				event.stopPropagation();
				try {
					await navigator.clipboard.writeText(text);
					isCopiedSet(true);
					setTimeout(() => isCopiedSet(false), 1200);
				} catch {
					// no clipboard: the value is shown by its eye, to be read
				}
			}}>
			{isCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
		</button>
	);
}

function FaceEye({ isRevealed, label, onToggle }) {
	return (
		<button type="button" className="oa-bank-face-tool nodrag nopan" aria-pressed={isRevealed} title={isRevealed ? `Hide the ${label}` : `Show the ${label}`} aria-label={isRevealed ? `Hide the ${label}` : `Show the ${label}`}
			onClick={(event) => { event.stopPropagation(); onToggle(); }}>
			{isRevealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
		</button>
	);
}

// the number as a card prints it: its groups, dots for what is masked (all but the last four digits)
function numberFaceText(digits, brand, isRevealed) {
	const formatted = bankCardNumberFormat(digits, brand);
	if (isRevealed) return formatted;
	return formatted.replace(/\d(?=(?:\s*\d){4})/g, '•');
}

export function BankCardFace({ kind = BANK_CARD_KIND, card, valueRender = null, cellText = null, preference, isEditing = false, edit = null }) {
	const layer = useContext(OaCardLayerContext);
	const cardRef = useRef(null);
	const worked = useOaCardWorked(Boolean(edit?.add));
	const [side, sideSet] = useState('front');
	const sealState = layer?.sealState ?? 'open';
	const isOpen = sealState === 'open';
	const brand = bankCardBrandOfCard(card);
	const finish = bankCardFinishOf(card);
	const isRevealedOf = (id) => layer?.secret?.isRevealed(id) === true;
	const toggleOf = (id) => () => layer?.secret?.toggle(id);
	// edited: the side holding the value open (the security code, the small print: the back)
	const open = isEditing ? edit?.openOf?.() ?? null : null;
	const sideOpen = open?.fieldId === 'securityCode' || open?.fieldId === 'description' || open?.isEntry ? 'back' : FRONT_ID_SET.has(open?.fieldId) ? 'front' : '';
	useEffect(() => { if (sideOpen && sideOpen !== side) sideSet(sideOpen); }, [sideOpen, side]);
	// a card locked shows its front
	useEffect(() => { if (!isOpen && side !== 'front' && !isEditing) sideSet('front'); }, [isOpen, side, isEditing]);
	const turn = () => sideSet((one) => (one === 'front' ? 'back' : 'front'));
	const digits = bankCardDigitsOf(card.number);
	const numberEnd = layer?.derived?.numberEnd ?? '';
	const placeholder = (text) => <span className="oa-bank-face-placeholder">{text}</span>;

	// what stands where a value goes: its field while edited, else the value as the card prints it
	const valueAt = (id, read) => (isEditing && valueRender && kind.fieldList.some((field) => field.id === id) ? valueRender(id) : read);
	let numberRead;
	if (!isOpen) numberRead = numberEnd ? `•••• •••• •••• ${numberEnd}` : '•••• •••• •••• ••••';
	else if (digits) numberRead = numberFaceText(digits, brand, isRevealedOf('number'));
	else numberRead = placeholder('•••• •••• •••• ••••');
	const expiryRead = isOpen && card.expiry ? bankCardExpiryText(card.expiry) : placeholder(isOpen ? 'MM/YY' : '••/••');
	const holderRead = isOpen && card.holder ? card.holder : placeholder(isOpen ? '' : '•••••• ••••••');
	const codeRead = card.securityCode ? (isRevealedOf('securityCode') ? card.securityCode : '•'.repeat(card.securityCode.length)) : placeholder('•••');
	// the small print: what else it holds (its entries of its own, its notes)
	const printKind = { ...kind, fieldList: kind.fieldList.filter((field) => !FRONT_ID_SET.has(field.id) && field.id !== 'securityCode' && field.kind !== 'choice' && field.id !== 'description') };
	const printCard = { ...card, entryList: (card.entryList ?? []).filter((entry) => !entry.fieldId) };
	const isPrinted = printCard.entryList.length > 0 || Boolean(card.description) || isEditing;
	const logo = <BankCardLogo brandId={brand?.id ?? ''} />;
	const cardClick = (event) => {
		if (event.target.closest?.('button, a, input, [contenteditable="true"], .oa-card-value, .doc-edit-popup')) return;
		if (layer?.onCardClick) layer.onCardClick(event);
		else if (isOpen && !isEditing) turn();
	};

	return (
		<div className="oa-bank-face-frame not-prose">
			<div ref={cardRef} className="oa-card oa-bank-face" data-finish={finish.id} data-light={finish.isLight ? '' : undefined} data-side={side} data-editing={isEditing ? '' : undefined}
				data-seal={sealState} role="group" aria-label={`${card.title || kind.titleDefault}: a ${brand?.label ?? 'bank'} card${side === 'back' ? ', its back' : ''}`}
				onClick={cardClick} {...worked.handlers}>
				<div className="oa-bank-face-turn">
					<div className="oa-bank-face-side is-front" aria-hidden={side !== 'front'}>
						<div className="oa-bank-face-sheen" aria-hidden="true" />
						<div className="oa-bank-face-issuer">{valueAt('title', card.title || placeholder(kind.titleDefault))}</div>
						<div className="oa-bank-face-corner">
							{layer?.statusMore ?? null}
							{isOpen && !isEditing && digits ? (
								<>
									<FaceEye isRevealed={isRevealedOf('number')} label="number" onToggle={toggleOf('number')} />
									<FaceCopy text={digits} label="Copy the number" />
								</>
							) : null}
							{isOpen ? (
								<button type="button" className="oa-bank-face-tool nodrag nopan" title="Turn the card over: its security code, its small print" aria-label="Turn the card over" onClick={(event) => { event.stopPropagation(); turn(); }}>
									<RotateCw aria-hidden="true" />
								</button>
							) : null}
						</div>
						<span className="oa-bank-face-chip"><BankCardChip /></span>
						<span className="oa-bank-face-wave"><BankCardContactless /></span>
						<div className="oa-bank-face-number oa-bank-face-emboss">{isOpen ? valueAt('number', numberRead) : numberRead}</div>
						<div className="oa-bank-face-valid">
							<span className="oa-bank-face-valid-label" aria-hidden="true">VALID<br />THRU</span>
							<span className="oa-bank-face-expiry oa-bank-face-emboss">{isOpen ? valueAt('expiry', expiryRead) : expiryRead}</span>
						</div>
						<div className="oa-bank-face-holder oa-bank-face-emboss">{isOpen ? valueAt('holder', holderRead) : holderRead}</div>
						{edit?.tile ? (
							<button type="button" className="oa-bank-face-logo is-button nodrag nopan" title={edit.tile.title} aria-label={edit.tile.title} aria-haspopup="menu"
								aria-expanded={edit.tile.isOpen === true} onClick={(event) => { event.stopPropagation(); edit.tile.open(event); }}>
								{brand ? logo : <span className="oa-bank-face-logo-none">Card type</span>}
							</button>
						) : <span className="oa-bank-face-logo">{logo}</span>}
						{!isOpen && layer?.bodyMore ? <div className="oa-bank-face-veil">{layer.bodyMore}</div> : null}
					</div>
					<div className="oa-bank-face-side is-back" aria-hidden={side !== 'back'}>
						<div className="oa-bank-face-stripe" aria-hidden="true" />
						<div className="oa-bank-face-signature">
							<span className="oa-bank-face-signature-strip" aria-hidden="true" />
							<span className="oa-bank-face-code">
								<span className="oa-bank-face-code-label">{kind.fieldList.find((field) => field.id === 'securityCode')?.labelOf?.(card) ?? 'Security code'}</span>
								<span className="oa-bank-face-code-value">{isOpen ? valueAt('securityCode', codeRead) : '•••'}</span>
							</span>
						</div>
						<div className="oa-bank-face-corner is-back">
							{isOpen && !isEditing && card.securityCode ? (
								<>
									<FaceEye isRevealed={isRevealedOf('securityCode')} label="security code" onToggle={toggleOf('securityCode')} />
									<FaceCopy text={card.securityCode} label="Copy the security code" />
								</>
							) : null}
							<button type="button" className="oa-bank-face-tool nodrag nopan" title="Turn the card over: its front" aria-label="Turn the card over" onClick={(event) => { event.stopPropagation(); turn(); }}>
								<RotateCw aria-hidden="true" />
							</button>
						</div>
						{isOpen && isPrinted ? (
							<div className="oa-bank-face-print">
								<OaCardEntryList kind={printKind} card={printCard} preference={preference} isShown={() => true}
									valueRender={null} entry={isEditing && edit?.entry ? { keyRender: edit.entry.keyRender, valueRender: edit.entry.valueRender, rowPropsOf: edit.entry.rowPropsOf, dropIndex: null } : null} />
								{isEditing && valueRender ? <div className="oa-bank-face-notes">{valueRender('description')}</div>
									: card.description ? <div className="oa-bank-face-notes">{cellText ? <CellValue cell={cellText} text={card.description} /> : card.description}</div> : null}
							</div>
						) : null}
						<span className="oa-bank-face-issuer-small">{card.title || kind.titleDefault}</span>
						<span className="oa-bank-face-logo is-small">{logo}</span>
					</div>
				</div>
				<OaCardAddFloat cardRef={cardRef} edit={edit} worked={worked} />
			</div>
		</div>
	);
}
