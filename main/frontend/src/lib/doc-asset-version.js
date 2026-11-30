// The versions of an asset item as people name them (doc_page_impl_asset.md#version-aliases): a
// version is named by its id, by `head` (or ''), or by its alias, a short name a person gives it
// (like a tag). One resolver for the store (plugin/doc-asset-store.ts), the page
// (DocAssetStore.refQuery) and the frontend object layer, so a name means the same version
// everywhere. Pure: it reads the metadata it is given.

export const ASSET_VERSION_ALIAS_LENGTH_MAX = 64;

// the id of the version an id, `head`/'' or an alias names among versionList ('' when none does)
//   versionList     [{ versionId, alias? }] of the item; versionIdHead its head
export function assetVersionIdResolve(versionList, versionIdHead, idOrAlias) {
  const said = String(idOrAlias ?? '');
  if (said === '' || said === 'head') return String(versionIdHead ?? '');
  const list = Array.isArray(versionList) ? versionList : [];
  if (list.some((one) => one?.versionId === said)) return said;
  return list.find((one) => typeof one?.alias === 'string' && one.alias !== '' && one.alias === said)?.versionId ?? '';
}

// an alias as it may be written to a version: { alias, message }. alias '' removes it; message says
// why it cannot be (empty when it can). versionList: the item's, so that an alias names one version
// of it alone and never stands for another's id
export function assetVersionAliasCheck(aliasInput, versionList, versionId) {
  if (aliasInput === null || aliasInput === undefined) return { alias: '', message: '' };
  if (typeof aliasInput !== 'string') return { alias: '', message: 'an alias is a text' };
  const alias = aliasInput.trim();
  if (alias === '') return { alias: '', message: '' };
  if (alias.length > ASSET_VERSION_ALIAS_LENGTH_MAX) return { alias, message: `an alias is at most ${ASSET_VERSION_ALIAS_LENGTH_MAX} characters` };
  if (alias === 'head') return { alias, message: '"head" names the head: it is no alias' };
  const list = Array.isArray(versionList) ? versionList : [];
  if (list.some((one) => one?.versionId === alias)) return { alias, message: `"${alias}" is the id of a version of the item` };
  const holder = list.find((one) => one?.alias === alias && one?.versionId !== versionId);
  if (holder) return { alias, message: `the alias "${alias}" names the version ${holder.versionId} already` };
  return { alias, message: '' };
}

// the versions of an item as a list shows them, the first first: [{ versionId, number, alias, time,
// note, isLocked, isHead, size }]; number is its place (1, 2, …)
export function assetVersionListOf(item) {
  const list = Array.isArray(item?.versionList) ? item.versionList : [];
  return list.map((one, index) => ({
    versionId: String(one?.versionId ?? ''),
    number: index + 1,
    alias: typeof one?.alias === 'string' ? one.alias : '',
    time: String(one?.time ?? ''),
    note: String(one?.note ?? ''),
    isLocked: one?.isLocked === true,
    isHead: one?.versionId === item.versionIdHead,
    size: Number.isFinite(Number(one?.size)) ? Number(one.size) : 0,
  }));
}
