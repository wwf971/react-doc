"""Writes ../tool-char-width-data.js: every pair of characters the converter between 全角 and 半角
(ToolCharWidth, doc/tool-char-width.md) knows, read from the Unicode data of the Python running it (its
version is written in the file). Run it with a Python whose Unicode is at least the one of the browsers
in use (Python 3.14: Unicode 16.0):

    python3.14 script-build/tool-char-width-data-build.py

Groups, each a list of pairs:
  width groups   [full, half]: ascii, space, katakana (ガ and ｶﾞ: one and two), sign, arrow, hangul
  era, square    [char, plain]: one character standing for several, joined and unfolded
                 (㍼ 昭和, ㈱ (株); ㌔ キロ)
  compat         [char, plain]: the other characters standing for others, unfolded only (① 1, ㎏ kg,
                 Ⅳ IV, ℡ TEL, ㋀ 1月, ﬁ fi)
"""
import os
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'tool-char-width-data.js')


def decomposition_of(char):
    """(tag, text) of a compatibility decomposition, one level; (None, None) for none."""
    written = unicodedata.decomposition(char)
    if not written.startswith('<'):
        return None, None
    tag, _, rest = written.partition(' ')
    return tag[1:-1], ''.join(chr(int(code, 16)) for code in rest.split())


def width_pairs(first, last, tag):
    """[full, half] of the characters of a range decomposing with tag (wide: the char is full)."""
    pairs = []
    for code in range(first, last + 1):
        char = chr(code)
        found, text = decomposition_of(char)
        if found != tag or len(text) != 1:
            continue
        pairs.append([char, text] if tag == 'wide' else [text, char])
    return pairs


# the voiced and semi-voiced marks: half-width ﾞ ﾟ decompose to the combining marks; standing alone
# they are the spacing ゛ ゜
SPACING_MARK = {'゙': '゛', '゚': '゜'}


def katakana_pairs():
    pairs = []
    full_of_half = {}
    for code in range(0xFF61, 0xFFA0):
        char = chr(code)
        found, text = decomposition_of(char)
        if found != 'narrow':
            continue
        full = SPACING_MARK.get(text, text)
        pairs.append([full, char])
        full_of_half[char] = text
    # one full-width character for two half-width ones: ガ ｶﾞ, パ ﾊﾟ, ヴ ｳﾞ, ヷ ﾜﾞ, ヺ ｦﾞ
    for half, full in full_of_half.items():
        if full in SPACING_MARK:
            continue
        for mark_half, mark in (('ﾞ', '゙'), ('ﾟ', '゚')):
            joined = unicodedata.normalize('NFC', full + mark)
            if len(joined) == 1:
                pairs.append([joined, half + mark_half])
    return pairs


def plain_of(char):
    """the characters one stands for: its compatibility decomposition, all the way down, or None when it
    is no such character or its plain form would read wrong alone (a space first, a combining mark, Hangul
    jamo that join)."""
    tag, _ = decomposition_of(char)
    if tag is None or tag == 'font':
        return None
    plain = unicodedata.normalize('NFKC', char)
    if plain == char or plain.startswith(' ') or unicodedata.category(plain[0]).startswith('M'):
        return None
    if any(0x1100 <= ord(one) <= 0x11FF for one in plain):
        return None
    # the letters of Hebrew the symbols of mathematics ℵ ℶ ℷ ℸ are drawn from: not what they mean
    if any(0x0590 <= ord(one) <= 0x05FF for one in plain):
        return None
    return plain


def is_japanese_word(text):
    return len(text) >= 2 and not any(one.isdigit() for one in text) and all(
        unicodedata.name(one, '').startswith(('CJK UNIFIED IDEOGRAPH', 'KATAKANA', 'HIRAGANA')) or one in '()'
        for one in text)


