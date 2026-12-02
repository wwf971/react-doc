import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { LoaderCircle, Lock, LockOpen, TriangleAlert } from '../../../../main/frontend/UICommon.js';
import { DocMenu, docMenuEntryBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { oaPreferenceGet } from '../time/oa-config.js';
import { OaCardKindRender } from '../oa-card/OaCard.jsx';
import { OaCardEdit } from '../oa-card/OaCardEdit.jsx';
import { OaCardLayerContext } from '../oa-card/oa-card-layer.js';
import { oaCardRead } from '../oa-card/oa-card-data.js';
import { oaSealSession } from './oa-seal-session.js';
import { oaSealedKindClearOf, oaSealedPlainRawBuild, oaSealedSplit, oaSealedStoredBuild, oaSealedStoredRead, oaSealedStoredWithClear } from './oa-sealed-card.js';
import { OaSealPrompt } from './OaSealPrompt.jsx';
import './OaSeal.css';

// The component of a sealed card (doc/sealed.md): a card of the package (OaCardKindRender, OaCardEdit),
// with the seal around it. What the document holds is the clear part and the seal (oa-sealed-card.js);
// what the card layer is given is the whole card while it is open, its clear part while it is locked.
//
//   locked   the card shows what it keeps in the clear (its title, its type, its site, the last digits
//            of a number where it keeps them) and the pill Locked beside its title; a click on the card
//            (or the pill, or Unlock) opens it: with a passphrase given before in this page if one opens
//            it, else its passphrase asked at the card (OaSealPrompt). Edited locked, only what it keeps
//            in the clear is changed; the seal is written back as it was
//   open     every value drawn; a secret masked until its eye shows it, copied by its button. The pill
//            Unlocked: Lock locks every card of the page; Change the passphrase… (edited). Its edit mode is
//            the card's (Fields): every change split again, the sealed text sealed with its key (a new iv),
//            and reported as the yaml the document holds. Nothing sealed is written in the clear, ever
//   new      a card with no passphrase yet (just inserted) asks for one before anything is typed into it
//            (Set a passphrase…): its values are sealed from the first one
//
// The changes go out one after the other (sealing is asynchronous); in place (a card of a diagram, an
// owner writing each change at once), the card draws what was changed until the owner hands it back.
//
// Views (expose.blockViewList: view= on the marker of the block, chosen in the edit card of a card of a
// diagram, or at the mark of the card while it is edited): the first is the default. A view with a Face
// draws the card with it (the bank card in hand), its values edited where the face has them; kindOf(kind):
// the kind it is drawn and edited as (how a face masks a number)
//
//   oaSealedCardCompCreate(kind, markOf, { viewList }) -> { Comp }   markOf(card): the mark of a card
//   ({ Mark, isLogo }); viewList [{ id, label, description, Face?, kindOf? }]
export function oaSealedCardCompCreate(kind, markOf, { viewList = [] } = {}) {
	const kindClear = oaSealedKindClearOf(kind);
	const markDefault = markOf({});
	const viewIdDefault = viewList[0]?.id ?? '';
	// what each view draws, open and locked: stable components, made once
	const drawnByView = new Map((viewList.length ? viewList : [{ id: '' }]).map((view) => {
		const kindView = Object.freeze({ ...(view.kindOf ? view.kindOf(kind) : kind), markOf });
		const kindViewClear = Object.freeze({ ...oaSealedKindClearOf(kindView), markOf });
		const Face = view.Face ?? null;
		const RenderOpen = Face ? (props) => <Face kind={kindView} {...props} /> : (props) => <OaCardKindRender kind={kindView} mark={markDefault} {...props} />;
		const RenderLocked = Face ? (props) => <Face kind={kindViewClear} {...props} /> : (props) => <OaCardKindRender kind={kindViewClear} mark={markDefault} {...props} />;
		return [view.id, { kindView, kindViewClear, RenderOpen, RenderLocked }];
	}));

	const Comp = observer(function OaSealedCard({ data = {}, config = {}, onEvent }) {
		const isEdit = config.isEdit === true;
		const isInPlace = config.edit?.isInPlace === true;
		// the view: chosen while edited (until the owner hands it back), else the one written on the marker
		const [viewDraft, viewDraftSet] = useState(null);
		const viewWritten = viewList.some((view) => view.id === data.view) ? data.view : viewIdDefault;
		useEffect(() => { if (viewDraft !== null && viewDraft === viewWritten) viewDraftSet(null); }, [viewDraft, viewWritten]);
		const viewId = isEdit && viewDraft !== null ? viewDraft : viewWritten;
		const drawn = drawnByView.get(viewId) ?? drawnByView.values().next().value;
		const { kindView, kindViewClear, RenderOpen, RenderLocked } = drawn;
		const preference = oaPreferenceGet(config);
		// the page locks every card when nothing sealed was used for as long as the package's preference says
		useEffect(() => { oaSealSession.lockMinutesSet(Number(preference.SealLockMinutes)); }, [preference.SealLockMinutes]);
		// in a session of a block, the yaml written so far is the component's own until Save
		const [draftRaw, draftRawSet] = useState(() => String(data.raw ?? ''));
		const storedRaw = isEdit && !isInPlace ? draftRaw : String(data.raw ?? '');
		const storedRawRef = useRef(storedRaw);
		storedRawRef.current = storedRaw;
		const stored = useMemo(() => oaSealedStoredRead(kind, storedRaw), [storedRaw]);
		const isOpen = oaSealSession.isOpen(stored.seal);
		const text = isOpen ? oaSealSession.textOf(stored.seal) : undefined;
		const isReady = isOpen && text !== undefined;
		// a change sent in place and not handed back yet: drawn meanwhile
		const [pending, pendingSet] = useState(null);
		useEffect(() => { if (pending && storedRaw !== pending.storedBefore) pendingSet(null); }, [storedRaw, pending]);
		const plainRaw = pending?.plainRaw ?? (isReady ? oaSealedPlainRawBuild(kind, stored.clearRaw, text) : stored.clearRaw);
		const [prompt, promptSet] = useState('');
		const [menu, menuSet] = useState(null);
		const [isOpening, isOpeningSet] = useState(false);
		const [message, messageSet] = useState('');
		const [revealIdList, revealIdListSet] = useState([]);
		useEffect(() => { if (!isReady && revealIdList.length) revealIdListSet([]); }, [isReady, revealIdList.length]);
		const pillRef = useRef(null);
		const chainRef = useRef(Promise.resolve());
		// in a session of a block, the view chosen goes with every change reported after it (a change of
		// the yaml alone is written with the marker saved last)
		const viewPropsRef = useRef(null);
		const cellText = useCell({ config });
		const name = oaCardRead(kindClear, { raw: stored.clearRaw }).title || kind.titleDefault || kind.label;

		// a yaml the document holds, reported (in a session kept as the draft too)
		const report = async (type, payload, storedNext) => {
			storedRawRef.current = storedNext;
			if (isEdit && !isInPlace) draftRawSet(storedNext);
			return onEvent?.(type, { ...payload, ...(viewPropsRef.current && !isInPlace ? { props: viewPropsRef.current } : {}), raw: storedNext });
		};
		// a change of the card layer (its whole yaml, or its clear part while locked): split, sealed, reported
		const changeTake = (type, payload) => {
			const plainNext = String(payload?.raw ?? '');
			if (isInPlace) pendingSet({ plainRaw: plainNext, storedBefore: storedRawRef.current });
			chainRef.current = chainRef.current.then(async () => {
				const storedNow = oaSealedStoredRead(kind, storedRawRef.current);
				let storedNext;
				if (oaSealSession.isOpen(storedNow.seal)) {
					const { clearRaw, sealedText, derivedList } = oaSealedSplit(kind, plainNext);
					const seal = sealedText === oaSealSession.textOf(storedNow.seal) ? storedNow.seal : await oaSealSession.write(storedNow.seal, sealedText);
					storedNext = oaSealedStoredBuild(clearRaw, derivedList, seal);
				} else {
					storedNext = oaSealedStoredWithClear(kind, storedNow, oaSealedSplit(kindClear, plainNext).clearRaw);
				}
				messageSet('');
				await report(type, payload, storedNext);
			}).catch((error) => {
				pendingSet(null);
				messageSet(`Not kept: ${String(error?.message ?? error)}`);
			});
			return chainRef.current;
		};
		const onEventInner = (type, payload) => (type === 'editDraftChange' || type === 'editSubmitRequest' ? changeTake(type, payload) : onEvent?.(type, payload));

		// opened while edited, what it derives in the clear (the last digits) written if it differs
		useEffect(() => {
			if (!isEdit || !isReady || !kind.sealDerive) return;
			const { derivedList } = oaSealedSplit(kind, plainRaw);
			const isDiffering = derivedList.some(([key, value]) => String(stored.derived[key] ?? '') !== String(value ?? ''));
			if (isDiffering) void changeTake('editDraftChange', { raw: plainRaw });
		// eslint-disable-next-line react-hooks/exhaustive-deps
		}, [isEdit, isReady, stored]);

		// opening: with a passphrase given before in this page, else its passphrase asked at the card
		const unlock = async () => {
			if (isOpening) return;
			if (!stored.seal) {
				if (stored.isSealed) messageSet(`It cannot be opened here: ${stored.sealProblem}.`);
				else if (isEdit) promptSet('set');
				return;
			}
			isOpeningSet(true);
			const isOpened = await oaSealSession.openKnown(stored.seal);
			isOpeningSet(false);
			if (!isOpened) promptSet('open');
		};
		const submit = async ({ passphrase, passphraseNew }) => {
			if (prompt === 'open') return oaSealSession.open(stored.seal, passphrase);
			if (prompt === 'set') {
				// what it holds so far (its clear part) stays in the clear; nothing is sealed yet
				const { clearRaw, sealedText, derivedList } = oaSealedSplit(kind, plainRaw);
				const seal = await oaSealSession.create(passphrase, sealedText);
				chainRef.current = chainRef.current.then(() => report('editDraftChange', {}, oaSealedStoredBuild(clearRaw, derivedList, seal)));
				await chainRef.current;
				return { code: 0, message: '' };
			}
			const result = await oaSealSession.passphraseChange(stored.seal, passphrase, passphraseNew);
			if (result.code !== 0) return result;
			chainRef.current = chainRef.current.then(() => report('editDraftChange', {}, oaSealedStoredBuild(stored.clearRaw, Object.entries(stored.derived), result.data)));
			await chainRef.current;
			return { code: 0, message: '' };
		};

		const pillOpen = (event) => {
			event.stopPropagation();
			if (!isReady) {
				void unlock();
				return;
			}
			const rect = event.currentTarget.getBoundingClientRect();
			menuSet({ x: rect.left, y: rect.bottom + 4 });
		};
		const pill = !stored.isSealed ? (
			<button ref={pillRef} type="button" className="oa-seal-pill nodrag nopan" data-state="none" disabled={!isEdit}
				title={isEdit ? 'Nothing is sealed yet: set its passphrase' : 'Nothing is sealed yet: edit the card to set its passphrase'} onClick={pillOpen}>
				<LockOpen aria-hidden="true" />Not sealed
			</button>
		) : !stored.seal ? (
			<span className="oa-seal-pill" data-state="problem" title={stored.sealProblem}><TriangleAlert aria-hidden="true" />Cannot open</span>
		) : (
			<button ref={pillRef} type="button" className="oa-seal-pill nodrag nopan" data-state={isReady ? 'open' : 'locked'}
				title={isReady ? 'Unlocked in this page: a click locks it, or changes its passphrase' : 'Locked: a click unlocks it with its passphrase'}
				aria-haspopup={isReady ? 'menu' : 'dialog'} onClick={pillOpen}>
				{isOpening || (isOpen && !isReady) ? <LoaderCircle className="doc-spin" aria-hidden="true" /> : isReady ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
				{isOpening ? 'Unlocking' : isReady ? 'Unlocked' : 'Locked'}
			</button>
		);
		const lockedLine = kind.lockedLineOf?.(stored.derived, oaCardRead(kindClear, { raw: stored.clearRaw })) ?? '';
		const bodyMore = (
			<>
				{stored.seal && !isReady ? (
					<div className="oa-seal-locked">
						{lockedLine ? <span className="oa-seal-locked-value">{lockedLine}</span> : null}
						<span className="oa-seal-locked-note">What it holds is sealed.</span>
						<button type="button" className="oa-seal-unlock nodrag nopan" onClick={(event) => { event.stopPropagation(); void unlock(); }}>
							<Lock aria-hidden="true" />Unlock
						</button>
					</div>
				) : null}
				{!stored.isSealed ? (
					<div className="oa-seal-locked">
						<span className="oa-seal-locked-note">{isEdit ? 'Its values are sealed from the first one.' : 'Nothing is sealed in it yet.'}</span>
						{isEdit ? <button type="button" className="oa-seal-unlock nodrag nopan" onClick={(event) => { event.stopPropagation(); promptSet('set'); }}><Lock aria-hidden="true" />Set a passphrase…</button> : null}
					</div>
				) : null}
				{message ? <div className="oa-seal-message" role="alert">{message}</div> : null}
			</>
		);
		const layer = {
			statusMore: pill,
			bodyMore,
			// what a face drawing the card reads of the seal (bank-card/BankCardFace.jsx)
			sealState: !stored.isSealed ? 'none' : !stored.seal ? 'problem' : isReady ? 'open' : 'locked',
			derived: stored.derived,
			secret: {
				isRevealed: (id) => revealIdList.includes(id),
				toggle: (id) => {
					oaSealSession.used();
					revealIdListSet((list) => (list.includes(id) ? list.filter((one) => one !== id) : [...list, id]));
				},
			},
			// read, a click on a locked card opens it (the click is the action)
			onCardClick: !isEdit && stored.seal && !isReady ? () => void unlock() : null,
		};
		const menuDrawn = menu ? (
			<DocMenu point={menu} onClose={() => menuSet(null)}
				itemList={[
					docMenuEntryBuild('lock', Lock, 'Lock every sealed card of the page'),
					docMenuEntryBuild('change', null, 'Change the passphrase…', { reason: isEdit ? '' : 'Edit the card to change its passphrase.' }),
				]}
				onChoose={(id) => {
					menuSet(null);
					if (id === 'lock') oaSealSession.lockAll();
					else if (id === 'change') promptSet('change');
				}} />
		) : null;
		const promptDrawn = prompt ? <OaSealPrompt mode={prompt} anchorRef={pillRef} name={name} onSubmit={submit} onClose={() => promptSet('')} /> : null;

		// the view chosen at the mark: written on the marker of the block (the default: none written), the
		// yaml as it stands with it (a change of props alone would be written with the yaml saved last)
		const viewChoice = viewList.length > 1 ? {
			valueList: viewList.map((view) => ({ id: view.id, label: view.label })),
			value: viewId,
			set: (id) => {
				if (id === viewId) return;
				viewDraftSet(id);
				if (isInPlace) {
					void onEvent?.('editDraftChange', { raw: storedRawRef.current, props: id === viewIdDefault ? {} : { view: id } });
					return;
				}
				viewPropsRef.current = { view: id === viewIdDefault ? '' : id };
				void onEvent?.('editDraftChange', { raw: storedRawRef.current, props: viewPropsRef.current });
			},
		} : null;
		let cardDrawn;
		if (isEdit) {
			// the card layer edits the whole card while it is open, its clear part while it is locked
			cardDrawn = <OaCardEdit key={isReady ? 'open' : 'locked'} kind={isReady ? kindView : kindViewClear} Render={isReady ? RenderOpen : RenderLocked} data={{ raw: plainRaw }} config={config} onEvent={onEventInner} viewChoice={viewChoice} />;
		} else {
			const Render = isReady ? RenderOpen : RenderLocked;
			cardDrawn = <Render card={oaCardRead(isReady ? kindView : kindViewClear, { raw: plainRaw })} cellText={cellText} preference={preference} />;
		}
		return (
			<OaCardLayerContext.Provider value={layer}>
				{cardDrawn}
				{menuDrawn}
				{promptDrawn}
			</OaCardLayerContext.Provider>
		);
	});
	return { Comp };
}
