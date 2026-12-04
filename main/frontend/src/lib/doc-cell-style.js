// The styles of a cell text: pure functions of the cell editing kit
// (design: doc_page_impl_edit_cell.md#styles), shared by its grammar
// (doc-cell.js), its store, its components and tests. No store, no React.
//
// words of a cell text may be drawn in a style of their own: bold, a color,
// a size. the text stays one string, and a stretch of styled words is
// written where it stands:
//
//   {{name/jp/first}} は [[強み|b,color=#c0392b]] です
//   └─── a token ────┘    └── a styled segment ──┘
//
//   [[words|spec]]   words: what is read; a backslash before one of \ [ ] | writes that character
//                    spec: how the words are drawn, written as the parameters of a brace token
//                    are: "key=value" separated by commas, a key alone being true (b, i)
//   [[words|]]       no style: the words as they are. how words that would otherwise read as a
//                    segment are kept (the writer does it, nobody types it)
//
// what a key means (b: bold) is not decided here: a style kind says it
// (cellStyleDefine, comp-doc/cell/cell-style-define.js), and a key no kind
// knows is kept as written.
//
// the string is how a text is kept. what is worked on is its model, a list
// of segments covering the text in order:
//
//   segList: [{ text: 'は ', style: {} }, { text: '強み', style: { b: true, color: '#c0392b' } }, …]
//
//   style {}         plain: words, tokens (written out), line breaks
//   bare text        the texts of the segments joined: the text without its style markup. every
//                    offset of the kit counts in it (a token's start, a selection), so nothing
//                    else ever sees the markup
//
// a styled segment holds no line break and no token: the writer cuts it
// there (cellStyleSegListNormalize), so a text cut into lines is lines that
// each read alone, and a token is never drawn in a style.

export const CELL_STYLE_OPEN = '[[';
export const CELL_STYLE_CLOSE = ']]';
// what parts the words of a segment from how they are drawn
export const CELL_STYLE_MARK = '|';

// a segment as written: its words (no bare \ [ ] | and no line break), then its spec
const SEG_REGEX = /\[\[((?:\\[^\n]|[^\\[\]|\n])+)\|([^[\]{}|\n]*)\]\]/g;
const KEY_REGEX = /^[A-Za-z][A-Za-z0-9_-]*$/;
const WORDS_ESCAPE_REGEX = /[\\[\]|]/g;
const VALUE_STRIP_REGEX = /[,|[\]{}\n]/g;

// ---------- a value typed in place ----------
//
// A token typed as its value (doc_page_impl_edit_cell.md#a-token-typed-as-its-value) is, in the
// typed text of a cell, words whose segments say so: their style holds the key CELL_VALUE_KEY,
// naming the value among those of the surface ('v1'). That key is no style: no kind draws it and it
// is never written as markup (the surface writes the token in its place). The words of a value hold
// what the value holds, a line break or words that read as a token included, so a token never cuts
// them; they stay while they are empty, where they stood. A value kept with styles (its kind says
// so: valueInline.isStyled) is several segments, each with the key and the style of its words
// ({ 'cell-value': 'v1', b: true }), cut at a line break as any styled words are; a value of words
// only is one segment of the key alone
export const CELL_VALUE_KEY = 'cell-value';

// the value a segment is the words of, by its style: its key, '' for words of the cell
export function cellStyleValueKeyGet(style) {
  const key = style?.[CELL_VALUE_KEY];
  return typeof key === 'string' ? key : '';
}

// the style of the words of a segment: its style without the key of a value
export function cellStyleOfWordsGet(style) {
  if (!cellStyleValueKeyGet(style)) return cellStyleClean(style);
  const { [CELL_VALUE_KEY]: _key, ...rest } = style;
  return cellStyleClean(rest);
}

// a style of words given to words of a value (key: the value's; '' none): the key kept with it
function valueStyleWith(style, key) {
  return key ? { ...cellStyleOfWordsGet(style), [CELL_VALUE_KEY]: key } : cellStyleOfWordsGet(style);
}

// ---------- a style ----------

