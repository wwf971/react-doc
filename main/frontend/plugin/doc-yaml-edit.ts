import {
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  stringify as yamlStringify,
  type Document,
  type Node,
  type Scalar,
  type Pair,
  type YAMLMap,
  type YAMLSeq,
} from 'yaml';
// the line operations themselves, pure (doc-edit-lines.ts re-exports them with what only the server
// has): so this module runs in the server, in the page and in a node process of its own alike
import { lineOperationListApply, textLineListGet, type LineOperation } from '../src/lib/doc-line-operation.ts';

export {
  lineOperationApply, lineOperationListApply, operationLineListGet, textLineListGet,
} from '../src/lib/doc-line-operation.ts';
export type { LineOperation } from '../src/lib/doc-line-operation.ts';

// Changing a yaml file in place, as line operations (doc-edit-lines.ts).
// Shared by every write of the page into a yaml file it did not author: a
// side-panel label (doc-side-panel-text.ts), a value of a config declaration
// of the doc page (doc-edit-server.ts, route config/value), an item of a side panel moved
// within its list, into another list, or into another file
// (doc-side-panel-move.ts).
//
// The file is never rebuilt from its parsed object: that would drop the
// comments, requote what the author wrote, and reorder nothing predictably.
// Instead the parsed document only tells where a value is (yaml keeps the
// character range of every node); the lines holding that value are rebuilt
// around the new text, or new lines are inserted into the mapping that
// should hold the key, and every other line of the file stays byte for
// byte as it was.
//
// two levels of operations:
//   a value     yamlValueSetOperationBuild, nodeReplaceBuild, linesInsertBuild:
//               the lines of one scalar or one key
//   an item     yamlSeqItemLinesGet, yamlSeqItemRemoveBuild, yamlSeqItemInsertBuild,
//   of a list   yamlLinesIndentShift: the lines of one item of a block sequence,
//               with the comments that belong to it, taken out of its list and
//               put into another list at another indentation; the lists may be
//               in two files. lineOperationListApply applies the operations
//               of one file together.
//   a whole     yamlTextUpdateBuild: the file made to hold a new value, only
//   value       what differs rewritten (the operations above, recursively)
//
// Public: `@wwf971/react-doc/yaml-edit` (package.json exports) is this module,
// for whatever else edits a yaml file a person keeps (db-migration-tool runs
// yamlTextUpdateBuild through doc-yaml-runner.ts).

// ---------- a value, written as yaml text on one line ----------

// one yaml scalar on one line: plain when yaml writes it plain, otherwise
// quoted. yaml's own stringify decides what needs quoting ("a: b", "- x",
// "12", a leading space); folding is off so the scalar never wraps.
export function yamlScalarTextBuild(text: string): string {
  const scalarText = yamlStringify(text, { lineWidth: 0 }).replace(/\n$/, '');
  if (scalarText.includes('\n')) return JSON.stringify(text);
  return scalarText;
}

// a config value as one line of yaml: null, a boolean, a number, a string
// (quoted when needed), or a list of strings as a flow sequence [a, b].
// undefined: the value cannot be written (an object, a nested list).
export function yamlValueTextBuild(value: unknown): string | undefined {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : undefined;
  if (typeof value === 'string') return yamlScalarTextBuild(value);
  if (Array.isArray(value)) {
    if (!value.every((item) => typeof item === 'string')) return undefined;
    return `[${value.map((item) => yamlScalarTextBuild(item)).join(', ')}]`;
  }
  return undefined;
}

// ---------- positions in the source ----------

// the line holding the character at offset: one line per "\n" before it. the
// end offset of a value is at most its line's "\n", which still counts to
// that line.
export function lineIndexOfOffset(source: string, offset: number): number {
  let lineIndex = 0;
  for (let index = 0; index < offset; index++) {
    if (source[index] === '\n') lineIndex++;
  }
  return lineIndex;
}

export function lineOffsetGet(source: string, lineIndex: number): number {
  let offset = 0;
  for (let index = 0; index < lineIndex; index++) {
    offset = source.indexOf('\n', offset) + 1;
  }
  return offset;
}

// the offset right after the last character of a node's text. the range of
// a block scalar ("|", ">"), a block sequence or a block mapping ends after
// its final line break: step back onto its last line.
export function nodeEndOffsetGet(source: string, node: Node): number {
  const [offsetStart, offsetEndRange] = node.range as [number, number, number];
  let offsetEnd = offsetEndRange;
  while (offsetEnd > offsetStart && (source[offsetEnd - 1] === '\n' || source[offsetEnd - 1] === '\r')) offsetEnd--;
  return offsetEnd;
}

// the column a node starts at (its indentation when it starts its line)
export function nodeColumnGet(source: string, node: Node): number {
  const [offsetStart] = node.range as [number, number, number];
  return offsetStart - lineOffsetGet(source, lineIndexOfOffset(source, offsetStart));
}

// the 1-based line number right after the line holding the end of a node:
// where lines that follow the node are inserted
export function lineAtAfterNodeGet(source: string, node: Node): number {
  return lineIndexOfOffset(source, nodeEndOffsetGet(source, node)) + 2;
}

// ---------- operations ----------

// the lines holding a node are rebuilt: what precedes the node on its first
// line, the new text, what follows it on its last line (a trailing
// comment). a value written over several lines becomes one line.
export function nodeReplaceBuild(source: string, node: Node, text: string): LineOperation {
  const [offsetStart] = node.range as [number, number, number];
  const offsetEnd = nodeEndOffsetGet(source, node);
  const lineList = textLineListGet(source);
  const lineIndexStart = lineIndexOfOffset(source, offsetStart);
  const lineIndexEnd = lineIndexOfOffset(source, offsetEnd);
  const prefix = source.slice(lineOffsetGet(source, lineIndexStart), offsetStart);
  const suffix = source.slice(offsetEnd, lineOffsetGet(source, lineIndexEnd) + lineList[lineIndexEnd].length);
  return {
    action: 'replaceLines',
    lineStart: lineIndexStart + 1,
    lineEnd: lineIndexEnd + 1,
    text: `${prefix}${text}${suffix}`,
  };
}

// "key: value" lines inserted before line lineAt, indented by indent spaces
export function linesInsertBuild(lineAt: number, lineList: string[]): LineOperation {
  return { action: 'insertLines', lineAt, text: lineList.join('\n') };
}

// ---------- setting a value by key path ----------

export type YamlValueSetResult =
  | { code: 0; data: { operation: LineOperation }; message: '' }
  | { code: -1; data: null; message: string };

