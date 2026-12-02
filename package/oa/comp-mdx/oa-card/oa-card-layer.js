import { createContext } from 'react';

// What a layer around a card adds to how it is drawn (OaCard.jsx: OaCardKindRender, OaCardEntryList) and
// edited (OaCardEdit.jsx), without the card layer knowing the layer: the seal of a sealed card
// (seal/OaSealedCard.jsx) gives it. Absent (null): a card as it always is.
//
//   statusMore      what stands after the status beside the title (the pill of the seal)
//   bodyMore        what stands under the entries (the line of a card locked)
//   isEntryHidden   the entries are not drawn (a card locked: what it holds is not known)
//   secret          { isRevealed(id), toggle(id) }: whether a secret value (field.isSecret) is shown as it
//                   is, rather than masked, and the switch of it; forgotten when the card locks
//   onCardClick     a click on the card that hit nothing of its own (a card locked opens at a click)
//   sealState       none | problem | locked | open: what a face drawing the card shows (bank-card/BankCardFace.jsx)
//   derived         what the card keeps in the clear beside its fields ({ numberEnd }: the last digits)
export const OaCardLayerContext = createContext(null);