// a style as an object of its keys, what cannot be written left out: a key that is no word, a
// value that is null, undefined, false or ''. a value is true (a key alone) or a text
export function cellStyleClean(styleInput) {
  const style = {};
  for (const key of Object.keys(styleInput ?? {})) {
    if (!KEY_REGEX.test(key)) continue;
    const value = styleInput[key];
    if (value === null || value === undefined || value === false) continue;
    if (value === true) {
      style[key] = true;
      continue;
    }
    const text = String(value).replace(VALUE_STRIP_REGEX, '').trim();
    if (text !== '') style[key] = text;
  }
  return style;
}

// how a style is written: its keys alone first, then its values, each in the order of the
// alphabet, so that one style is written one way. '' for no style. two styles are the same when
// they are written the same, so this is also what compares them
export function cellStyleSpecWrite(styleInput) {
  const style = cellStyleClean(styleInput);
  const keyList = Object.keys(style).sort();
  return [
    ...keyList.filter((key) => style[key] === true),
    ...keyList.filter((key) => style[key] !== true).map((key) => `${key}=${style[key]}`),
  ].join(',');
}

// a spec read: { b: true, color: '#c0392b' }; undefined when it is no spec (a key that is no
// word), so that words in double brackets that only look like a segment stay text
export function cellStyleSpecRead(specInput) {
  const style = {};
  for (const pieceInput of String(specInput ?? '').split(',')) {
    const piece = pieceInput.trim();
    if (piece === '') continue;
    const indexEqual = piece.indexOf('=');
    const key = (indexEqual < 0 ? piece : piece.slice(0, indexEqual)).trim();
    if (!KEY_REGEX.test(key)) return undefined;
    const value = indexEqual < 0 ? true : piece.slice(indexEqual + 1).trim();
    if (value !== '') style[key] = value;
  }
  return style;
}

export function cellStyleIsEmpty(style) {
  return cellStyleSpecWrite(style) === '';
}

export function cellStyleIsSame(styleA, styleB) {
  return cellStyleSpecWrite(styleA) === cellStyleSpecWrite(styleB);
}

// a style with a change over it, a key at a time: a value sets the key, null (or false, '') takes it away
export function cellStyleMerge(style, change) {
  const merged = { ...cellStyleClean(style) };
  for (const [key, value] of Object.entries(change ?? {})) {
    if (value === null || value === undefined || value === false || value === '') delete merged[key];
    else merged[key] = value;
  }
  return cellStyleClean(merged);
}

// ---------- a text and its segments ----------

// the segments of a text as it is kept: every segment written in it, and plain ones between
// them. nothing is cut here (a token written inside a segment is still inside it): the kinds of
// the cell are not known (cellStyleSegListNormalize, with the places of its tokens)
export function cellStyleSegListRead(textInput) {
  const text = String(textInput ?? '');
  const segList = [];
  let indexLast = 0;
  for (const found of segFoundListGet(text)) {
    if (found.start > indexLast) segPush(segList, text.slice(indexLast, found.start), {});
    segPush(segList, found.words, found.style);
    indexLast = found.end;
  }
  if (indexLast < text.length) segPush(segList, text.slice(indexLast), {});
  return segList;
}

// the text without its style markup: its words and its tokens as written
export function cellStyleTextBareGet(textInput) {
  const text = String(textInput ?? '');
  if (!text.includes(CELL_STYLE_OPEN)) return text;
  return cellStyleSegListTextGet(cellStyleSegListRead(text));
}

// whether a text holds a segment as written (a text without one is its own bare text)
export function cellStyleTextIsStyled(textInput) {
  const text = String(textInput ?? '');
  return text.includes(CELL_STYLE_OPEN) && segFoundListGet(text).length > 0;
}

// segments written as one text: a styled one as [[words|spec]], a plain one as it is, what
// would read as a segment in it kept as words ([[…|]]). a segment is cut at a line break, which
// is written plain; neighbours of one style are written as one
export function cellStyleTextWrite(segList) {
  return cellStyleSegListNormalize(segList).map((seg) => {
    const spec = cellStyleSpecWrite(seg.style);
    // the words of a value, were they ever written here, are words: the surface writes its token
    return spec === '' || cellStyleValueKeyGet(seg.style) ? plainWrite(seg.text) : `${CELL_STYLE_OPEN}${wordsEscape(seg.text)}${CELL_STYLE_MARK}${spec}${CELL_STYLE_CLOSE}`;
  }).join('');
}