// the operation that gives keyPath the value, written as valueText:
//   the key exists with a scalar or a sequence   its lines are rebuilt
//   the key is missing                           a "key: value" line is added
//                                                at the end of its mapping
//   mappings on the way are missing              they are added too, nested
//   a mapping on the way is written empty        ("compConfig:" alone) its
//                                                lines are added below it
// a number in keyPath steps into an item of a block list: ['config', 1, 'Key']
// is the key "Key" of the second item of the list "config". the item must
// exist and be a block mapping; items are never added.
// refused: a file that does not parse or whose root is not a block mapping,
// a key path through a flow mapping ({ a: 1 }) or a flow list, through a
// value that is not a mapping, a missing list item, a key that holds a
// mapping itself.
export function yamlValueSetOperationBuild(source: string, keyPath: (string | number)[], valueText: string): YamlValueSetResult {
  if (keyPath.length === 0) return { code: -1, data: null, message: 'the key path is empty' };
  const document = parseDocument(source);
  if (document.errors.length > 0) {
    return { code: -1, data: null, message: `the file does not parse: ${document.errors[0].message}` };
  }
  const root = document.contents;
  if (!isMap(root)) return { code: -1, data: null, message: 'the file is not a yaml mapping' };
  if (root.flow) return { code: -1, data: null, message: 'the file is written as a flow mapping; write it over several lines first' };
  const indentUnit = indentUnitGet(source, root);

  let mapping: YAMLMap = root;
  for (let index = 0; index < keyPath.length; index++) {
    const key = keyPath[index];
    const isLast = index === keyPath.length - 1;
    const pathText = keyPath.slice(0, index + 1).join('.');
    if (typeof key === 'number') {
      return { code: -1, data: null, message: `"${pathText}": a list item is named where a key is expected` };
    }
    const pair = mapping.items.find((item) => isScalar(item.key) && String(item.key.value) === key) as Pair<Node, Node | null> | undefined;

    if (!pair) {
      // the rest of the path is new: nested lines at the end of this mapping
      const keyListRest = keyPath.slice(index);
      if (keyListRest.some((step) => typeof step === 'number')) {
        return { code: -1, data: null, message: `"${pathText}" is missing; list items are not added` };
      }
      const indent = mappingChildIndentGet(source, mapping, indentUnit);
      const lineAt = mappingEndLineAtGet(source, mapping);
      const lineList = pathLineListBuild(keyListRest as string[], valueText, indent, indentUnit);
      return { code: 0, data: { operation: linesInsertBuild(lineAt, lineList) }, message: '' };
    }

    const valueNode = pair.value;
    if (isLast) {
      if (isMap(valueNode)) return { code: -1, data: null, message: `"${pathText}" holds a mapping, not a value` };
      if (valueNode === null || !Array.isArray(valueNode.range)) {
        return { code: -1, data: null, message: `the value of "${pathText}" has no position in the file` };
      }
      if (isScalar(valueNode) && valueNodeIsEmpty(source, valueNode)) {
        // "key:" with nothing after it: the value goes on the key's line
        return { code: 0, data: { operation: keyLineValueSetBuild(source, pair.key, valueText) }, message: '' };
      }
      return { code: 0, data: { operation: nodeReplaceBuild(source, valueNode, valueText) }, message: '' };
    }

    if (isMap(valueNode)) {
      if (valueNode.flow) {
        return { code: -1, data: null, message: `"${pathText}" is written as a flow mapping; write it over several lines first` };
      }
      mapping = valueNode;
      continue;
    }
    if (isSeq(valueNode) && typeof keyPath[index + 1] === 'number') {
      // a list on the way: the item it names is the next mapping
      const itemIndex = keyPath[index + 1] as number;
      const pathTextItem = keyPath.slice(0, index + 2).join('.');
      if (valueNode.flow) {
        return { code: -1, data: null, message: `"${pathText}" is written as a flow list; write it over several lines first` };
      }
      const item = valueNode.items[itemIndex];
      if (!isMap(item)) {
        return { code: -1, data: null, message: `"${pathTextItem}" is not a mapping item of the list` };
      }
      if (item.flow) {
        return { code: -1, data: null, message: `"${pathTextItem}" is written as a flow mapping; write it over several lines first` };
      }
      if (index + 1 === keyPath.length - 1) {
        return { code: -1, data: null, message: `"${pathTextItem}" holds a mapping, not a value` };
      }
      mapping = item;
      index += 1;
      continue;
    }
    if (isScalar(valueNode) && valueNodeIsEmpty(source, valueNode)) {
      // "compConfig:" written without a value: the nested lines go right below
      const keyListRest = keyPath.slice(index + 1);
      if (keyListRest.some((step) => typeof step === 'number')) {
        return { code: -1, data: null, message: `"${pathText}" is empty; list items are not added` };
      }
      const indent = nodeColumnGet(source, pair.key) + indentUnit;
      const lineAt = lineAtAfterNodeGet(source, pair.key);
      const lineList = pathLineListBuild(keyListRest as string[], valueText, indent, indentUnit);
      return { code: 0, data: { operation: linesInsertBuild(lineAt, lineList) }, message: '' };
    }
    return { code: -1, data: null, message: `"${pathText}" is not a mapping` };
  }
  return { code: -1, data: null, message: 'the key path was not resolved' };
}

// the value at keyPath as plain data, undefined when the path is not there
// or the file does not parse. a number in keyPath names a list item
export function yamlValueGet(source: string, keyPath: (string | number)[]): unknown {
  const document = parseDocument(source);
  if (document.errors.length > 0) return undefined;
  if (!document.hasIn(keyPath)) return undefined;
  const node = document.getIn(keyPath, true);
  if (node === undefined) return undefined;
  if (isScalar(node) || isSeq(node) || isMap(node)) return node.toJSON();
  return node;
}

// a scalar with no text in the source: "key:" followed by nothing (an
// implicit null). an explicit "null" or "~" has text and is not empty.
function valueNodeIsEmpty(source: string, node: Node): boolean {
  if (!Array.isArray(node.range)) return true;
  const [offsetStart, offsetEnd] = node.range as [number, number, number];
  return source.slice(offsetStart, offsetEnd).trim() === '';
}

