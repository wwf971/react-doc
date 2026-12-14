# 全角 ⇄ 半角

`ToolCharWidth` is a [tool](./README.md#tools): a converter between full-width (全角) and half-width (半角) characters, both ways. Paste a text, choose **→ 全角** or **→ 半角**, and the result marks every character it changed (pointed at, a mark says what it was). **Use as the text** takes the result back into the field and turns the direction, so a text goes there and back. Nothing typed in it is written into the document.

<!--renderComp=ToolCharWidth-->
```text
(全角 ⇄ 半角: drawn by the page; nothing typed in it is kept)
```

Typed after `/` as `/zenkaku` or `/hankaku` (or `/tool-char-width`, `/full-width`, `/half-width`); in the insert menu under *Tool › 全角 ⇄ 半角*.

## The pairs

Every pair the tool knows is read from Unicode (16.0) and listed under **All pairs…**. They come in groups, each switched on or off for the direction chosen; a chip says what it does in that direction (`A → Ａ` to full width, `Ａ → A` to half width).

| Group | Pairs | On by default |
| --- | --- | --- |
| Letters, digits, symbols | 94: `Ａ A`, `１ 1`, `！ !`, `＼ \`, `～ ~` | both ways |
| Space | `全角スペース` and the space | both ways |
| Katakana | 91: `ア ｱ`, `。 ｡`, `「 ｢`, `ー ｰ`, `゛ ﾞ`; **one for two**: `ガ ｶﾞ`, `パ ﾊﾟ`, `ヴ ｳﾞ`, `ヷ ﾜﾞ`, `ヺ ｦﾞ` | both ways |
| Hiragana as katakana | hiragana has no half-width form: written to half width it is the half-width katakana (`が → ｶﾞ`) | off (→ 半角 only) |
| Yen and other signs | 9: `￥ ¥`, `￠ ¢`, `￡ £`, `￢ ¬`, `￣ ¯`, `￤ ¦`, `￦ ₩`, `｟ ⦅`, `｠ ⦆` | both ways |
| Arrows and shapes | 7: `← ￩`, `↑ ￪`, `→ ￫`, `↓ ￬`, `│ ￨`, `■ ￭`, `○ ￮` | → 全角 |
| Hangul | 52: `ㄱ ﾡ`, `ㅏ ￂ`, … | both ways |
| Others standing for several | 752, unfolded only: `① → 1`, `⑴ → (1)`, `㎏ → kg`, `Ⅳ → IV`, `℡ → TEL`, `№ → No`, `ﬁ → fi`, `㋀ → 1月`, `㊤ → 上`, `🈀 → ほか` | → 半角 |

A katakana with no half-width form (`ヵ`, `ヶ`, `ヮ`, `ヰ`, `ヱ`) is kept, and the tool says so. A katakana written with a combining voiced mark (`カ` followed by U+3099) is read as the one character (`ガ → ｶﾞ`).

**Others standing for several** are unfolded only: written back, every `1` would become a `①`. What they unfold to is then written at the width asked (`㎏ → ｋｇ` to full width).

## One character for several words

A character standing for several Japanese ones is **kept**, **unfolded** or **joined**, in either direction, chosen for each of two groups:

| Group | Pairs | → 全角 | → 半角 |
| --- | --- | --- | --- |
| Era names, company marks | 42: `㍻ 平成`, `㍼ 昭和`, `㍽ 大正`, `㍾ 明治`, `㋿ 令和`, `㍿ 株式会社`, `㈱ (株)`, `㈲ (有)`, `㈠ (一)`, … | unfolded (`㍼ → 昭和`) | joined (`昭和 → ㍼`) |
| Katakana words in a square | 88: `㌔ キロ`, `㌕ キログラム`, `㍍ メートル`, `㌫ パーセント`, `㌦ ドル`, `㌧ トン`, … | unfolded (`㌔ → キロ`) | kept |

Joining reads the characters at any width: `（株）`, `(株)` and `昭和` join, and so does `ｷﾛ`; the longest first (`キログラム → ㌕`, not `㌔グラム`). A katakana word in a square **joins inside a longer word too** (`トンネル → ㌧ネル`, `ドルフィン → ㌦フィン`): that is why it is kept by default when writing to half width, and the tool warns when it is chosen.

## How it is made

`comp-mdx/tool/char-width/`: `tool-char-width-data.js` holds every pair, **written by** `script-build/tool-char-width-data-build.py` from the Unicode data of the Python running it (the compatibility decompositions `<wide>`, `<narrow>`, `<square>`, `<circle>`, …; the voiced katakana composed by NFC), never edited by hand: run the script again with a newer Python for a newer Unicode. `tool-char-width.js` converts a text by the groups switched on, and answers it as segments, each changed one with what it was and its group; tested by `tool-char-width.test.js` (every width pair goes there and back). `ToolCharWidthStore.js` holds the text and the setting of each direction while the page is open; `ToolCharWidth.jsx` draws it with the shared parts of a tool (`comp-mdx/tool/OaTool.jsx`).