// the segments written in a text, in order: { start, end, wordsStart, wordsEnd, words, style }
// (offsets of the text as kept; words: as read, unescaped)
function segFoundListGet(text) {
  if (!text.includes(CELL_STYLE_OPEN)) return [];
  const foundList = [];
  for (const match of text.matchAll(SEG_REGEX)) {
    const style = cellStyleSpecRead(match[2]);
    if (style === undefined) continue;
    const wordsStart = match.index + CELL_STYLE_OPEN.length;
    foundList.push({ start: match.index, end: match.index + match[0].length, wordsStart, wordsEnd: wordsStart + match[1].length, words: wordsUnescape(match[1]), style });
  }
  return foundList;
}

function wordsEscape(text) {
  return text.replace(WORDS_ESCAPE_REGEX, '\\$&');
}

function wordsUnescape(text) {
  return text.replace(/\\([^\n])/g, '$1');
}

// plain words as they are, but for what would read as a segment: kept as the words of a
// segment without a style
function plainWrite(text) {
  if (!text.includes(CELL_STYLE_OPEN)) return text;
  let written = '';
  let indexLast = 0;
  for (const found of segFoundListGet(text)) {
    written += `${text.slice(indexLast, found.start)}${CELL_STYLE_OPEN}${wordsEscape(text.slice(found.start, found.end))}${CELL_STYLE_MARK}${CELL_STYLE_CLOSE}`;
    indexLast = found.end;
  }
  return written + text.slice(indexLast);
}

// a segment added to a list being built: an empty one is left out (but the words of a value,
// which stay where they stood while empty), one of the style of the last is joined to it
function segPush(segList, text, style) {
  if (text === '' && !cellStyleValueKeyGet(style)) return;
  const last = segList[segList.length - 1];
  if (last && cellStyleIsSame(last.style, style)) last.text += text;
  else segList.push({ text, style: cellStyleClean(style) });
}

// ---------- the model: segments worked on ----------

export function cellStyleSegListTextGet(segList) {
  return (segList ?? []).map((seg) => seg.text).join('');
}

export function cellStyleSegListLengthGet(segList) {
  return (segList ?? []).reduce((sum, seg) => sum + seg.text.length, 0);
}

// the segments as the kit keeps them: no empty one, neighbours of one style joined, and no
// style where none may be: on a line break, and inside the ranges given (the tokens of the
// text, [{ start, end }] in bare offsets: a token is never drawn in a style, so words styled
// around one are a segment on each side of it)
export function cellStyleSegListNormalize(segListInput, { rangePlainList = [] } = {}) {
  const segList = [];
  let offset = 0;
  for (const seg of segListInput ?? []) {
    const text = String(seg?.text ?? '');
    const start = offset;
    offset += text.length;
    // the words of a value: never cut by a token, kept while empty. words of it in a style of
    // their own are cut at a line break, which keeps only the key of the value
    const valueKey = cellStyleValueKeyGet(seg?.style);
    if (valueKey) {
      if (cellStyleIsEmpty(cellStyleOfWordsGet(seg.style)) || !text.includes('\n')) {
        segPush(segList, text, seg.style);
        continue;
      }
      let indexLast = 0;
      for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) {
        if (index > indexLast) segPush(segList, text.slice(indexLast, index), seg.style);
        segPush(segList, '\n', { [CELL_VALUE_KEY]: valueKey });
        indexLast = index + 1;
      }
      if (indexLast < text.length) segPush(segList, text.slice(indexLast), seg.style);
      continue;
    }
    if (text === '') continue;
    if (cellStyleIsEmpty(seg.style)) {
      segPush(segList, text, {});
      continue;
    }
    // cut where a style may not be: the pieces between keep it
    let indexLast = 0;
    for (const cut of cutListGet(text, start, rangePlainList)) {
      if (cut.start > indexLast) segPush(segList, text.slice(indexLast, cut.start), seg.style);
      segPush(segList, text.slice(cut.start, cut.end), {});
      indexLast = cut.end;
    }
    if (indexLast < text.length) segPush(segList, text.slice(indexLast), seg.style);
  }
  return valueEmptyPieceDrop(segList);
}