// the line of "key: value" rebuilt with another value written on it (or
// none: valueText ''), keeping what precedes the colon and a trailing
// comment: "key:" alone gets its value, "key: []" loses it. for a value
// written on the key's line only (a scalar, a flow collection): a block
// value below the key is not touched.
export function keyLineValueSetBuild(source: string, keyNode: Node, valueText: string): LineOperation {
  const lineIndex = lineIndexOfOffset(source, (keyNode.range as [number, number, number])[0]);
  const line = textLineListGet(source)[lineIndex];
  const indexColon = line.indexOf(':', nodeColumnGet(source, keyNode));
  const before = line.slice(0, indexColon + 1);
  const after = line.slice(indexColon + 1);
  const indexComment = after.search(/(^|\s)#/);
  const comment = indexComment >= 0 ? ` ${after.slice(indexComment).trim()}` : '';
  const value = valueText === '' ? '' : ` ${valueText}`;
  return { action: 'replaceLines', lineStart: lineIndex + 1, lineEnd: lineIndex + 1, text: `${before}${value}${comment}` };
}

// ---------- an item of a block sequence ----------
//
// the lines of an item are the lines from its "-" to the end of its value,
// with the comments that belong to it:
//   - the comment lines right above the "-", at the column of the "-"
//     (what the author wrote about the item), and
//   - the comment lines right after its value, indented deeper than the "-"
//     (still inside the item's body).
// a blank line ends either run: a blank line separates, it belongs to no item.
//
//     # about a                 <- lines of item a
//     - doc: a.md               <-
//       text: A                 <-
//       # inside a              <-
//
//     - doc: b.md

export type YamlSeqItemLines = {
  // 1-based, inclusive
  lineStart: number;
  lineEnd: number;
  // the column of the item's "-"
  column: number;
};

export type YamlEditResult<T> =
  | { code: 0; data: T; message: '' }
  | { code: -1; data: null; message: string };

function resultFail(message: string): { code: -1; data: null; message: string } {
  return { code: -1, data: null, message };
}

export function yamlSeqItemLinesGet(source: string, seq: YAMLSeq, index: number): YamlEditResult<YamlSeqItemLines> {
  if (seq.flow) return resultFail('the list is written in flow form ([a, b]); write it over several lines first');
  const item = seq.items[index] as Node | null | undefined;
  if (!item || !Array.isArray(item.range)) return resultFail(`the list has no item ${index}`);
  const lineList = textLineListGet(source);

  // the "-" is the first character before the item's value, possibly on an
  // earlier line ("-" alone, the value on the next line)
  let offsetDash = (item.range as [number, number, number])[0] - 1;
  while (offsetDash >= 0 && /\s/.test(source[offsetDash])) offsetDash--;
  if (offsetDash < 0 || source[offsetDash] !== '-') {
    return resultFail('the item is not written as "- ..." (a comment between the "-" and its value?)');
  }
  const lineIndexDash = lineIndexOfOffset(source, offsetDash);
  const column = offsetDash - lineOffsetGet(source, lineIndexDash);
  if (lineList[lineIndexDash].slice(0, column).trim() !== '') {
    return resultFail('the item shares its line with other content ("- - x", "key: - x")');
  }

  let lineIndexStart = lineIndexDash;
  while (lineIndexStart > 0 && lineIsCommentAt(lineList[lineIndexStart - 1], (indent) => indent === column)) {
    lineIndexStart--;
  }
  let lineIndexEnd = lineIndexOfOffset(source, nodeEndOffsetGet(source, item));
  const itemNext = seq.items[index + 1] as Node | undefined;
  const lineIndexLimit = itemNext && Array.isArray(itemNext.range)
    ? lineIndexOfOffset(source, (itemNext.range as [number, number, number])[0])
    : lineList.length;
  while (lineIndexEnd + 1 < lineIndexLimit && lineIsCommentAt(lineList[lineIndexEnd + 1], (indent) => indent > column)) {
    lineIndexEnd++;
  }
  if (itemNext && lineIndexEnd >= lineIndexLimit) return resultFail('the item ends on the line of the next item');
  return { code: 0, data: { lineStart: lineIndexStart + 1, lineEnd: lineIndexEnd + 1, column }, message: '' };
}

// a comment line ("  # ...") whose indentation the test accepts
function lineIsCommentAt(line: string | undefined, isIndentAccepted: (indent: number) => boolean): boolean {
  if (line === undefined) return false;
  const indent = line.length - line.trimStart().length;
  return line.trimStart().startsWith('#') && isIndentAccepted(indent);
}

// the lines moved delta columns to the right (a negative delta: to the left,
// by at most the spaces a line starts with). blank lines stay empty.
export function yamlLinesIndentShift(lineList: string[], delta: number): string[] {
  return lineList.map((line) => {
    if (line.trim() === '') return '';
    if (delta >= 0) return `${' '.repeat(delta)}${line}`;
    const indent = line.length - line.trimStart().length;
    return line.slice(Math.min(indent, -delta));
  });
}

// how far the file indents the "-" of a list below its key: 0 for
//   tree:
//   - doc: a
// and 2 for "  - doc: a". the first block list with items tells; 2 when none does
export function yamlSeqIndentOffsetGet(source: string, document: Document): number {
  let offset: number | undefined;
  const visit = (node: unknown) => {
    if (offset !== undefined) return;
    if (isMap(node)) {
      for (const pair of node.items as Pair<Node, Node | null>[]) {
        const value = pair.value;
        if (isSeq(value) && !value.flow && value.items.length > 0 && Array.isArray(pair.key?.range)) {
          const lines = yamlSeqItemLinesGet(source, value, 0);
          if (lines.code === 0) {
            offset = lines.data.column - nodeColumnGet(source, pair.key);
            return;
          }
        }
        visit(value);
        if (offset !== undefined) return;
      }
    } else if (isSeq(node)) {
      for (const item of node.items) visit(item);
    }
  };
  visit(document.contents);
  return offset !== undefined && offset >= 0 ? offset : 2;
}

// removing item index of the list at seqPath. a list that becomes empty is
// written "key: []" on its key's line, so a folder stays a folder (and a
// side panel keeps its "tree"). when the item stands between two blank
// lines, one of them goes with it, so the gap stays one line.
//   data.itemLines   where the item was, for the caller that moves it
//   data.lineList    the item's lines, as they are in the file
export function yamlSeqItemRemoveBuild(
  source: string,
  document: Document,
  seqPath: (string | number)[],
  index: number,
): YamlEditResult<{ operationList: LineOperation[]; itemLines: YamlSeqItemLines; lineList: string[] }> {
  const seq = document.getIn(seqPath, true);
  if (!isSeq(seq)) return resultFail(`no list at ${JSON.stringify(seqPath)}`);
  const itemLinesResult = yamlSeqItemLinesGet(source, seq, index);
  if (itemLinesResult.code !== 0) return itemLinesResult;
  const itemLines = itemLinesResult.data;
  const lineListFile = textLineListGet(source);
  const lineList = lineListFile.slice(itemLines.lineStart - 1, itemLines.lineEnd);

  let lineEndRemoved = itemLines.lineEnd;
  const lineBefore = lineListFile[itemLines.lineStart - 2];
  const lineAfter = lineListFile[itemLines.lineEnd];
  if (lineBefore !== undefined && lineBefore.trim() === '' && lineAfter !== undefined && lineAfter.trim() === '') {
    lineEndRemoved++;
  }
  const operationList: LineOperation[] = [
    { action: 'deleteLines', lineStart: itemLines.lineStart, lineEnd: lineEndRemoved },
  ];
  if (seq.items.length === 1) {
    const keyNode = seqKeyNodeGet(document, seqPath);
    if (!keyNode) return resultFail('the list becomes empty and is not the value of a key');
    operationList.push(keyLineValueSetBuild(source, keyNode, '[]'));
  }
  return { code: 0, data: { operationList, itemLines, lineList }, message: '' };
}

// inserting an item, given as its lines with its "-" at column columnItem,
// into the list at seqPath before its item index (-1, or the length of the
// list: at its end). the lines are moved to the column of the list's items.
// the list need not exist: when seqPath ends with a key of a block mapping
// that has no such key, or whose value is empty ("children:") or an empty
// flow list ("children: []"), the key gets the list, indented the way the
// file indents its lists (yamlSeqIndentOffsetGet); index is then 0 or -1.
export function yamlSeqItemInsertBuild(
  source: string,
  document: Document,
  seqPath: (string | number)[],
  index: number,
  lineList: string[],
  columnItem: number,
): YamlEditResult<{ operationList: LineOperation[] }> {
  const seq = document.getIn(seqPath, true);
  if (isSeq(seq) && seq.items.length > 0) {
    if (seq.flow) return resultFail('the list is written in flow form ([a, b]); write it over several lines first');
    const indexAt = index < 0 ? seq.items.length : index;
    if (indexAt > seq.items.length) return resultFail(`the list has ${seq.items.length} items, no place ${indexAt}`);
    const itemFirst = yamlSeqItemLinesGet(source, seq, 0);
    if (itemFirst.code !== 0) return itemFirst;
    const itemAt = yamlSeqItemLinesGet(source, seq, Math.min(indexAt, seq.items.length - 1));
    if (itemAt.code !== 0) return itemAt;
    const lineAt = indexAt < seq.items.length ? itemAt.data.lineStart : itemAt.data.lineEnd + 1;
    const lineListShifted = yamlLinesIndentShift(lineList, itemFirst.data.column - columnItem);
    return { code: 0, data: { operationList: [linesInsertBuild(lineAt, lineListShifted)] }, message: '' };
  }

  if (index > 0) return resultFail(`the list is empty, no place ${index}`);
  const key = seqPath[seqPath.length - 1];
  const mapping = document.getIn(seqPath.slice(0, -1), true);
  if (typeof key !== 'string' || !isMap(mapping)) return resultFail(`no mapping to hold "${String(key)}" at ${JSON.stringify(seqPath)}`);
  if (mapping.flow) return resultFail('the item is written as a flow mapping ({ a: 1 }); write it over several lines first');
  const pair = mapping.items.find((item) => isScalar(item.key) && String(item.key.value) === key) as Pair<Node, Node | null> | undefined;
  const seqIndentOffset = yamlSeqIndentOffsetGet(source, document);

  if (pair) {
    const value = pair.value;
    const isValueEmpty = value === null || (isScalar(value) && valueNodeIsEmpty(source, value));
    const isValueListEmpty = isSeq(value) && value.items.length === 0;
    if (!isValueEmpty && !isValueListEmpty) return resultFail(`"${key}" holds a value that is not a list`);
    const lineIndexKey = lineIndexOfOffset(source, (pair.key.range as [number, number, number])[0]);
    const columnKey = nodeColumnGet(source, pair.key);
    const lineListShifted = yamlLinesIndentShift(lineList, columnKey + seqIndentOffset - columnItem);
    const operationList: LineOperation[] = [];
    if (isValueListEmpty) operationList.push(keyLineValueSetBuild(source, pair.key, ''));
    operationList.push(linesInsertBuild(lineIndexKey + 2, lineListShifted));
    return { code: 0, data: { operationList }, message: '' };
  }

  const pairFirst = mapping.items[0] as Pair<Node, Node | null> | undefined;
  if (!pairFirst || !Array.isArray(pairFirst.key?.range)) return resultFail('the mapping has no key to align the list with');
  const columnKey = nodeColumnGet(source, pairFirst.key);
  const lineListShifted = yamlLinesIndentShift(lineList, columnKey + seqIndentOffset - columnItem);
  const lineAt = lineAtAfterNodeGet(source, mapping);
  return {
    code: 0,
    data: { operationList: [linesInsertBuild(lineAt, [`${' '.repeat(columnKey)}${yamlScalarTextBuild(key)}:`, ...lineListShifted])] },
    message: '',
  };
}

// removing one key of a block mapping with its value: from the key's line
// (and the comment lines right above it, at its column) to the end of its
// value (and the comment lines after it, indented deeper). a key that
// starts an item of a list ("- alias: a") hands the "- " to the next line
// of the item, so the item stays one item:
//   - alias: a          - dir: ../a
//     dir: ../a    ->     sidePanel: main
//     sidePanel: main
// refused: a missing key, a flow mapping, the only key of its mapping (the
// mapping would be empty), a file that does not parse.
export function yamlMapKeyRemoveBuild(
  source: string,
  document: Document,
  keyPath: (string | number)[],
): YamlEditResult<{ operationList: LineOperation[] }> {
  if (document.errors.length > 0) return resultFail(`the file does not parse: ${document.errors[0].message}`);
  const key = keyPath[keyPath.length - 1];
  const mapping = keyPath.length === 1 ? document.contents : document.getIn(keyPath.slice(0, -1), true);
  if (typeof key !== 'string' || !isMap(mapping)) return resultFail(`no mapping holds "${String(key)}" at ${JSON.stringify(keyPath)}`);
  if (mapping.flow) return resultFail('the mapping is written in flow form ({ a: 1 }); write it over several lines first');
  const pairIndex = mapping.items.findIndex((item) => isScalar(item.key) && String(item.key.value) === key);
  if (pairIndex < 0) return resultFail(`"${keyPath.join('.')}" is not in the file`);
  if (mapping.items.length === 1) return resultFail(`"${keyPath.join('.')}" is the only key of its mapping, which would be empty`);
  const pair = mapping.items[pairIndex] as Pair<Node, Node | null>;
  if (!Array.isArray(pair.key?.range)) return resultFail(`"${keyPath.join('.')}" has no position in the file`);
  const lineList = textLineListGet(source);
  const column = nodeColumnGet(source, pair.key);
  const lineIndexKey = lineIndexOfOffset(source, (pair.key.range as [number, number, number])[0]);
  let lineIndexEnd = lineIndexOfOffset(source, nodeEndOffsetGet(source, (pair.value && Array.isArray(pair.value.range)) ? pair.value : pair.key));
  const pairNext = mapping.items[pairIndex + 1] as Pair<Node, Node | null> | undefined;
  const lineIndexLimit = pairNext && Array.isArray(pairNext.key?.range)
    ? lineIndexOfOffset(source, (pairNext.key.range as [number, number, number])[0])
    : lineList.length;
  while (lineIndexEnd + 1 < lineIndexLimit && lineIsCommentAt(lineList[lineIndexEnd + 1], (indent) => indent > column)) {
    lineIndexEnd++;
  }
  const prefix = lineList[lineIndexKey].slice(0, column);
  if (prefix.trim() === '') {
    let lineIndexStart = lineIndexKey;
    while (lineIndexStart > 0 && lineIsCommentAt(lineList[lineIndexStart - 1], (indent) => indent === column)) lineIndexStart--;
    return { code: 0, data: { operationList: [{ action: 'deleteLines', lineStart: lineIndexStart + 1, lineEnd: lineIndexEnd + 1 }] }, message: '' };
  }
  // the key shares its line with "- ": the next line of the item takes it
  let lineIndexNext = lineIndexEnd + 1;
  while (lineIndexNext < lineList.length && lineList[lineIndexNext].trim() === '') lineIndexNext++;
  const lineNext = lineList[lineIndexNext];
  if (lineNext === undefined || lineNext.slice(0, column).trim() !== '' || lineNext.length <= column) {
    return resultFail(`the item of "${keyPath.join('.')}" has no line after it at the column of its keys`);
  }
  return {
    code: 0,
    data: {
      operationList: [{ action: 'replaceLines', lineStart: lineIndexKey + 1, lineEnd: lineIndexNext + 1, text: `${prefix}${lineNext.slice(column)}` }],
    },
    message: '',
  };
}

// the key a list is the value of, when it is one
function seqKeyNodeGet(document: Document, seqPath: (string | number)[]): Node | undefined {
  const key = seqPath[seqPath.length - 1];
  const mapping = document.getIn(seqPath.slice(0, -1), true);
  if (typeof key !== 'string' || !isMap(mapping)) return undefined;
  const pair = mapping.items.find((item) => isScalar(item.key) && String(item.key.value) === key) as Pair<Node, Node | null> | undefined;
  return pair && Array.isArray(pair.key?.range) ? pair.key : undefined;
}

// "a:", "  b:", "    c: value" for the path [a, b, c], from indent on
function pathLineListBuild(keyList: string[], valueText: string, indent: number, indentUnit: number): string[] {
  return keyList.map((key, index) => {
    const prefix = ' '.repeat(indent + index * indentUnit);
    const keyText = yamlScalarTextBuild(key);
    return index === keyList.length - 1 ? `${prefix}${keyText}: ${valueText}` : `${prefix}${keyText}:`;
  });
}

// the column of the keys of a mapping; for a mapping without items, the
// column its parent key would give its children
function mappingChildIndentGet(source: string, mapping: YAMLMap, indentUnit: number): number {
  const pairFirst = mapping.items[0] as Pair<Node, Node | null> | undefined;
  if (pairFirst && Array.isArray(pairFirst.key.range)) return nodeColumnGet(source, pairFirst.key);
  if (Array.isArray(mapping.range)) return nodeColumnGet(source, mapping);
  return indentUnit;
}

// the line number right after the last line of a mapping (its last value, or
// the comment on that value's line)
function mappingEndLineAtGet(source: string, mapping: YAMLMap): number {
  if (mapping.items.length === 0 || !Array.isArray(mapping.range)) {
    return textLineListGet(source).length + 1;
  }
  return lineAtAfterNodeGet(source, mapping);
}

// how far the file indents a nested mapping: the first pair whose value is a
// block mapping with keys tells; 2 when none does
function indentUnitGet(source: string, root: YAMLMap): number {
  for (const pair of root.items as Pair<Node, Node | null>[]) {
    const valueNode = pair.value;
    if (!isMap(valueNode) || valueNode.flow || valueNode.items.length === 0) continue;
    const pairChild = valueNode.items[0] as Pair<Node, Node | null>;
    if (!Array.isArray(pairChild.key.range) || !Array.isArray(pair.key.range)) continue;
    const unit = nodeColumnGet(source, pairChild.key) - nodeColumnGet(source, pair.key);
    if (unit > 0) return unit;
  }
  return 2;
}

// ---------- a list of strings ----------

// the operations that make the list at keyPath hold valueList (strings),
// keeping the author's comments: item by item, an entry that changed is
// rewritten in place (nodeReplaceBuild, its trailing comment kept), extra
// entries are appended as "- x" lines at the column of the list, entries
// past the new end are deleted with the comment lines that belong to them.
// a missing key, an empty "key:" or a flow list ([a, b]) is written as one
// value (yamlValueSetOperationBuild: a flow list), and so is a list of
// anything but plain strings. the operations are built against source;
// apply them together (lineOperationListApply).
export function yamlStringListSetBuild(
  source: string,
  keyPath: (string | number)[],
  valueList: string[],
): YamlEditResult<{ operationList: LineOperation[] }> {
  if (valueList.length === 0) return resultFail('the list would be empty; an empty list is not written from the page');
  const document = parseDocument(source);
  if (document.errors.length > 0) return resultFail(`the file does not parse: ${document.errors[0].message}`);
  const node = document.hasIn(keyPath) ? document.getIn(keyPath, true) : undefined;
  const isBlockStringList = isSeq(node) && !node.flow && node.items.length > 0
    && node.items.every((item) => isScalar(item) && typeof item.value === 'string');
  if (!isBlockStringList) {
    const valueText = yamlValueTextBuild(valueList);
    if (valueText === undefined) return resultFail('the list is not a list of strings');
    const result = yamlValueSetOperationBuild(source, keyPath, valueText);
    if (result.code !== 0) return resultFail(result.message);
    return { code: 0, data: { operationList: [result.data.operation] }, message: '' };
  }
  const seq = node as YAMLSeq;
  const itemList = seq.items as Scalar[];
  const operationList: LineOperation[] = [];
  const countKept = Math.min(itemList.length, valueList.length);
  for (let index = 0; index < countKept; index++) {
    if (itemList[index].value === valueList[index]) continue;
    operationList.push(nodeReplaceBuild(source, itemList[index], yamlScalarTextBuild(valueList[index])));
  }
  if (valueList.length > itemList.length) {
    const itemLast = yamlSeqItemLinesGet(source, seq, itemList.length - 1);
    if (itemLast.code !== 0) return itemLast;
    const indent = ' '.repeat(itemLast.data.column);
    operationList.push(linesInsertBuild(
      itemLast.data.lineEnd + 1,
      valueList.slice(itemList.length).map((value) => `${indent}- ${yamlScalarTextBuild(value)}`),
    ));
  }
  for (let index = valueList.length; index < itemList.length; index++) {
    const lines = yamlSeqItemLinesGet(source, seq, index);
    if (lines.code !== 0) return lines;
    operationList.push({ action: 'deleteLines', lineStart: lines.data.lineStart, lineEnd: lines.data.lineEnd });
  }
  return { code: 0, data: { operationList }, message: '' };
}

// ---------- a whole value written into a file ----------
//
// yamlTextUpdateBuild(source, value): the text of the file made to hold value,
// with only what differs rewritten. Every other line stays byte for byte as it
// was: the comments, the order of the keys, the quoting, the blank lines, the
// way the lists are indented. It walks the file and the value together:
//
//   a scalar changed              its lines rebuilt around the new text
//                                 (nodeReplaceBuild: a trailing comment kept)
//   a key of a block mapping      its value walked; a key gone removed with its
//                                 comments (yamlMapKeyRemoveBuild); a key new
//                                 inserted after the key before it in the value
//   an item of a block list       matched to an item of the value by its "id"
//                                 (else "key") when every item of both has one,
//                                 else by its place; walked in place; an item
//                                 gone removed with its comments, a new one
//                                 inserted where the value has it, one moved
//                                 taken with its comments to its new place
//   a flow collection changed     written again in flow form on its line
//                                 ({ a: 1 }) while it fits flowLineMax
//   anything else                 the node rewritten whole as block lines in its
//                                 place: another type (a scalar become a mapping),
//                                 a multi-line string, a mapping that keeps none
//                                 of its keys, a list emptied or filled, changes
//                                 whose lines would overlap. Comments inside it
//                                 are lost (said in rewriteList); those above and
//                                 after it stay
//
// The result is parsed again and must read as value; otherwise the whole file
// is written as yaml (rewriteList [''] ) and checked again, and refused when
// even that does not read back. Refused too: a file that does not parse, more
// than one document, a value that is not plain data.

export type YamlTextUpdateOption = {
  // how the file is read and a new value written: '1.2', yaml's core schema
  // (the default, how the page reads its files), or '1.1' (what PyYAML reads:
  // a string "yes" is quoted, since 1.1 reads yes as true)
  version?: '1.1' | '1.2';
  // a time (2026-11-30) is read and written as text, never as a timestamp: for
  // a reader that keeps times as strings (db-migration-tool's backend)
  isTimeText?: boolean;
  // the longest line a changed flow collection stays flow on; longer, it is
  // written as block lines
  flowLineMax?: number;
};

export type YamlTextUpdateData = {
  text: string;
  operationList: LineOperation[];
  isChanged: boolean;
  // the key paths (a.b.0) of the nodes rewritten whole, where comments inside
  // were lost; '' for the whole file
  rewriteList: string[];
};

type UpdateOption = Required<YamlTextUpdateOption>;

type UpdateContext = {
  source: string;
  document: Document;
  lineList: string[];
  option: UpdateOption;
  indentUnit: number;
  seqIndentOffset: number;
  rewriteList: string[];
};

type UpdateSlot =
  | { kind: 'root' }
  | { kind: 'pair'; pair: Pair<Node, Node | null> }
  | { kind: 'item'; seq: YAMLSeq; index: number };

type KeyPath = (string | number)[];

export function yamlTextUpdateBuild(source: string, value: unknown, option: YamlTextUpdateOption = {}): YamlEditResult<YamlTextUpdateData> {
  const optionFull: UpdateOption = { version: option.version ?? '1.2', isTimeText: option.isTimeText ?? false, flowLineMax: option.flowLineMax ?? 100 };
  const why = plainValueWhyNot(value, '');
  if (why) return resultFail(why);
  const document = parseDocument(source, schemaOptionOf(optionFull));
  if (document.errors.length > 0) return resultFail(`the file does not parse: ${document.errors[0].message}`);
  const root = document.contents as Node | null;
  const context: UpdateContext = {
    source,
    document,
    lineList: textLineListGet(source),
    option: optionFull,
    indentUnit: isMap(root) && !root.flow ? indentUnitGet(source, root) : 2,
    seqIndentOffset: yamlSeqIndentOffsetGet(source, document),
    rewriteList: [],
  };
  let operationList: LineOperation[];
  if (root === null || !Array.isArray(root.range)) {
    operationList = [rootRewriteBuild(context, value)];
  } else {
    operationList = nodeUpdateBuild(context, root, value, { kind: 'root' }, []) ?? [rootRewriteBuild(context, value)];
  }
  let text = textOfOperationList(source, operationList);
  if (text === undefined || !yamlTextReadsAs(text, value, optionFull)) {
    context.rewriteList = [];
    operationList = [rootRewriteBuild(context, value)];
    text = textOfOperationList(source, operationList) as string;
    if (!yamlTextReadsAs(text, value, optionFull)) return resultFail('the value cannot be written as yaml that reads back as it');
  }
  return { code: 0, data: { text, operationList, isChanged: text !== source, rewriteList: context.rewriteList }, message: '' };
}

// the text of a new file holding value, written the way yamlTextUpdateBuild
// writes what it rewrites
export function yamlTextDumpBuild(value: unknown, option: YamlTextUpdateOption = {}): YamlEditResult<{ text: string }> {
  const optionFull: UpdateOption = { version: option.version ?? '1.2', isTimeText: option.isTimeText ?? false, flowLineMax: option.flowLineMax ?? 100 };
  const why = plainValueWhyNot(value, '');
  if (why) return resultFail(why);
  return { code: 0, data: { text: yamlStringify(value, stringifyOptionOf(optionFull, 2, true)) }, message: '' };
}

function schemaOptionOf(option: UpdateOption): Record<string, unknown> {
  const out: Record<string, unknown> = { version: option.version };
  if (option.isTimeText) {
    out.customTags = (tagList: { tag?: string }[]) => tagList.filter((tag) => tag.tag !== 'tag:yaml.org,2002:timestamp');
  }
  return out;
}

function stringifyOptionOf(option: UpdateOption, indentUnit: number, isSeqIndented: boolean): Record<string, unknown> {
  return { ...schemaOptionOf(option), lineWidth: 0, indent: indentUnit > 0 ? indentUnit : 2, indentSeq: isSeqIndented };
}

function textOfOperationList(source: string, operationList: LineOperation[]): string | undefined {
  if (operationList.length === 1 && operationList[0].action === 'replaceAll') return operationList[0].text;
  try {
    return lineOperationListApply(source, operationList);
  } catch {
    return undefined;
  }
}

function yamlTextReadsAs(text: string, value: unknown, option: UpdateOption): boolean {
  const document = parseDocument(text, schemaOptionOf(option));
  if (document.errors.length > 0) return false;
  return plainValueIsEqual(document.toJS(), value);
}

// ----- plain data

function plainValueWhyNot(value: unknown, path: string): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return '';
  if (typeof value === 'number') return Number.isFinite(value) ? '' : `${path || 'the value'} is a number yaml cannot write (${value})`;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const why = plainValueWhyNot(value[index], path ? `${path}.${index}` : String(index));
      if (why) return why;
    }
    return '';
  }
  if (plainObjectIs(value)) {
    for (const [key, item] of Object.entries(value)) {
      const why = plainValueWhyNot(item, path ? `${path}.${key}` : key);
      if (why) return why;
    }
    return '';
  }
  return `${path || 'the value'} is not plain data (null, a boolean, a number, a string, a list, a mapping)`;
}

