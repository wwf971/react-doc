// The features of an asset item: what an item asks of whatever holds it, beyond keeping its
// versions (doc_page_impl_asset.md#item-features). Pure: no store, no fetch. The asset store keeps
// what an item declares with these rules (plugin/doc-asset-store.ts), a storage that serves a
// feature reads the same declaration (the storage service of aws-utils.remote), and a page asks
// here what a feature is.
//
//   item.feature = { featureId: declaration }        absent: the item asks for nothing
//
// AN ITEM TURNS ON ANY NUMBER OF FEATURES, each with a declaration of its own; they know nothing
// of each other. A feature is one entry of ASSET_FEATURE_LIST: its id, what it is for, the api set
// of a storage point that serves it, and how its declaration is read. An item keeps what it
// declares wherever it lies, so it is served as soon as it lies where the feature is.
//
// The feature "index": the item is found by a search of text. The item says what it is found by:
//
//   index: { fieldList: [
//     { name: title, type: text,  value: 'Quarterly report' }     given: said by whoever writes the item
//     { name: body,  type: text,  from: data }                    taken: the text of the head version
//     { name: label, type: text,  from: name }                    taken: what people call it
//     { name: tag,   type: exact, value: [finance, '2026'] } ] }  an exact value, or several: filtered by

export const ASSET_FEATURE_INDEX = 'index';
export const ASSET_FEATURE_FIELD_TYPE_LIST = ['text', 'exact'];
export const ASSET_FEATURE_FROM_LIST = ['data', 'name'];
export const ASSET_FEATURE_FIELD_COUNT_MAX = 32;
export const ASSET_FEATURE_SIZE_MAX = 16000;
const FIELD_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const EXACT_VALUE_COUNT_MAX = 64;
const EXACT_TEXT_LENGTH_MAX = 256;

export class AssetFeatureError extends Error {}

function exactValueNormalize(value, place) {
  const valueList = Array.isArray(value) ? value : [value];
  if (valueList.length === 0 || valueList.length > EXACT_VALUE_COUNT_MAX) {
    throw new AssetFeatureError(`${place}.value is a value or a list of 1 to ${EXACT_VALUE_COUNT_MAX} values`);
  }
  for (const one of valueList) {
    if (typeof one === 'string') {
      if (one.length > EXACT_TEXT_LENGTH_MAX) throw new AssetFeatureError(`${place}.value: an exact text is at most ${EXACT_TEXT_LENGTH_MAX} characters`);
    } else if (typeof one !== 'boolean' && typeof one !== 'number') {
      throw new AssetFeatureError(`${place}.value holds texts, numbers and true/false`);
    }
  }
  return value;
}

// the declaration of the feature index, checked -> { fieldList }
export function assetFeatureIndexNormalize(declaration) {
  const fieldListInput = declaration && typeof declaration === 'object' ? declaration.fieldList : null;
  if (!Array.isArray(fieldListInput) || fieldListInput.length === 0) {
    throw new AssetFeatureError('feature.index is { fieldList: [{ name, type, value | from }] }, of one field at least');
  }
  if (fieldListInput.length > ASSET_FEATURE_FIELD_COUNT_MAX) {
    throw new AssetFeatureError(`feature.index.fieldList holds at most ${ASSET_FEATURE_FIELD_COUNT_MAX} fields`);
  }
  const nameUsed = new Set();
  const fieldList = fieldListInput.map((field, index) => {
    const place = `feature.index.fieldList[${index}]`;
    if (!field || typeof field !== 'object' || typeof field.name !== 'string' || !FIELD_NAME_REGEX.test(field.name)) {
      throw new AssetFeatureError(`${place}.name starts with a letter and holds letters, digits and _`);
    }
    if (nameUsed.has(field.name)) throw new AssetFeatureError(`${place}.name ${field.name} is used twice`);
    nameUsed.add(field.name);
    const type = field.type === undefined ? 'text' : field.type;
    if (!ASSET_FEATURE_FIELD_TYPE_LIST.includes(type)) throw new AssetFeatureError(`${place}.type is one of ${ASSET_FEATURE_FIELD_TYPE_LIST.join(', ')}`);
    const hasValue = field.value !== undefined && field.value !== null;
    const hasFrom = field.from !== undefined && field.from !== null;
    if (hasValue === hasFrom) {
      throw new AssetFeatureError(`${place} says its content one way: value (given) or from (taken: ${ASSET_FEATURE_FROM_LIST.join(', ')})`);
    }
    if (hasFrom) {
      if (!ASSET_FEATURE_FROM_LIST.includes(field.from) || type !== 'text') {
        throw new AssetFeatureError(`${place}.from is one of ${ASSET_FEATURE_FROM_LIST.join(', ')}, for a field of type text`);
      }
      return { name: field.name, type, from: field.from };
    }
    if (type === 'text') {
      if (typeof field.value !== 'string') throw new AssetFeatureError(`${place}.value of a text field is one text`);
      return { name: field.name, type, value: field.value };
    }
    return { name: field.name, type, value: exactValueNormalize(field.value, place) };
  });
  return { fieldList };
}

// every feature an item may turn on. apiSet: the api set of a storage point that serves it
// (doc_page_impl_asset_storage.md#storage-types): a point that does not promise it keeps the
// declaration and does nothing with it
export const ASSET_FEATURE_LIST = [
  {
    id: ASSET_FEATURE_INDEX,
    label: 'Search',
    description: 'the item is found by a search of text, by the fields it declares',
    apiSet: 'search',
    normalize: assetFeatureIndexNormalize,
  },
];

export function assetFeatureDefineGet(featureId) {
  return ASSET_FEATURE_LIST.find((one) => one.id === featureId) || null;
}

// the features of an item, checked -> { featureId: declaration }; {} for none (null, undefined,
// an empty mapping; a feature set to null is turned off). Throws AssetFeatureError
export function assetFeatureNormalize(value) {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new AssetFeatureError('feature is a mapping of the features the item turns on, each with its declaration');
  }
  const result = {};
  for (const [featureId, declaration] of Object.entries(value)) {
    const define = assetFeatureDefineGet(featureId);
    if (!define) {
      throw new AssetFeatureError(`no such feature of an item: ${featureId} (there is: ${ASSET_FEATURE_LIST.map((one) => one.id).join(', ')})`);
    }
    if (declaration === null || declaration === undefined) continue;
    result[featureId] = define.normalize(declaration);
  }
  if (JSON.stringify(result).length > ASSET_FEATURE_SIZE_MAX) {
    throw new AssetFeatureError(`the features of one item are at most ${ASSET_FEATURE_SIZE_MAX} characters of json: content that large is taken from the data (from: data)`);
  }
  return result;
}

// the features of an item as they were read from where it is kept: what does not read is left
// out (a file written by hand), never thrown
export function assetFeatureRead(value) {
  try {
    return assetFeatureNormalize(value);
  } catch {
    return {};
  }
}

export function assetFeatureHas(item, featureId) {
  return Boolean(item && item.feature && Object.prototype.hasOwnProperty.call(item.feature, featureId));
}

// which features of an item a storage point serves, by the api sets it promises:
// [{ id, label, isServed }] of the features the item turns on
export function assetFeatureStateListGet(item, apiSetList) {
  const apiSetSet = new Set(apiSetList || []);
  return Object.keys((item && item.feature) || {}).map((featureId) => {
    const define = assetFeatureDefineGet(featureId);
    return { id: featureId, label: define ? define.label : featureId, isServed: Boolean(define) && apiSetSet.has(define.apiSet) };
  });
}