// a value with words: no empty segment of it is kept (one left by a style set over a part of it, by
// words of it cut). a value without words keeps one, where it first stood
function valueEmptyPieceDrop(segList) {
  const keyWordedSet = new Set(segList.filter((seg) => seg.text !== '').map((seg) => cellStyleValueKeyGet(seg.style)).filter(Boolean));
  const keyEmptySet = new Set();
  const isDropped = (seg) => {
    const key = cellStyleValueKeyGet(seg.style);
    if (!key || seg.text !== '') return false;
    if (keyWordedSet.has(key) || keyEmptySet.has(key)) return true;
    keyEmptySet.add(key);
    return false;
  };
  if (!segList.some(isDropped)) return segList;
  keyEmptySet.clear();
  const keptList = [];
  for (const seg of segList) if (!isDropped(seg)) segPush(keptList, seg.text, seg.style);
  return keptList;
}

// where a text (standing at start in the whole) may hold no style: its line breaks, and what
// of it lies in the ranges. in order, not overlapping, as offsets of the text
function cutListGet(text, start, rangePlainList) {
  const cutList = [];
  for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) cutList.push({ start: index, end: index + 1 });
  for (const range of rangePlainList) {
    const from = Math.max(0, range.start - start);
    const to = Math.min(text.length, range.end - start);
    if (to > from) cutList.push({ start: from, end: to });
  }
  cutList.sort((a, b) => a.start - b.start || a.end - b.end);
  const mergedList = [];
  for (const cut of cutList) {
    const last = mergedList[mergedList.length - 1];
    if (last && cut.start <= last.end) last.end = Math.max(last.end, cut.end);
    else mergedList.push({ ...cut });
  }
  return mergedList;
}

// the segments of a part of the text (bare offsets), cut at its ends. an empty value standing at
// an offset belongs to the part from that offset on: a text put at a caret there comes before it
export function cellStyleSegListSlice(segList, start, end = Infinity) {
  const sliceList = [];
  let offset = 0;
  for (const seg of segList ?? []) {
    if (seg.text === '' && cellStyleValueKeyGet(seg.style)) {
      if (offset >= start && offset < end) segPush(sliceList, '', seg.style);
      continue;
    }
    const from = Math.max(start, offset);
    const to = Math.min(end, offset + seg.text.length);
    if (to > from) segPush(sliceList, seg.text.slice(from - offset, to - offset), seg.style);
    offset += seg.text.length;
  }
  return sliceList;
}

// the segments with a part of the text replaced by other segments (none: taken out)
export function cellStyleSegListSplice(segList, start, end, segListInserted = []) {
  const splicedList = cellStyleSegListSlice(segList, 0, start);
  for (const seg of [...segListInserted, ...cellStyleSegListSlice(segList, end)]) segPush(splicedList, seg.text, seg.style);
  return splicedList;
}

// the segments with the style of a part of the text changed: styleOf(style) answers the style
// of every piece of it, from the style the piece has. the pieces are cut out of the segments
// they lie in, so a segment reached in part keeps its own style outside the part
function segListRangeMap(segList, start, end, styleOf) {
  const mappedList = [];
  let offset = 0;
  for (const seg of segList ?? []) {
    const from = Math.max(start, offset);
    const to = Math.min(end, offset + seg.text.length);
    if (to <= from) segPush(mappedList, seg.text, seg.style);
    else {
      segPush(mappedList, seg.text.slice(0, from - offset), seg.style);
      segPush(mappedList, seg.text.slice(from - offset, to - offset), styleOf(seg.style));
      segPush(mappedList, seg.text.slice(to - offset), seg.style);
    }
    offset += seg.text.length;
  }
  return mappedList;
}

