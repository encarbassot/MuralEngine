# Muralink Markdown

The dialect this editor reads and writes. One rule governs the whole thing:

> **It is markdown first.** Every extension we add must survive being opened by
> something that has never heard of us — GitHub, a static site generator, `cat`.
> If a feature cannot degrade to plain markdown, it is not a syntax feature; it
> belongs in the application, not in the file.

Base: **CommonMark**, parsed by `@codemirror/lang-markdown` (no GFM — see below
for why the task box is ours). Files stay `.md`, with no front matter of our own
and no custom fences.

---

## What the editor renders in place

The surface is single-pane: there is no source view and no preview, the markdown
is decorated where it is written. `data-syn="hidden|muted|visible"` on the
container (prop `richFormatting`) decides whether the markers stay visible; the
cursor always reveals the markers of the range it is inside. Default is refined
(markers hidden, nothing raw on hover); raw is the per-person "Ver markdown"
switch (`useRawMarkdown`, localStorage), which every editor follows unless the
host passes `richFormatting`.

| Syntax | Rendered as |
|---|---|
| `# … ####` | headings |
| `**bold**`, `*italic*`, `` `code` `` | inline styles |
| `[label](href)` | a link chip (raw text while the cursor is inside); a click never follows it — click, hover or caret shows a bubble: open, copy, share, edit label + href |
| bare `www.x.com` / `https://…` | rewritten to `[x.com](www.x.com)` once finished (space, Enter, paste): href as typed, label without scheme, `www.` or trailing `/`; outside code and links only. A scheme-less href opens over `https://` |
| `[label](mural:kind/id)` | the thing itself — a card alone on its line, a chip inline |
| `![alt](src)` | the image itself |
| `> quote` | blockquote |
| `- ` / `* ` / `+ ` / `1. ` | list bullets, with a `+ new` affordance under the block |
| `- [ ]` / `- [x]` | a real checkbox |
| ` ``` ` fences | code block with a copy button |
| `---` | rule |

## Extension 1 — the loose task box

`- []` (no inner space) is a task, exactly like `- [ ]`. And the box needs no
bullet at all: a line that *starts* with `[]`, `[ ]` or `[x]` (any indent) is a
task too.

```md
[] cancamos
[x] pan
```

Rationale: `[]` is what people actually type, and stopping to add the space —
or to put a `- ` in front — is friction at the only moment that matters, while
writing the list. GFM rejects both, which is why task lines are detected from
the line text (`engine/tasks.ts`) instead of from the syntax tree.

The box must be followed by a space or the end of the line, so `[x]: url`
(a link reference) and `[ ](href)` (a link) are never mistaken for one.

**Degradation:** a renderer that does not know the form shows `[]` as literal
text. Continuing a list preserves whichever form the item used — bullet or
not, `[]` or `[ ]` (`taskPrefixLike`) — so a document never ends up mixing
them by accident.

**Checkable anywhere.** The checkbox toggles even on a read-only surface (a
dashboard widget, a card preview): ticking is the one edit a reader makes, and
the host receives it through `onChange` like any other change.

## Extension 2 — the done stamp

Ticking a task records **when**, on the line, as an HTML comment:

```md
- [x] llamar al fontanero <!-- done:2026-09-12T09:15:04.120Z -->
```

The editor never shows the comment: it is hidden, the range is atomic (the caret
jumps it), and the line carries the age as its tooltip — hover a done item and
it reads *hace 2 semanas · 12/9/2026, 11:15*.

**Why an HTML comment.** It is the one construct markdown itself defines as
invisible. Every other renderer drops it silently, `git diff` shows it, and a
note full of stamps is still a plain `.md` file someone else can read.

**The rules** (`engine/taskStamp.ts`, enforced in a single CodeMirror
transaction filter so they hold for the checkbox widget, keymaps, paste, undo
and hand-typed `[x]` alike):

1. a checked task line carries **exactly one** stamp, at the end of the line
2. an unchecked task line carries **none** — unticking clears the instant
3. a line that is no longer a task carries none — deleting the box deletes the stamp

An existing stamp is never refreshed: re-ticking a task that was already ticked
keeps the original instant, and the value only ever comes from the moment the
box went from empty to checked.

**Typing is untouched.** The correction runs in the *same* transaction as the
keystroke that triggered it, so:

- text typed at what looks like the end of the line stays before the invisible
  comment (the stamp is pushed back to the end)
- one undo takes the tick and its stamp together
- the user's own spaces are never eaten — the syntax owns exactly the single
  space that joins the comment to the text

**Timezone:** always a UTC ISO instant (`toISOString`). The reader's locale
decides how it is worded, never the file.

**API** (`@muralink/editor`, string in / string out — no CodeMirror needed):

```ts
readDoneStamp(line)            // '2026-09-12T09:15:04.120Z' | null
stripDoneStamp(line)           // the line as the user wrote it
formatDoneStamp(iso)           // ' <!-- done:… -->'
normalizeDoneStamp(line, now?) // rules 1–3 applied
formatRelative(iso, now?, lc?) // 'hace 2 semanas'
```

Anything that renders our markdown for a reader **must drop HTML comments** —
`modules/murales/components/markdown.ts` (the published page) and the notes card
preview already do.

## Extension 3 — the instance link

A note can point at something that lives outside it — a contact, a chronometer,
an appointment, a file. That is an ordinary markdown link with a scheme of ours:

```md
[Noa](mural:contact/c-8f2a19)
```

`mural:<kind>/<id>`, optionally `#<anchor>` for a place inside the thing
(`mural:mural/m-12#e-7` is one block of a document). The label is a **snapshot**
of the name so the file reads right on its own; the pair (kind, id) is the only
thing that identifies the thing, and a card always shows the live name.