function plainObjectIs(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// equal as data: the order of the keys of a mapping does not matter, the
// order of a list does
function plainValueIsEqual(one: unknown, two: unknown): boolean {
  if (one === two) return true;
  if (one instanceof Date || two instanceof Date) return false;
  if (Array.isArray(one) || Array.isArray(two)) {
    if (!Array.isArray(one) || !Array.isArray(two) || one.length !== two.length) return false;
    return one.every((item, index) => plainValueIsEqual(item, two[index]));
  }
  if (plainObjectIs(one) && plainObjectIs(two)) {
    const keyListOne = Object.keys(one);
    if (keyListOne.length !== Object.keys(two).length) return false;
    return keyListOne.every((key) => Object.prototype.hasOwnProperty.call(two, key) && plainValueIsEqual(one[key], two[key]));
  }
  return false;
}

// a value written on the line of its key or of its "-": a scalar but a string
// of several lines, an empty list, an empty mapping
function valueIsInline(value: unknown): boolean {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return true;
  if (typeof value === 'string') return !value.includes('\n');
  if (Array.isArray(value)) return value.length === 0;
  if (plainObjectIs(value)) return Object.keys(value).length === 0;
  return false;
}

function nodeValueOf(context: UpdateContext, node: Node | null): unknown {
  if (node === null) return null;
  return (node as unknown as { toJS: (document: Document) => unknown }).toJS(context.document);
}

function keyPathText(keyPath: KeyPath): string {
  return keyPath.join('.');
}

// ----- writing a value

function inlineTextOf(context: UpdateContext, value: unknown): string {
  return yamlStringify(value, stringifyOptionOf(context.option, context.indentUnit, context.seqIndentOffset > 0)).replace(/\n$/, '');
}

// a collection over lines, at column 0
function blockLinesOf(context: UpdateContext, value: unknown): string[] {
  return textLineListGet(yamlStringify(value, stringifyOptionOf(context.option, context.indentUnit, context.seqIndentOffset > 0)));
}

// a string of several lines as the value of a key at column 0: what follows
// "x: " on the key's line (the indicator of a block scalar: |, |-, |2-) and
// the lines after it, indented for a key at column 0. So the lines, shifted
// as far as the key is, keep the indentation the indicator says
function stringLinesOf(context: UpdateContext, value: string): { header: string; lineList: string[] } {
  const lineList = textLineListGet(yamlStringify({ x: value }, stringifyOptionOf(context.option, context.indentUnit, context.seqIndentOffset > 0)));
  return { header: lineList[0].replace(/^x:\s*/, ''), lineList: lineList.slice(1) };
}

// the lines of an item of a list holding value, its "-" at column
function itemLinesOf(context: UpdateContext, value: unknown, column: number): string[] {
  const pad = ' '.repeat(column);
  if (valueIsInline(value)) return [`${pad}- ${inlineTextOf(context, value)}`];
  if (typeof value === 'string') {
    const lineList = textLineListGet(yamlStringify([value], stringifyOptionOf(context.option, context.indentUnit, context.seqIndentOffset > 0)));
    return [`${pad}${lineList[0]}`, ...yamlLinesIndentShift(lineList.slice(1), column)];
  }
  const lineList = blockLinesOf(context, value);
  return [`${pad}- ${lineList[0]}`, ...yamlLinesIndentShift(lineList.slice(1), column + 2)];
}

// the lines of "key: value", the key at column
function pairLinesOf(context: UpdateContext, key: string, value: unknown, column: number): string[] {
  const lineList = textLineListGet(yamlStringify({ [key]: value }, stringifyOptionOf(context.option, context.indentUnit, context.seqIndentOffset > 0)));
  return yamlLinesIndentShift(lineList, column);
}

// " # comment" when text, the rest of a line, is a comment; '' otherwise
function commentOfRest(text: string): string {
  const trimmed = text.trim();
  return trimmed.startsWith('#') ? ` ${trimmed}` : '';
}

// ----- walking the file and the value together

// the operations making node hold value; null when it cannot be done where
// the node stands (its slot rewrites it, or the caller's)
function nodeUpdateBuild(context: UpdateContext, node: Node | null, value: unknown, slot: UpdateSlot, keyPath: KeyPath): LineOperation[] | null {
  if (plainValueIsEqual(nodeValueOf(context, node), value)) return [];
  if (node !== null && isScalar(node) && valueIsInline(value)) {
    const operation = scalarUpdateBuild(context, node, value, slot);
    if (operation) return [operation];
  } else if (isMap(node) && plainObjectIs(value)) {
    const operationList = node.flow ? flowUpdateBuild(context, node, value) : mapUpdateBuild(context, node, value, keyPath);
    if (operationList) return operationList;
  } else if (isSeq(node) && Array.isArray(value)) {
    const operationList = node.flow ? flowUpdateBuild(context, node, value) : seqUpdateBuild(context, node, value, keyPath);
    if (operationList) return operationList;
  }
  return slotRewriteBuild(context, slot, value, keyPath);
}

// a scalar on one line given another inline value, in place
function scalarUpdateBuild(context: UpdateContext, node: Scalar, value: unknown, slot: UpdateSlot): LineOperation | null {
  if (!Array.isArray(node.range)) return null;
  const text = inlineTextOf(context, value);
  if (valueNodeIsEmpty(context.source, node)) {
    return slot.kind === 'pair' && Array.isArray(slot.pair.key?.range) ? keyLineValueSetBuild(context.source, slot.pair.key, text) : null;
  }
  const isBlockScalar = node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED';
  const [offsetStart] = node.range as [number, number, number];
  const isOneLine = lineIndexOfOffset(context.source, offsetStart) === lineIndexOfOffset(context.source, nodeEndOffsetGet(context.source, node));
  if (isBlockScalar || !isOneLine) return null;
  return nodeReplaceBuild(context.source, node, text);
}

// a flow collection on one line written again in flow form, while it fits,
// spaced inside its brackets as it was ([a, b] or [ a, b ]). An empty one
// ([], {}) is how a block file writes nothing: filled, it is written as lines
function flowUpdateBuild(context: UpdateContext, node: YAMLMap | YAMLSeq, value: unknown): LineOperation[] | null {
  if (!Array.isArray(node.range) || node.items.length === 0) return null;
  const [offsetStart] = node.range as [number, number, number];
  const lineIndexStart = lineIndexOfOffset(context.source, offsetStart);
  if (lineIndexStart !== lineIndexOfOffset(context.source, nodeEndOffsetGet(context.source, node))) return null;
  const isPadded = context.source[offsetStart + 1] === ' ';
  const text = yamlStringify(value, { ...schemaOptionOf(context.option), lineWidth: 0, collectionStyle: 'flow', flowCollectionPadding: isPadded }).replace(/\n$/, '');
  if (text.includes('\n')) return null;
  const operation = nodeReplaceBuild(context.source, node, text);
  if (operation.action !== 'replaceLines' || operation.text.length > context.option.flowLineMax) return null;
  return [operation];
}

function mapUpdateBuild(context: UpdateContext, node: YAMLMap, value: Record<string, unknown>, keyPath: KeyPath): LineOperation[] | null {
  const pairList = node.items as Pair<Node, Node | null>[];
  if (pairList.length === 0) return null;
  if (pairList.some((pair) => !isScalar(pair.key) || !Array.isArray(pair.key.range))) return null;
  const keyListOld = pairList.map((pair) => String((pair.key as Scalar).value));
  if (new Set(keyListOld).size !== keyListOld.length) return null;
  const keyListNew = Object.keys(value);
  const isStaying = (key: string) => keyListOld.includes(key) && Object.prototype.hasOwnProperty.call(value, key);
  if (!keyListOld.some(isStaying)) return null;

  const operationList: LineOperation[] = [];
  for (let index = 0; index < pairList.length; index++) {
    const pair = pairList[index];
    const key = keyListOld[index];
    if (isStaying(key)) {
      const operationListChild = nodeUpdateBuild(context, pair.value, value[key], { kind: 'pair', pair }, [...keyPath, key]);
      if (!operationListChild) return null;
      operationList.push(...operationListChild);
    } else {
      const removal = yamlMapKeyRemoveBuild(context.source, context.document, [...keyPath, key]);
      if (removal.code !== 0) return null;
      operationList.push(...removal.data.operationList);
    }
  }

  const column = nodeColumnGet(context.source, pairList[0].key);
  const indexFirstStaying = keyListOld.findIndex(isStaying);
  for (let indexNew = 0; indexNew < keyListNew.length; indexNew++) {
    const key = keyListNew[indexNew];
    if (keyListOld.includes(key)) continue;
    const keyBefore = [...keyListNew.slice(0, indexNew)].reverse().find(isStaying);
    let lineAt: number;
    if (keyBefore !== undefined) {
      lineAt = pairLineIndexEndGet(context, node, keyListOld.indexOf(keyBefore)) + 2;
    } else {
      const pairFirst = pairList[indexFirstStaying];
      const lineIndexKey = lineIndexOfOffset(context.source, (pairFirst.key.range as [number, number, number])[0]);
      const isKeyFirstOnLine = context.lineList[lineIndexKey].slice(0, column).trim() === '';
      lineAt = isKeyFirstOnLine ? pairLineIndexStartGet(context, node, indexFirstStaying) + 1 : pairLineIndexEndGet(context, node, indexFirstStaying) + 2;
    }
    operationList.push(linesInsertBuild(lineAt, pairLinesOf(context, key, value[key], column)));
  }
  return operationListIsDisjoint(operationList) ? operationList : null;
}

// the first line of a pair (0-based): its key's line, or the comment lines
// right above it at its column
function pairLineIndexStartGet(context: UpdateContext, mapping: YAMLMap, index: number): number {
  const pair = mapping.items[index] as Pair<Node, Node | null>;
  const column = nodeColumnGet(context.source, pair.key);
  let lineIndex = lineIndexOfOffset(context.source, (pair.key.range as [number, number, number])[0]);
  while (lineIndex > 0 && lineIsCommentAt(context.lineList[lineIndex - 1], (indent) => indent === column)) lineIndex--;
  return lineIndex;
}

// the last line of a pair (0-based): the end of its value, and the comment
// lines after it indented deeper than its key
function pairLineIndexEndGet(context: UpdateContext, mapping: YAMLMap, index: number): number {
  const pair = mapping.items[index] as Pair<Node, Node | null>;
  const column = nodeColumnGet(context.source, pair.key);
  const valueNode = pair.value;
  const nodeLast = valueNode && Array.isArray(valueNode.range) && !(isScalar(valueNode) && valueNodeIsEmpty(context.source, valueNode)) ? valueNode : pair.key;
  let lineIndexEnd = lineIndexOfOffset(context.source, nodeEndOffsetGet(context.source, nodeLast));
  const pairNext = mapping.items[index + 1] as Pair<Node, Node | null> | undefined;
  const lineIndexLimit = pairNext && Array.isArray(pairNext.key?.range)
    ? lineIndexOfOffset(context.source, (pairNext.key.range as [number, number, number])[0])
    : context.lineList.length;
  while (lineIndexEnd + 1 < lineIndexLimit && lineIsCommentAt(context.lineList[lineIndexEnd + 1], (indent) => indent > column)) lineIndexEnd++;
  return lineIndexEnd;
}

function seqUpdateBuild(context: UpdateContext, node: YAMLSeq, value: unknown[], keyPath: KeyPath): LineOperation[] | null {
  const itemList = node.items as (Node | null)[];
  if (itemList.length === 0 || value.length === 0) return null;
  const linesList: YamlSeqItemLines[] = [];
  for (let index = 0; index < itemList.length; index++) {
    const lines = yamlSeqItemLinesGet(context.source, node, index);
    if (lines.code !== 0) return null;
    linesList.push(lines.data);
  }
  const column = linesList[0].column;
  // items separated by a blank line are kept so: a new item gets its blank line
  const isGapped = itemList.length >= 2 && linesList.slice(0, -1).every((lines) => (context.lineList[lines.lineEnd] ?? '').trim() === '');
  const valueListOld = itemList.map((item) => nodeValueOf(context, item));
  const field = matchFieldOf(valueListOld, value);
  const operationList: LineOperation[] = [];
  const itemSlotOf = (index: number): UpdateSlot => ({ kind: 'item', seq: node, index });

  // which old item each item of the value is, and which of them stay in place
  const oldIndexByNew: (number | null)[] = value.map((item, index) => {
    if (field === null) return index < itemList.length ? index : null;
    const id = (item as Record<string, unknown>)[field];
    const found = valueListOld.findIndex((one) => (one as Record<string, unknown>)[field] === id);
    return found >= 0 ? found : null;
  });
  const stayingNew = new Set(field === null
    ? oldIndexByNew.map((one, index) => (one === null ? -1 : index)).filter((index) => index >= 0)
    : increasingIndexListOf(oldIndexByNew));
  const oldStaying = new Set([...stayingNew].map((indexNew) => oldIndexByNew[indexNew] as number));

  for (const indexNew of stayingNew) {
    const indexOld = oldIndexByNew[indexNew] as number;
    const operationListChild = nodeUpdateBuild(context, itemList[indexOld], value[indexNew], itemSlotOf(indexOld), [...keyPath, indexOld]);
    if (!operationListChild) return null;
    operationList.push(...operationListChild);
  }
  for (let indexOld = 0; indexOld < itemList.length; indexOld++) {
    if (oldStaying.has(indexOld)) continue;
    operationList.push(itemDeleteBuild(context, linesList[indexOld]));
  }
  const indexNewFirstStaying = [...stayingNew].sort((one, two) => one - two)[0];
  for (let indexNew = 0; indexNew < value.length; indexNew++) {
    if (stayingNew.has(indexNew)) continue;
    const indexOld = oldIndexByNew[indexNew];
    const lineList = indexOld !== null
      ? itemMovedLinesOf(context, linesList[indexOld], value[indexNew], [...keyPath, indexOld])
      : itemLinesOf(context, value[indexNew], column);
    const indexNewBefore = [...stayingNew].filter((one) => one < indexNew).sort((one, two) => two - one)[0];
    if (indexNewBefore !== undefined) {
      const linesBefore = linesList[oldIndexByNew[indexNewBefore] as number];
      operationList.push(linesInsertBuild(linesBefore.lineEnd + 1, isGapped ? ['', ...lineList] : lineList));
    } else if (indexNewFirstStaying !== undefined) {
      const linesFirst = linesList[oldIndexByNew[indexNewFirstStaying] as number];
      operationList.push(linesInsertBuild(linesFirst.lineStart, isGapped ? [...lineList, ''] : lineList));
    } else {
      operationList.push(linesInsertBuild(linesList[0].lineStart, lineList));
    }
  }
  return operationListIsDisjoint(operationList) ? operationList : null;
}

// "id", else "key": the field every item of both lists has, a string or a
// number, once in each list. null: the items are matched by their places
function matchFieldOf(listOld: unknown[], listNew: unknown[]): string | null {
  for (const field of ['id', 'key']) {
    const idListOf = (list: unknown[]) => list.map((item) => (plainObjectIs(item) ? item[field] : undefined));
    const idListOld = idListOf(listOld);
    const idListNew = idListOf(listNew);
    const isId = (id: unknown) => typeof id === 'string' || typeof id === 'number';
    if (!idListOld.every(isId) || !idListNew.every(isId)) continue;
    if (new Set(idListOld).size !== idListOld.length || new Set(idListNew).size !== idListNew.length) continue;
    return field;
  }
  return null;
}

// the indexes of the longest run of matched items still in their order (an
// increasing subsequence of the old indexes, in the order of the value):
// those stay where they are, the others move
function increasingIndexListOf(oldIndexByNew: (number | null)[]): number[] {
  const tailList: number[] = [];
  const previousOf: number[] = new Array(oldIndexByNew.length).fill(-1);
  for (let indexNew = 0; indexNew < oldIndexByNew.length; indexNew++) {
    const indexOld = oldIndexByNew[indexNew];
    if (indexOld === null) continue;
    let low = 0;
    let high = tailList.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((oldIndexByNew[tailList[middle]] as number) < indexOld) low = middle + 1;
      else high = middle;
    }
    previousOf[indexNew] = low > 0 ? tailList[low - 1] : -1;
    tailList[low] = indexNew;
  }
  const out: number[] = [];
  let at = tailList.length > 0 ? tailList[tailList.length - 1] : -1;
  while (at >= 0) {
    out.unshift(at);
    at = previousOf[at];
  }
  return out;
}

