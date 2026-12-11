import { useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DocMenu, docMenuEntryBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { Check, ShieldCheck } from '../../../../main/frontend/UICommon.js';
import { aiWord as w } from '../word/ai-word.js';

// What an assistant asks the person about before it does it, as one control of the head of its
// panel (../../doc/README.md#asking-first): a button saying how many kinds of things are asked
// about, and under it the kinds, each switched by a press. A kind the host enforces is marked and
// cannot be switched off, and says why.
//
//   [ 🛡 Asks first: 2 ]
//   ┌─────────────────────────────────────────────┐
//   │ ✓ Deleting a map          always, here      │  enforced: greyed, with the reason
//   │ ✓ Making a new map                          │
//   │   Changing the open map                     │
//   └─────────────────────────────────────────────┘
//
//   data.store        the policy (AgentConfirmStore)
//   config.labelGet   optional: (kind) -> what a kind is called here (in the language of the host);
//                     absent: the label the policy has

function MenuHead({ text }) {
	return <span className="doc-edit-mode-head">{text}</span>;
}

export const AgentConfirmControl = observer(function AgentConfirmControl({ data = {}, config = {} }) {
	const store = data.store;
	const anchorRef = useRef(null);
	const [menuPoint, menuPointSet] = useState(null);
	if (!store || store.kindList.length === 0) return null;
	const labelOf = (kind) => (typeof config.labelGet === 'function' ? config.labelGet(kind) : '') || kind.label;
	const kindList = store.kindViewList.map((kind) => ({ ...kind, label: labelOf(kind) }));
	const count = store.askedCount;
	const askedLabelList = kindList.filter((kind) => kind.isAsked).map((kind) => kind.label);
	const itemList = [
		{ id: 'head', isContainer: true, comp: MenuHead, compProps: { text: w('The assistant asks you before') } },
		...kindList.map((kind) => docMenuEntryBuild(kind.id, kind.isAsked ? Check : null, kind.label, {
			reason: kind.isEnforced ? w('Always asked about here: it cannot be switched off') : '',
			title: kind.title || (kind.isAsked ? w('Asked about first. Press: done without asking') : w('Done without asking. Press: asked about first')),
		})),
	];
	return (
		<>
			<button
				ref={anchorRef}
				type="button"
				className="doc-button ai-agent-confirm-button"
				data-quiet=""
				aria-haspopup="menu"
				aria-expanded={menuPoint !== null}
				title={askedLabelList.length ? w('What the assistant asks you about before it does it: {list}', { list: askedLabelList.join(w(', ')) }) : w('What the assistant asks you about before it does it: nothing')}
				onClick={(event) => {
					const box = event.currentTarget.getBoundingClientRect();
					menuPointSet(menuPoint ? null : { x: box.left, y: box.bottom + 4 });
				}}
			>
				<ShieldCheck size={12} aria-hidden="true" />
				<span>{w('Asks first: {count}', { count })}</span>
			</button>
			{menuPoint ? (
				<DocMenu
					point={menuPoint}
					anchorElement={anchorRef.current}
					itemList={itemList}
					minWidth={250}
					onClose={() => menuPointSet(null)}
					onChoose={(id) => {
						menuPointSet(null);
						const kind = kindList.find((one) => one.id === id);
						if (kind && !kind.isEnforced) store.askSet(kind.id, !kind.isAsked);
					}}
				/>
			) : null}
		</>
	);
});