**One scheme, and only one.** The murales module used to document
`[Texto](mural://<muralId>)` for cross-mural links; that form was never
implemented and is now an alias read but never written — `mural://m-12` is
`mural:mural/m-12`. A mural is just another kind.

**What the editor draws.** Alone on its line it is a **card** holding that
kind's real component — a contact's face, a running chronometer. Inside a
sentence it is a **chip**. The caret inside it reveals the markdown, like every
other construct here. The rule "alone on its line = block" is the one a bare
image URL follows elsewhere, and it keeps a link mid-paragraph from swallowing
the paragraph.

**Degradation:** a link. GitHub, a static site or `cat` show the thing's name,
underlined, pointing at a scheme they do not know — which is exactly what it is.
Nothing is hidden and nothing is noise. That is why this is a link and not a
fence, a shortcode or an HTML block.

**Who draws the card.** Not this package: a contact is not a markdown concept.
The editor owns the syntax and hands out an empty box; the host installs ONE
renderer for the whole app and fills it.

```ts
import { setInstanceRenderer } from '@muralink/editor'
setInstanceRenderer((ref, el, variant) => { /* mount, return cleanup */ })
```

With no renderer installed the card degrades to the label the markdown already
carries — so an editor copied into another project still opens these files
without a single missing piece.

**Dropping.** The surface accepts drags carrying
`application/x-mural-item+json` — a JSON `{ kind, id, label }` — and writes the
link on its own line at the drop point. The MIME type is a documented interop
format, not a dependency: the editor imports nothing to read it.

**API** (`@muralink/editor`, strings in / strings out):

```ts
formatInstanceLink({ kind, id, label, anchor? })  // '[Noa](mural:contact/c-8f2a19)'
parseInstanceHref(href)                   // { kind, id, anchor? } | null  (reads mural:// too)
matchInstanceLine(lineText)               // the card case — ref | null
readInstanceDrag(dataTransfer)            // ref | null
```

Checks: `checks/instance.check.ts`.

### Block references — a document's own things

A document surface (`DocumentSurface`) holds a whole document in ONE buffer
and lets the host keep records per block (segments with stable ids). Two of
the host's element kinds have nothing outside the document to point at — a
file it uploaded, a widget made of properties — so their line points at the
**element itself**, with the same syntax:

```md
![billete.pdf](mural:file/el-7)      an uploaded file (image form when it is one)
[Reservar](mural:widget/el-9)        a widget of properties (a button, a map…)
```

`file` and `widget` are kinds like any other to the syntax. Pasted into another
document, the id resolves to nothing there and the line degrades to a labelled
link — nothing is lost, nothing pretends to be what it is not.

**The surface rules** (`engine/segments.ts`, `engine/blockWidgets.ts`):

- a block is a run of non-blank lines, fence-aware; a heading line is a block
  of its own; a line that is nothing but one instance link or one image is a
  block of its own even without blank lines around it;
- a block keeps its id while it is typed in; a split leaves the id with the
  first half; a merge keeps the first block's id; undo puts ids back exactly;
- consecutive widget lines with only blank lines between them are ONE run,
  drawn as one block element the host fills, atomic to the caret; Backspace
  after a run removes its last line, Delete before it removes its first;
- Enter at the end of a paragraph opens a new block (writes the blank line);
  Shift-Enter is the soft break; lists, quotes and fences keep their own rules.

Checks: `checks/segments.check.ts`, `checks/blockWidgets.check.ts`.

---

## Importing — other formats in

Markdown is the format, so importing is **converting, once**. A file the user
picks becomes a note they own; nothing keeps a link back to the path it came
from — a note that depends on where a file sat in someone's Downloads folder is
already broken on their second device.

```ts
import { importDocument, IMPORT_ACCEPT } from '@muralink/editor'

const { title, markdown, kind, warnings } = await importDocument(file)
```

| In | How |
|---|---|
| `.md` `.txt` `.csv` `.json` `.log` `.html`, any `text/*`, any file that sniffs as text | decoded (BOM-aware UTF-8/16, windows-1252 as the last resort) |
| `.docx` (Word) | ZIP → `word/document.xml` → headings, bold/italic/strike, inline code, lists, quotes, links, tables |
| `.odt` (OpenDocument) | ZIP → `content.xml`, same mapping |
| `.rtf` (TextEdit, WordPad) | control words stripped, bold/italic kept |

Refused, by name and with the way out in the message: `.doc` (the pre-2007
binary format — "save it as .docx"), `.pages`, `.pdf`, spreadsheets.

Two rules the converters hold to:

- **What markdown cannot say is dropped, and the drop is reported.** Fonts,
  colours and page setup are layout, not text. Images are dropped with a count
  in `warnings` — markdown *can* hold an image, but where the bytes go is the
  host's decision, not the converter's, so it says so instead of inventing a
  path.
- **No dependencies.** `import/zip.ts` is the ~100 lines of ZIP needed to reach
  one XML file (inflate is the platform's `DecompressionStream`), and
  `import/xml.ts` is a tag walker, not an XML parser. Both are deliberately
  partial and say so where they stop.

---

## Adding a rule to the dialect

1. **Degrade first.** Write the plain-markdown reading of the feature before the
   editor behaviour. If a foreign renderer would show noise, pick another
   encoding (a comment, an attribute inside an existing construct).
2. **Syntax as pure strings**, in its own file next to `engine/stamp.ts`: parse,
   strip, format, normalize. No CodeMirror import — that is what lets a server,
   an exporter or a preview reuse it.
3. **One normalizer.** Enforce the invariants in a `transactionFilter` over the
   lines a transaction touched, never in the widget that happened to trigger it.
   Keep it idempotent: `normalize(normalize(x)) === normalize(x)`.
4. **Hide metadata and make it atomic**, so the caret treats it as one character
   and typing never lands inside it.
5. **Write the check.** `checks/*.check.ts`, run with
   `npx tsx checks/taskStamp.check.ts` — the string layer is where the rules are,
   so that is where they are tested.
6. **Write it down here**, with the reason. A dialect nobody documented is a
   private format.

## Reuse outside Muralink

This package depends on `@codemirror/*` and nothing else — no Muralink package,
no app state, no styling assumptions beyond its own CSS. Copying `src/` into
another project gives you the dialect and the surface intact; `MARKDOWN.md` is
the contract that comes with it.
