import { oaCardDefine } from '../oa-card/oa-card-define.js';
import { oaSealedCardCompCreate } from '../seal/OaSealedCard.jsx';
import { oaSealedDataFieldsOf } from '../seal/oa-sealed-card.js';
import { BANK_CARD_KIND, BANK_CARD_VIEW_LIST, bankCardBrandOfCard, bankCardNumberFormat } from './BankCardData.js';
import { BANK_CARD_MARK_BY_BRAND, BANK_CARD_MARK_NONE } from './BankCardMark.jsx';
import { BankCardFace } from './BankCardFace.jsx';

// The bank card in the component registry (doc/sealed.md#a-bank-card): a sealed card (seal/OaSealedCard.jsx)
// of the kind BANK_CARD_KIND, its mark the type of the card (the one chosen, else the one its number
// reads as), in the family Sealed. What the edit card of a diagram edits is its clear part.
const markOf = (card) => BANK_CARD_MARK_BY_BRAND[bankCardBrandOfCard(card)?.id] ?? BANK_CARD_MARK_NONE;

// the card in hand (view=card): its values where a card prints them (BankCardFace.jsx); the number masked
// in its groups, the placeholders as a card writes them
const faceKindOf = (kind) => ({
	...kind,
	fieldList: kind.fieldList.map((field) => {
		if (field.id === 'number') return { ...field, placeholder: '•••• •••• •••• ••••', maskOf: (value, card) => bankCardNumberFormat(value, bankCardBrandOfCard(card)).replace(/\d(?=(?:\s*\d){4})/g, '•') };
		if (field.id === 'expiry') return { ...field, placeholder: 'MM/YY' };
		if (field.id === 'holder') return { ...field, placeholder: 'NAME ON CARD' };
		if (field.id === 'title') return { ...field, placeholder: 'Bank' };
		if (field.id === 'securityCode') return { ...field, placeholder: '•••' };
		return field;
	}),
});
const viewList = BANK_CARD_VIEW_LIST.map((view) => (view.id === 'card' ? { ...view, Face: BankCardFace, kindOf: faceKindOf } : view));
const { Comp } = oaSealedCardCompCreate(BANK_CARD_KIND, markOf, { viewList });

export const sealedBankCardDefine = oaCardDefine(Comp, BANK_CARD_KIND, {
	Icon: BANK_CARD_MARK_NONE.Mark,
	dataFields: oaSealedDataFieldsOf(BANK_CARD_KIND),
	isPreferred: true,
	blockViewList: BANK_CARD_VIEW_LIST,
	meta: {
		description: 'A bank card kept sealed: its type (Visa, Mastercard, JCB …), its number, expiry and security code encrypted with a passphrase you give, never kept.',
		slashName: 'bank-card',
		slashAliasList: ['credit-card', 'sealed-bank-card'],
		family: [{ id: 'sealed', label: 'Sealed', note: 'encrypted with a passphrase you give' }],
		familyLeaf: { id: 'bankCard', label: 'Bank card', order: 0 },
	},
});