// a change of style over a part of the text, a key at a time ({ b: true } adds bold to what
// each piece has, { color: null } takes its color away): the part of a segment of style A given
// C becomes a segment of A and C. normalize after it, with the tokens of the text
export function cellStyleRangeChange(segList, start, end, change) {
  return segListRangeMap(segList, start, end, (style) => cellStyleMerge(style, change));
}

// the style of a part of the text set, whatever it had ({}: none). what it says of a value is what
// the part is then: words of the value it names, or of none
export function cellStyleRangeSet(segList, start, end, style) {
  return segListRangeMap(segList, start, end, () => cellStyleClean(style));
}

// no style of words over a part of the text: words of a value stay words of it
export function cellStyleRangeClear(segList, start, end) {
  return segListRangeMap(segList, start, end, (style) => valueStyleWith({}, cellStyleValueKeyGet(style)));
}

// whether an offset of the text lies in one of the ranges, not at their edges
function rangeListHolds(rangeList, index) {
  return rangeList.some((range) => range.start <= index && index < range.end);
}

// what the words of a part of the text have of style (bare offsets; the words of a value by the
// style of their words, the key of the value aside):
//   styleCommon   the keys every word of it has, with the value they share ({ b: true })
//   keyAnyList    the keys some word of it has
//   isStylable    it holds a word a style can be given to
// a token and a line break are no words: they never have a style, and do not count against one the
// words around them share. rangeSkipList: what is no words here either (the tokens of the text, the
// words of a value that takes no style)
export function cellStyleRangeStateGet(segList, start, end, { rangeSkipList = [] } = {}) {
  let styleCommon;
  const keyAnySet = new Set();
  let offset = 0;
  for (const seg of segList ?? []) {
    const from = Math.max(start, offset);
    const to = Math.min(end, offset + seg.text.length);
    const segStart = offset;
    offset += seg.text.length;
    if (to <= from) continue;
    let isWord = false;
    for (let index = from; index < to && !isWord; index += 1) isWord = seg.text[index - segStart] !== '\n' && !rangeListHolds(rangeSkipList, index);
    if (!isWord) continue;
    const style = cellStyleOfWordsGet(seg.style);
    for (const key of Object.keys(style)) keyAnySet.add(key);
    if (styleCommon === undefined) styleCommon = { ...style };
    else for (const key of Object.keys(styleCommon)) if (styleCommon[key] !== style[key]) delete styleCommon[key];
  }
  return { styleCommon: styleCommon ?? {}, keyAnyList: [...keyAnySet].sort(), isStylable: styleCommon !== undefined };
}

// the segment a word of the text lies in: { start, end, style } (bare offsets), or undefined
// past the end
export function cellStyleSegAtGet(segList, index) {
  let offset = 0;
  for (const seg of segList ?? []) {
    if (index >= offset && index < offset + seg.text.length) return { start: offset, end: offset + seg.text.length, style: seg.style };
    offset += seg.text.length;
  }
  return undefined;
}

// ---------- the caret between two segments ----------
//
// a caret stands between two characters, and where two segments meet it belongs to one of
// them: what is typed there takes that segment's style. which one is its side:
//
//   abc|DEF      'before': with abc (plain)      'after': with DEF (styled)
//
// the style of the word before the caret and of the word after it; undefined where there is
// no word on that side of it on its line: the start or the end of the text, a line break, a
// token (rangeSkipList).
//
// a line break may be one of a value typed in place, whose words hold line breaks: a caret
// beside it is in the value all the same (the end of a line of it, the start of one, an empty
// line of it), though no word is on that side. valueBefore, valueAfter: the key of the value
// whose line break stands on that side ('' none)
//
//   the value v1 "abc⏎⏎def"      abc|⏎    before: v1's style, after: no word, valueAfter v1
//                                 ⏎|⏎      no word on either side, valueBefore and valueAfter v1
export function cellStyleCaretStyleGet(segList, offset, { rangeSkipList = [] } = {}) {
  const sideAt = (index) => {
    if (index < 0) return {};
    let segOffset = 0;
    for (const seg of segList ?? []) {
      if (index < segOffset + seg.text.length) {
        if (seg.text[index - segOffset] === '\n') return { valueKey: cellStyleValueKeyGet(seg.style) };
        if (rangeListHolds(rangeSkipList, index)) return {};
        return { style: cellStyleClean(seg.style) };
      }
      segOffset += seg.text.length;
    }
    return {};
  };
  const before = sideAt(offset - 1);
  const after = sideAt(offset);
  return { before: before.style, after: after.style, valueBefore: before.valueKey ?? '', valueAfter: after.valueKey ?? '' };
}