// an item removed with its comments; when it stands between two blank lines,
// one of them goes with it
function itemDeleteBuild(context: UpdateContext, lines: YamlSeqItemLines): LineOperation {
  let lineEnd = lines.lineEnd;
  const lineBefore = context.lineList[lines.lineStart - 2];
  const lineAfter = context.lineList[lines.lineEnd];
  if (lineBefore !== undefined && lineBefore.trim() === '' && lineAfter !== undefined && lineAfter.trim() === '') lineEnd++;
  return { action: 'deleteLines', lineStart: lines.lineStart, lineEnd };
}

// the lines of an item that moves, with its comments, made to hold its new
// value: the item alone as a file of its own, updated the same way
function itemMovedLinesOf(context: UpdateContext, lines: YamlSeqItemLines, value: unknown, keyPath: KeyPath): string[] {
  const lineList = context.lineList.slice(lines.lineStart - 1, lines.lineEnd);
  const sourceItem = `${yamlLinesIndentShift(lineList, -lines.column).join('\n')}\n`;
  const result = yamlTextUpdateBuild(sourceItem, [value], context.option);
  if (result.code !== 0 || result.data.rewriteList.length > 0) context.rewriteList.push(keyPathText(keyPath));
  if (result.code !== 0) return itemLinesOf(context, value, lines.column);
  return yamlLinesIndentShift(textLineListGet(result.data.text), lines.column);
}