def square_groups():
    era, square = [], []
    era_codes = list(range(0x337B, 0x3380)) + [0x32FF] + list(range(0x3220, 0x3244))
    for code in era_codes:
        char = chr(code)
        plain = plain_of(char)
        if plain and is_japanese_word(plain):
            era.append([char, plain])
    for code in range(0x3300, 0x3358):
        char = chr(code)
        plain = plain_of(char)
        if plain and is_japanese_word(plain):
            square.append([char, plain])
    return era, square


COMPAT_RANGES = [
    (0x00BC, 0x00BE),    # ¼ ½ ¾
    (0x2100, 0x214F),    # ℡ № ™ ℃
    (0x2150, 0x218F),    # Ⅰ Ⅳ ⅰ ⅓
    (0x2460, 0x24FF),    # ① ⑴ ⒈ ⓐ
    (0x3200, 0x32FF),    # ㊤ ㉑ ㋐ ㋀
    (0x3358, 0x33FF),    # ㍘ ㎏ ㏠
    (0xFB00, 0xFB06),    # ﬁ ﬂ
    (0xFE10, 0xFE19),    # vertical forms
    (0xFE30, 0xFE4F),    # vertical forms, CJK compatibility forms
    (0xFE50, 0xFE6B),    # small forms
    (0x1F100, 0x1F1FF),  # 🄰 🄐
    (0x1F200, 0x1F2FF),  # 🈀 🈐
]


def compat_pairs(taken):
    pairs = []
    for first, last in COMPAT_RANGES:
        for code in range(first, last + 1):
            char = chr(code)
            if char in taken:
                continue
            plain = plain_of(char)
            if plain:
                pairs.append([char, plain])
    return pairs


def js_text(text):
    out = []
    for one in text:
        category = unicodedata.category(one)
        if one in "\\'" or category[0] in 'ZCM':
            out.append('\\u%04x' % ord(one) if ord(one) <= 0xFFFF else '\\u{%x}' % ord(one))
        else:
            out.append(one)
    return "'" + ''.join(out) + "'"


def js_pairs(pairs):
    lines = []
    for index in range(0, len(pairs), 8):
        lines.append('\t\t' + ', '.join('[%s, %s]' % (js_text(a), js_text(b)) for a, b in pairs[index:index + 8]) + ',')
    return '\n'.join(lines)


def main():
    era, square = square_groups()
    groups = {
        'ascii': width_pairs(0xFF01, 0xFF5E, 'wide'),
        'space': [['　', ' ']],
        'katakana': katakana_pairs(),
        'sign': width_pairs(0xFFE0, 0xFFE6, 'wide') + width_pairs(0xFF5F, 0xFF60, 'wide'),
        'arrow': width_pairs(0xFFE8, 0xFFEE, 'narrow'),
        'hangul': width_pairs(0xFFA0, 0xFFDC, 'narrow'),
        'era': era,
        'square': square,
    }
    taken = {pair[0] for pair in era + square}
    groups['compat'] = compat_pairs(taken)
    body = '\n'.join('\t%s: Object.freeze([\n%s\n\t]),' % (group, js_pairs(pairs)) for group, pairs in groups.items())
    counts = ', '.join('%s %d' % (group, len(pairs)) for group, pairs in groups.items())
    with open(OUT, 'w', encoding='utf-8') as file:
        file.write(
            '// Written by script-build/tool-char-width-data-build.py from Unicode %s: never edited by hand, made again by\n'
            '// running the script. Every pair of characters the converter between 全角 and 半角 knows (tool-char-width.js):\n'
            '//   ascii, space, katakana, sign, arrow, hangul   [full, half]\n'
            '//   era, square, compat                          [one character, the characters it stands for]\n'
            '// %s\n'
            'export const TOOL_CHAR_WIDTH_UNICODE_VERSION = \'%s\';\n\n'
            'export const TOOL_CHAR_WIDTH_PAIR_BY_GROUP = Object.freeze({\n%s\n});\n'
            % (unicodedata.unidata_version, counts, unicodedata.unidata_version, body))
    print(counts)


main()