// the side a caret takes where nothing says another: with the word before it, as a typed text
// goes on in the style it was typed in; with the word after it where no word is before it (the
// start of a line, after a token). no word on either side: with the value whose line break is
// before it (an empty line of a value, the line after its last line break)
export function cellStyleCaretSideDefaultGet(caretStyle) {
  if (caretStyle.before !== undefined) return 'before';
  if (caretStyle.after !== undefined) return 'after';
  return caretStyle.valueBefore ? 'before' : 'after';
}

// the style of what is typed at a caret of a side: the word's on that side; where no word is,
// words of the value whose line break stands there, else none
export function cellStyleCaretInsertStyleGet(caretStyle, side) {
  const style = side === 'after' ? caretStyle.after : caretStyle.before;
  if (style !== undefined) return style;
  const valueKey = side === 'after' ? caretStyle.valueAfter : caretStyle.valueBefore;
  return valueKey ? { [CELL_VALUE_KEY]: valueKey } : {};
}

// whether the two sides of a caret differ: typing there depends on its side, and an arrow
// first changes the side, then moves. beside a line break inside a value of words only they do
// not: both sides are words of the value
export function cellStyleCaretIsBetween(caretStyle) {
  return !cellStyleIsSame(cellStyleCaretInsertStyleGet(caretStyle, 'before'), cellStyleCaretInsertStyleGet(caretStyle, 'after'));
}

// ---------- what was typed ----------

// the part of a text that is new after a change that left the caret at its end (a character
// typed, a text pasted, a composition ended): { start, end } in the new text, start also being
// where the change began in the old one; lengthOld: how many characters of the old text it
// replaced. undefined when the text after the caret is not how the old text ended (the caret
// is not at the end of what changed)
export function cellStyleInsertRangeGet(textOld, textNew, caretNew) {
  const tail = textNew.slice(caretNew);
  if (tail.length > textOld.length || !textOld.endsWith(tail)) return undefined;
  const headOld = textOld.slice(0, textOld.length - tail.length);
  const headNew = textNew.slice(0, caretNew);
  let start = 0;
  const limit = Math.min(headOld.length, headNew.length);
  while (start < limit && headOld[start] === headNew[start]) start += 1;
  return { start, end: caretNew, lengthOld: headOld.length - start };
}

// ---------- looks read from the text ----------
//
// words may be drawn, while they are typed, in a style nothing keeps: one their owner reads from
// what the text says (a line that is a heading, drawn bold, as the owner draws it when the text is
// read). such a look is no part of the model: it is never written as markup, no style is set or
// taken by it, and it follows the text as it is typed.
//
//   lookList   [{ start, end, style }]   offsets of the typed text; style: of the style kinds of
//                                         the cell ({ b: true }), under the style the words have

// the looks as a surface draws them: inside the text, with a style, in order, none reaching into
// another (one starting inside the one before it is left out)
export function cellStyleLookListNormalize(lookListInput, length) {
  const lookList = [];
  for (const look of lookListInput ?? []) {
    const start = Math.max(0, Math.min(length, Number(look?.start)));
    const end = Math.max(0, Math.min(length, Number(look?.end)));
    const style = cellStyleClean(look?.style);
    if (!(end > start) || cellStyleSpecWrite(style) === '') continue;
    lookList.push({ start, end, style });
  }
  lookList.sort((a, b) => a.start - b.start || a.end - b.end);
  const apartList = [];
  for (const look of lookList) {
    const last = apartList[apartList.length - 1];
    if (!last || look.start >= last.end) apartList.push(look);
  }
  return apartList;
}