function operationListIsDisjoint(operationList: LineOperation[]): boolean {
  const rangeList = operationList.filter((one) => one.action === 'replaceLines' || one.action === 'deleteLines') as { lineStart: number; lineEnd: number }[];
  for (let index = 0; index < rangeList.length; index++) {
    for (let indexOther = index + 1; indexOther < rangeList.length; indexOther++) {
      if (rangeList[index].lineStart <= rangeList[indexOther].lineEnd && rangeList[index].lineEnd >= rangeList[indexOther].lineStart) return false;
    }
  }
  for (const one of operationList) {
    if (one.action !== 'insertLines') continue;
    if (rangeList.some((range) => one.lineAt > range.lineStart && one.lineAt <= range.lineEnd)) return false;
  }
  return !operationList.some((one) => one.action === 'replaceAll');
}

// ----- a node rewritten whole where it stands

function slotRewriteBuild(context: UpdateContext, slot: UpdateSlot, value: unknown, keyPath: KeyPath): LineOperation[] | null {
  if (slot.kind === 'root') return [rootRewriteBuild(context, value)];
  const operation = slot.kind === 'pair' ? pairRewriteBuild(context, slot.pair, value) : itemRewriteBuild(context, slot.seq, slot.index, value);
  if (!operation) return null;
  context.rewriteList.push(keyPathText(keyPath));
  return [operation];
}

