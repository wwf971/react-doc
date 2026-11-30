import { ASSET_REF_LANG, ASSET_STORE_ID_LOCAL, assetRefParse, assetRefTextBuild } from '../../../../main/frontend/src/lib/doc-asset-ref.js';
import { compDefinitionNormalize, compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import { compDefinitionGet } from '../../../../main/comp-doc/registry/comp-definition.js';
import { compMetaGet } from '../../../../main/comp-doc/registry/comp-expose.js';

// A card whose component keeps its data in the asset service layer (card-diagram-impl.md#a-component-in-a-card):
// a component declared isAssetOnly (a spreadsheet, ExcelUniver) never has its data written inline, in
// a document or in a card. Its item is made at once, managed by the diagram (the home,
// CardCompAssetHome.js: card-diagram-impl.md#cards-in-asset-items), and the card holds the reference:
//
//   data:
//     comp: ExcelUniver
//     lang: asset
//     raw: |
//       store: local
//       itemId: w6hiawfxu6m
//
// A diagram managing no items (written in its document) takes none: it says so,
// and that the diagram is moved into an asset item first. What the component writes (Save of its edit
// mode, a data replaced) goes, in the editor, into the draft as the change of the item (assetPending),
// written on the diagram's Save; while the diagram is read, into the item at once (cardCompAssetWrite).

// a new card holding an asset-only component (entry of CardCompEntry.js, isAssetOnly): its item made in
// the diagram managing it, the entry the card is made of, holding the reference
//   -> { code: 0, data: { itemId, entry } } | { code: -1, message }
export async function cardCompAssetEntryCreate({ home, entry, compById, configDoc }) {
	const label = entry?.label ?? entry?.compName ?? 'This component';
	if (!home?.isAvailable) return { code: -1, message: `${label} keeps its data in an asset item the diagram manages: ${home?.reason || 'this diagram manages none.'}` };
	const definition = compDefinitionNormalize(compDefinitionGet(compById ?? {}, compIdResolve(configDoc, entry.compName)));
	const result = await home.itemCreate({
		comp: entry.compName,
		lang: entry.source?.lang,
		text: String(entry.source?.raw ?? ''),
		saveMode: definition ? compMetaGet(definition).assetSaveMode : undefined,
	});
	const itemId = result.itemId ?? '';
	if (result.code !== 0 || !itemId) return { code: -1, message: result.message || `The asset item of the new ${label} card was not created.` };
	const props = entry.source?.props;
	return {
		code: 0,
		data: {
			itemId,
			entry: { ...entry, isAssetOnly: false, source: { lang: ASSET_REF_LANG, raw: `${assetRefTextBuild({ store: ASSET_STORE_ID_LOCAL, itemId })}\n`, ...(props ? { props } : {}) } },
		},
	};
}

// what the component of a card holding a reference writes ({ raw, lang?, versionMetadata? }), into the
// item the reference names, in the item's save mode -> { code, message }
export async function cardCompAssetWrite({ assetStore, reference: referenceRaw, compName, raw, lang, versionMetadata }) {
	const reference = assetRefParse(referenceRaw);
	if (reference.message) return { code: -1, message: reference.message };
	if (!assetStore?.isWritable) return { code: -1, message: assetStore ? assetStore.writeUnavailableReason : 'The page has no asset service layer.' };
	const itemId = reference.itemId || assetStore.refQuery(reference)?.item?.itemId || '';
	if (!itemId) return { code: -1, message: `The asset item ${reference.name || ''} is not loaded.` };
	if (lang !== undefined && lang !== assetStore.itemGet(reference.store, itemId)?.lang) {
		const resultLang = await assetStore.itemMetaSet(reference.store, itemId, { lang });
		if (resultLang.code !== 0) return resultLang;
	}
	const result = await assetStore.itemUpdate(reference.store, itemId, { text: String(raw ?? '') }, undefined, `${compName} edited in a card of a diagram`, undefined, versionMetadata);
	return { code: result.code, message: result.message ?? '' };
}