// the pieces segments are drawn in with looks: every segment cut where a look starts or ends
// -> [{ text, style, look }], look: the style read for the piece ({}: none). a value without
// words stays one empty piece
export function cellStyleLookPieceListGet(segList, lookListInput = []) {
  const lookList = cellStyleLookListNormalize(lookListInput, cellStyleSegListLengthGet(segList));
  const pieceList = [];
  let offset = 0;
  let lookIndex = 0;
  for (const seg of segList ?? []) {
    const segEnd = offset + seg.text.length;
    if (seg.text === '') {
      pieceList.push({ text: '', style: seg.style, look: {} });
      continue;
    }
    let from = offset;
    while (from < segEnd) {
      while (lookIndex < lookList.length && lookList[lookIndex].end <= from) lookIndex += 1;
      const look = lookList[lookIndex];
      const isInLook = Boolean(look) && look.start <= from;
      const to = Math.min(segEnd, isInLook ? look.end : look ? look.start : segEnd);
      pieceList.push({ text: seg.text.slice(from - offset, to - offset), style: seg.style, look: isInLook ? look.style : {} });
      from = to;
    }
    offset = segEnd;
  }
  return pieceList;
}

// ---------- the typed text and the text as kept, with values in it ----------
//
// rawOf(key): the token a value stands for, as written ('{{name/jp/last}}')

// the segments of a value of the key, from its text as kept: with the styles of its words
// (isStyled: a value kept with styles, in a cell whose words take them), else its words as they
// are. a value without words is one empty segment, where its words will be
export function cellStyleValueSegListBuild(textInput, key, { isStyled = false } = {}) {
  const text = String(textInput ?? '');
  const segList = [];
  const pieceList = isStyled ? cellStyleSegListRead(text) : [{ text, style: {} }];
  for (const piece of pieceList) segPush(segList, piece.text, valueStyleWith(piece.style, key));
  if (segList.length === 0) segPush(segList, '', { [CELL_VALUE_KEY]: key });
  return cellStyleSegListNormalize(segList);
}

// the text of a value of the key as typed, to be kept: its words wherever they stand, in their
// styles written as markup (isStyled), else as they are
export function cellStyleValueTextGet(segList, key, { isStyled = false } = {}) {
  const pieceList = (segList ?? []).filter((seg) => cellStyleValueKeyGet(seg.style) === key).map((seg) => ({ text: seg.text, style: cellStyleOfWordsGet(seg.style) }));
  return isStyled ? cellStyleTextWrite(pieceList) : pieceList.map((seg) => seg.text).join('');
}

// a value kept with styles as the kit writes it: the same words in the same styles, written as the
// kit writes them (a value written by hand may say its keys in another order)
export function cellStyleValueTextNormalize(textInput) {
  const text = String(textInput ?? '');
  return cellStyleTextIsStyled(text) ? cellStyleTextWrite(cellStyleSegListRead(text)) : text;
}

// the text as kept of a typed text: every value written as its token, once, where its words first
// stand; the rest as the cell keeps words: segments written with their styles (isStyled), or the
// words as they are (a cell whose words take no style: '[[a|b]]' in it is those characters)
export function cellStyleValueTextKeptGet(segList, rawOf, { isStyled = true } = {}) {
  const keySeen = new Set();
  const segListKept = [];
  for (const seg of segList ?? []) {
    const key = cellStyleValueKeyGet(seg.style);
    if (!key) {
      segListKept.push(seg);
      continue;
    }
    if (keySeen.has(key)) continue;
    keySeen.add(key);
    segListKept.push({ text: String(rawOf(key) ?? ''), style: {} });
  }
  return isStyled ? cellStyleTextWrite(segListKept) : segListKept.map((seg) => seg.text).join('');
}