// the lines of "key: value" from its key to the end of its value, written
// again: what precedes the colon kept (the key as written, a "- " before it),
// a comment after the value or after the colon kept
function pairRewriteBuild(context: UpdateContext, pair: Pair<Node, Node | null>, value: unknown): LineOperation | null {
  const { source, lineList } = context;
  const keyNode = pair.key;
  if (!Array.isArray(keyNode?.range)) return null;
  const [keyStart, keyEnd] = keyNode.range as [number, number, number];
  const lineIndexKey = lineIndexOfOffset(source, keyStart);
  const line = lineList[lineIndexKey];
  const lineOffset = lineOffsetGet(source, lineIndexKey);
  const indexColon = line.indexOf(':', Math.max(0, Math.min(line.length, keyEnd - lineOffset)));
  if (indexColon < 0) return null;
  const before = line.slice(0, indexColon + 1);
  const valueNode = pair.value;
  let lineIndexEnd = lineIndexKey;
  let comment = commentOfRest(line.slice(indexColon + 1));
  if (valueNode && Array.isArray(valueNode.range) && !(isScalar(valueNode) && valueNodeIsEmpty(source, valueNode))) {
    const offsetEnd = nodeEndOffsetGet(source, valueNode);
    lineIndexEnd = lineIndexOfOffset(source, offsetEnd);
    if (lineIndexOfOffset(source, (valueNode.range as [number, number, number])[0]) === lineIndexKey) {
      comment = commentOfRest(source.slice(offsetEnd, lineOffsetGet(source, lineIndexEnd) + lineList[lineIndexEnd].length));
    }
  }
  let text: string;
  if (valueIsInline(value)) {
    text = `${before} ${inlineTextOf(context, value)}${comment}`;
  } else if (typeof value === 'string') {
    const block = stringLinesOf(context, value);
    text = [`${before} ${block.header}${comment}`, ...yamlLinesIndentShift(block.lineList, nodeColumnGet(source, keyNode))].join('\n');
  } else {
    const columnChild = nodeColumnGet(source, keyNode) + (Array.isArray(value) ? context.seqIndentOffset : context.indentUnit);
    text = [`${before}${comment}`, ...yamlLinesIndentShift(blockLinesOf(context, value), columnChild)].join('\n');
  }
  return { action: 'replaceLines', lineStart: lineIndexKey + 1, lineEnd: lineIndexEnd + 1, text };
}

