import { oaCardDefine } from '../oa-card/oa-card-define.js';
import { oaSealedCardCompCreate } from '../seal/OaSealedCard.jsx';
import { oaSealedDataFieldsOf } from '../seal/oa-sealed-card.js';
import { ACCOUNT_KIND } from './AccountData.js';
import { accountMarkOf } from './AccountMark.jsx';
import { OaTotpValue } from './OaTotpValue.jsx';

// The account in the component registry (doc/sealed.md#an-account): a sealed card (seal/OaSealedCard.jsx)
// of the kind ACCOUNT_KIND, its one-time code drawn by OaTotpValue, its mark the first letter of its
// title, in the family Sealed. What the edit card of a diagram edits is its clear part.
const kind = Object.freeze({ ...ACCOUNT_KIND, fieldList: Object.freeze(ACCOUNT_KIND.fieldList.map((field) => (field.id === 'otpKey' ? { ...field, ReadValue: OaTotpValue } : field))) });
const { Comp } = oaSealedCardCompCreate(kind, accountMarkOf);

export const sealedAccountDefine = oaCardDefine(Comp, kind, {
	Icon: accountMarkOf({}).Mark,
	dataFields: oaSealedDataFieldsOf(kind),
	isPreferred: true,
	meta: {
		description: 'An account kept sealed: its site in the clear, its user name, password and one-time codes encrypted with a passphrase you give, never kept.',
		slashName: 'account',
		slashAliasList: ['login', 'sealed-account'],
		family: [{ id: 'sealed', label: 'Sealed', note: 'encrypted with a passphrase you give' }],
		familyLeaf: { id: 'account', label: 'Account', order: 1 },
	},
});