// the offsets of a typed text (its values as their words) and of its bare text as kept (its values
// as their tokens), and the places of its values:
//   bareOf(offset)      the bare offset of an offset of the typed text: in the words of a value,
//                       the start of its token (at their end: the end of the token)
//   shownOf(offset)     the offset of the typed text for a bare one: in a token typed as its value,
//                       the start of its words (at the end of the token: the end of its words)
//   valueRangeList      [{ key, start, end, bareStart, bareEnd }]: a value's words, one range for
//                       pieces of it standing together
export function cellStyleValueOffsetMapGet(segList, rawOf) {
  const pieceList = [];
  const keySeen = new Set();
  let shown = 0;
  let bare = 0;
  for (const seg of segList ?? []) {
    const key = cellStyleValueKeyGet(seg.style);
    const length = seg.text.length;
    const lengthBare = !key ? length : keySeen.has(key) ? 0 : String(rawOf(key) ?? '').length;
    if (key) keySeen.add(key);
    pieceList.push({ key, start: shown, end: shown + length, bareStart: bare, bareEnd: bare + lengthBare });
    shown += length;
    bare += lengthBare;
  }
  const valueRangeList = [];
  for (const piece of pieceList) {
    if (!piece.key) continue;
    const last = valueRangeList[valueRangeList.length - 1];
    if (last && last.key === piece.key && last.end === piece.start) {
      last.end = piece.end;
      last.bareEnd = piece.bareEnd;
    } else valueRangeList.push({ ...piece });
  }
  return {
    lengthShown: shown,
    lengthBare: bare,
    valueRangeList,
    bareOf: (offsetInput) => {
      const offset = Math.max(0, Math.min(shown, offsetInput));
      const piece = pieceList.find((one) => one.start <= offset && offset <= one.end);
      if (!piece) return Math.min(bare, offset);
      if (!piece.key) return piece.bareStart + (offset - piece.start);
      return offset === piece.end && piece.end > piece.start ? piece.bareEnd : piece.bareStart;
    },
    shownOf: (offsetInput) => {
      const offset = Math.max(0, Math.min(bare, offsetInput));
      const piece = pieceList.find((one) => one.bareStart <= offset && offset <= one.bareEnd);
      if (!piece) return Math.min(shown, offset);
      if (!piece.key) return piece.start + (offset - piece.bareStart);
      return offset === piece.bareEnd && piece.bareEnd > piece.bareStart ? piece.end : piece.start;
    },
  };
}

// ---------- offsets of the text as kept ----------
//
// a text typed raw (its markup shown) counts its offsets in the text as kept; everything
// else counts in the bare text. the two meet here:
//   bareOf(offsetRaw)            the bare offset of an offset of the text as kept; one inside
//                                the markup of a segment: of the nearest word
//   rawOf(offsetBare, side)      an offset of the text as kept for a bare one. where several
//                                stand for it (the edges of a segment): 'before' the first,
//                                'after' (the default) the last, which is inside the words of
//                                the segment starting there
export function cellStyleOffsetMapGet(textInput) {
  const text = String(textInput ?? '');
  // bareByRaw[r]: how many characters of the bare text stand before the offset r
  const bareByRaw = new Array(text.length + 1);
  let bare = 0;
  let raw = 0;
  const plainFill = (to) => {
    for (; raw < to; raw += 1, bare += 1) bareByRaw[raw] = bare;
  };
  for (const found of segFoundListGet(text)) {
    plainFill(found.start);
    for (; raw < found.wordsStart; raw += 1) bareByRaw[raw] = bare;
    while (raw < found.wordsEnd) {
      bareByRaw[raw] = bare;
      // an escaped character: two written, one read
      if (text[raw] === '\\' && raw + 1 < found.wordsEnd) {
        bareByRaw[raw + 1] = bare;
        raw += 2;
      } else raw += 1;
      bare += 1;
    }
    for (; raw < found.end; raw += 1) bareByRaw[raw] = bare;
  }
  plainFill(text.length);
  bareByRaw[text.length] = bare;
  const lengthBare = bare;
  return {
    lengthBare,
    bareOf: (offsetRaw) => bareByRaw[Math.max(0, Math.min(text.length, offsetRaw))],
    rawOf: (offsetBare, side = 'after') => {
      const wanted = Math.max(0, Math.min(lengthBare, offsetBare));
      const first = bareByRaw.indexOf(wanted);
      return side === 'before' ? first : bareByRaw.lastIndexOf(wanted);
    },
  };
}