// the lines of an item of a list from its "-" to the end of its value,
// written again at the column of its "-" (the comments above it kept)
function itemRewriteBuild(context: UpdateContext, seq: YAMLSeq, index: number, value: unknown): LineOperation | null {
  const lines = yamlSeqItemLinesGet(context.source, seq, index);
  if (lines.code !== 0) return null;
  const item = seq.items[index] as Node;
  let lineIndexDash = lines.data.lineStart - 1;
  while (lineIndexDash < lines.data.lineEnd - 1 && context.lineList[lineIndexDash].trimStart().startsWith('#')) lineIndexDash++;
  const lineIndexEnd = lineIndexOfOffset(context.source, nodeEndOffsetGet(context.source, item));
  return {
    action: 'replaceLines',
    lineStart: lineIndexDash + 1,
    lineEnd: Math.max(lineIndexDash, lineIndexEnd) + 1,
    text: itemLinesOf(context, value, lines.data.column).join('\n'),
  };
}

// the whole file written as yaml, what stands before its content (comments, a
// directive, "---") kept
function rootRewriteBuild(context: UpdateContext, value: unknown): LineOperation {
  context.rewriteList.push('');
  const root = context.document.contents as Node | null;
  const lineIndexStart = root && Array.isArray(root.range) ? lineIndexOfOffset(context.source, (root.range as [number, number, number])[0]) : context.lineList.length;
  const head = context.lineList.slice(0, lineIndexStart);
  const body = textLineListGet(yamlStringify(value, stringifyOptionOf(context.option, context.indentUnit, context.seqIndentOffset > 0)));
  return { action: 'replaceAll', text: `${[...head, ...body].join('\n')}\n` };
}
