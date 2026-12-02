# Sealed cards

Two cards of oa keep what they hold **sealed**: encrypted in the page with a key made from a **passphrase you give**, which nothing keeps. The document holds the seal, and the few things each card keeps in the clear so that a locked card still says what it is.

| Component | What it keeps | In the clear | Typed after `/` |
| --- | --- | --- | --- |
| [`SealedBankCard`](#a-bank-card) | a bank card: its number, expiry, security code, the name on it, notes, entries of its own; drawn as its entries or [as the card in hand](#seen-as-a-card) | its title, its type (Visa, Mastercard, …), its color, the last four digits where you say so | `/bank-card`, `/credit-card` |
| [`SealedAccount`](#an-account) | how you sign in somewhere: user name, password, one-time codes, notes, entries of its own | its title, its site (Open goes to it) | `/account`, `/login` |

The passphrase of the examples on this page is **example passphrase of oa**. A click on a card asks for it at the card; once given, a click on another card it seals opens that one without asking.

<!--renderComp=SealedBankCard-->
```yaml
title: Everyday card
brand: visa
numberEndShown: shown
numberEnd: "4242"
seal:
  cipher: passphrase-aes-gcm
  kdf: pbkdf2-sha256
  iteration: 600000
  salt: HewI3DPMmXGKx/nnvF1U8Q==
  iv: g9LjAAq7geZ/lR3B
  data: a2AIj98fqTViuLWaiJXsx9rNmNR6Tjhn4hKVnGqY+2XR1pQ+Um+QSb64LxbaVJBKo16xoUj06IR+TckBXvqhpYvz3zu/y2IYiaBf5MwTjMSdo0eqFx/A4Z67kQ8cGh+9YhO0TTHuXANcRRAO1HwUXY5BUMOfICqyiIb6rTc=
```

<!--renderComp=SealedAccount-->
```yaml
title: GitHub
url: https://github.com/login
seal:
  cipher: passphrase-aes-gcm
  kdf: pbkdf2-sha256
  iteration: 600000
  salt: 1/KupSM7YAx7VzWeSj/jiA==
  iv: UUnDO9CaphDPXmma
  data: SKu2ZDgTydBueXkpGzL9Om9hdtyHGEJmIfyh6LQRBGbjebnHoXd9zKJdFMAYyjKXv1n5+7fUOkSsmnCKjdDHHSOO4BPFQcHNkSeSmdXG8UQl1gyRfoGBVGLUEuUG8suYclLPDOMCv7x6kDdmlphm4j09XC5Fi0A/UKyzAH7/kXUVOc0WMh6+5U9yxRt+dmIu3RAWkE7ZEh0=
```

## Open and locked

A card is **locked** until its passphrase is given in the page, and the page forgets everything again when it locks:

| | what you see | what you do |
| --- | --- | --- |
| **Locked** | its title, its mark, what it keeps in the clear (the last digits, the site), *What it holds is sealed* | click the card (or **Unlock**): its passphrase is asked under its pill. A passphrase given before in the page is tried first |
| **Unlocked** | every value. A secret (a number, a security code, a password) is masked until its eye shows it; its copy button copies it either way | **Unlocked** › *Lock every sealed card of the page*, or *Change the passphrase…* while the card is edited |
| **Not sealed** | a card just made, with nothing in it yet | in its edit mode, **Set a passphrase…**: its values are sealed from the first one |

- **The page locks itself** when nothing sealed was used for 5 minutes (the preference `SealLockMinutes` of the package: [Preferences](./time.md#preferences)), and at every reload. Locking forgets the keys, the values read and the passphrases given.
- **One passphrase, many cards.** The page remembers the last three passphrases given while it is open (in its memory only) and tries them on a card clicked before asking. Cards sealed with the same passphrase open with one typing, each at its click.
- **Nothing leaves the page.** The passphrase, the key and the values are never written anywhere: not into the document, not into the storage of the browser, not to a server. The document, its history and the undo of the editor only ever see the seal.

## Its passphrase

- **Set** once, when the card is new: typed twice, its strength shown, or drawn (**Generate**: six groups of four letters and digits, about 118 bits) and copied to be kept somewhere safe. A passphrase too easy to guess (under about 40 bits) is refused, and the button says why. A passphrase of words is counted word by word (about 11 bits a word).
- **It cannot be recovered.** Nobody opens the card without it: not the page, not whoever keeps the document.
- **Changed** at the card's pill while it is edited: the current passphrase, then the new one twice. The card is opened with the current one and sealed again with the new one (a new salt): the old passphrase no longer opens what is written after. Copies of the card made before (another document, a history) keep the old passphrase.

## A bank card

`SealedBankCard` keeps a card of any common network. Its **type** is the mark of the card: chosen at the mark while the card is edited (a click on it: Visa, Mastercard, American Express, JCB, UnionPay, Discover, Diners Club, Maestro, Other), or read from the number while none is chosen (its first digits). The type says how the number is written, how many digits the security code has and what it is called (CVV, CVC, CID).

| Entry | How it is set | Checked |
| --- | --- | --- |
| Number | typed (spaces and dashes taken away), shown in the groups of its type, masked as `•••• 4242` | its length for its type, its last digit (Luhn: a digit mistyped), a type it reads as other than the one chosen |
| Expires | chosen in the picker of a month (its year stepped, twelve months); shown `09/28` | expired: a mark beside it |
| Security code | typed; masked | its length for its type |
| Name on card | typed | |
| Notes, entries of its own | as on every card of oa ([A card is its entries](./README.md#a-card-is-its-entries)): sealed with the rest | |

**The last four digits** are sealed with the rest, unless the menu of the mark says *Last four digits: Kept in the clear*: then they stand on the card locked (`•••• 4242`), so a card is told from another without opening it.

### Seen as a card

A bank card is drawn in one of two **views**, written on the marker of its block (`view=card`): its entries, as every card of oa (the default), or the **physical card**, the card in hand. In a document the view is chosen in the menu of its logo while it is edited (*View: Entries*, *View: Physical card*); in a card diagram, beside the card's component over its top edge (*The view of the block*).

<!--renderComp=SealedBankCard,view=card-->
```yaml
title: Mitsubishi UFJ
brand: mastercard
numberEndShown: shown
numberEnd: "4444"
seal:
  cipher: passphrase-aes-gcm
  kdf: pbkdf2-sha256
  iteration: 600000
  salt: 3hI0aPTOU9iuZPQBFBSjiA==
  iv: US+283lSIm+cdc4Q
  data: +OGCHGC8ZeJjES61T2z0lgACyh3MHbrLhC5jaIMLqptEI+J0Ld+1o39dYZhiK45lguyCg/KTDhK21YaQPPJWwTUY7nOJgMvWs/092df5eWhvnSAoED4buqNQiWkUk5Vce0FHSL9vlUSxtmTeaYv/bmTCQesuzQ2Hw1Gnq9VHEImZoog3pspTTMgQlR/OCNuhSt+69yNd5tGLLAGnvvEmGthnan3EEhdB/Q==
```

| | where | how it is printed |
| --- | --- | --- |
| **front** | the issuer (its title) at the top left; the chip and the sign of paying by touch; the number across the middle; VALID THRU and the expiry under it; the name at the bottom left; the logo of its network at the bottom right | the number, the expiry and the name **embossed**: a face of the cards' embossing (Share Tech Mono, bundled with the package under the SIL Open Font License, `comp-mdx/bank-card/font/OFL.txt`), raised by its light and shadow; the name in capitals |
| **back** | the magnetic stripe; the signature strip, the security code printed at its end; under it, the small print: its entries of its own and its notes | the code in italic, as a strip prints it |

- **Its color** is its network's (Visa navy, Mastercard black, American Express blue, JCB green …), or one chosen in the menu of its logo (*Color*: black, navy, blue, green, burgundy, purple, orange, silver, gold, white), kept in the clear with its title (`finish`). A light color is printed in dark ink.
- **Proportions of a real card** (ID-1: 85.60 × 53.98 mm, its corners rounded), everything placed and sized by the width it is drawn at: a card of a diagram is the same card, smaller.
- **Locked**, the number is dots but the last digits it keeps in the clear, and the line of the seal (*Unlock*) stands over its lower part. **Unlocked**, the number and the code are masked until their eye shows them (the number in its groups), each copied by its button; a click on the card elsewhere, or ↻, **turns it over**.
- **Edited**, it is the same card: the issuer, the number and the name typed where they stand, the expiry chosen in its picker, the network chosen at the logo, the code and the small print on the back (the card turns to its back while one of them is open; an entry added from **+** goes there too). Nothing moves as the mode opens.
- **The one face of oa** is left here on purpose: the card imitates a card, and a card's numbers are embossed in a face of their own. Everything else on it is in the sans-serif of the page.

## An account

`SealedAccount` keeps how you sign in somewhere. Its **site** is kept in the clear: the card locked still says where it is for, and **Open** goes there. Its mark is the first letter of its title on a color of its own (no picture of the site is fetched).

| Entry | How it is set |
| --- | --- |
| Site | the address; Open opens it |
| User name | typed; copied by its button |
| Password | typed, or drawn: open it, then **Generate** beside it (20 letters, digits and marks); masked |
| One-time code | the key the site gave when two-step sign-in was set up (its base32 text, or the `otpauth://` link of its QR code). The card shows the **code of now** (`287 082`), a ring running out with its period, and copies it; the key itself is never shown read |
| Notes, entries of its own | sealed with the rest (recovery codes, security questions) |

## How it is sealed

<!--renderComp=DiagramText-->
```text
 the passphrase ──PBKDF2-SHA-256, 600 000 rounds, a salt of the card──► a key (AES-GCM 256, never read out)
 the sealed entries, as yaml ──AES-GCM, a new iv at every write──────────► seal.data
 the parameters (cipher, kdf, rounds, salt) are the additional data: a seal changed in the document does not open
```

The yaml of a card holds what it keeps in the clear, then its seal:

```yaml
title: Everyday card
brand: visa
numberEndShown: shown
numberEnd: '4242'
seal:
  cipher: passphrase-aes-gcm
  kdf: pbkdf2-sha256
  iteration: 600000
  salt: …            # 16 bytes, base64: drawn when the passphrase is set
  iv: …              # 12 bytes, base64: drawn at every write
  data: …            # the sealed entries, encrypted, and the tag of AES-GCM
```

- **Views.** A sealed kind may be drawn by a face of its own in a view (`oaSealedCardCompCreate(kind, markOf, { viewList })`: `bank-card/BankCardFace.jsx` for `view=card`, with the kind it is edited as there); the face is the `Render` of the edit mode Fields, so its values are typed where it draws them, and it reads the seal from the layer (`sealState`, `derived`). The views are offered as `expose.blockViewList`, and at the mark by `OaCardEdit` (`viewChoice`).
- **Each layer does its part.** `seal/oa-seal.js` seals and opens a text (WebCrypto, pure, tested in node); `seal/oa-sealed-card.js` splits a card into what is kept in the clear (`field.isClear`) and what is sealed, and joins them back; `seal/oa-seal-session.js` is what the page has open (keys by their salt, texts by their seal, the passphrases given, the lock); `seal/OaSealedCard.jsx` wraps the card of the package (`OaCardKindRender`, `OaCardEdit`): the card layer draws and edits the whole card while it is open, and every change it reports is split and sealed before it is written. The card layer knows nothing of seals: it draws what a field says (`isSecret`, `maskOf`, `shownOf`, `problemOf`, `toolList`, `ReadValue`, the kind `month`) and what a layer around it adds (`OaCardLayerContext`: the pill, the line of a locked card, the eyes).
- **What the edit card of a diagram edits** is the clear part alone (`oaSealedDataFieldsOf`); the sealed entries are edited on the card, open.
- **A key once derived opens every version** written with it (the salt stays while the passphrase does), so a card edited in place, or brought back by an undo, opens without asking again.
- **What a passphrase stands against.** A document may be copied anywhere (a repository, a backup). Each guess of a passphrase costs whoever tries 600 000 rounds of PBKDF2; a passphrase of 40 bits is about 10¹² guesses. A strong one (the one drawn) is out of reach.
- **What it does not stand against.** While a card is open, its values are in the memory of the page, where anything running in the page could read them (an extension of the browser). A value copied stays in the clipboard. While a secret is typed, it is shown (a field typed masked reads its dots back).
