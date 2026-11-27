# mural-engine/document (antes @muralink/editor)

The shared markdown editing surface, built on CodeMirror 6. One editor, used by
every module that edits text — notes, murales, and anything added later.

It exists because there were two of them. The notes module and the murales
module each grew their own editor, which meant every fix landed twice and the
two drifted apart in keybindings and decorations. Extracting the surface removed
the duplication *and* the dependency edge that had murales reaching into notes'
internals.

## What lives here

- **[src/MarkdownEditor.tsx](src/MarkdownEditor.tsx)** — the component. A single
  editing surface: markdown in, markdown out.
- **[src/Toolbar.tsx](src/Toolbar.tsx)** — the toolbar plus the command helpers
  (`wrapSelection`, `prefixLines`) for callers that drive the `EditorView`
  themselves.
- **[src/engine/](src/engine/)** — state construction, decorations, keymaps,
  theme, and the dialect's own rules (`stamp.ts`, `taskStamp.ts`, `tasks.ts`).
  The CodeMirror-shaped half.
- **[src/import/](src/import/)** — foreign documents into our markdown: any text
  file, Word (`.docx`), OpenDocument (`.odt`), RTF. Zero dependencies — its own
  ZIP reader and tag walker.
- **[MARKDOWN.md](MARKDOWN.md)** — the SPEC: what our markdown is, which
  extensions it adds (the loose `- []` box, the done stamp) and the rule every
  new one has to obey. Read it before changing what the editor writes.
- **[checks/](checks/)** — assertions for the dialect. `npx tsx checks/taskStamp.check.ts`.

## Rules

- **All `@codemirror/*` internals stay in this package.** Consumers import from
  `@muralink/editor` and nothing else — that boundary is what allows the engine
  to be replaced without touching a single module.
- **No module-specific behaviour.** If notes needs something murales must not
  have, it belongs in notes, expressed through props.
- **One copy.** This is the only source. muralink-platform's `@muralink/editor` re-exports it and
  muralink-cms installs it; never copy a file of it into another repo again.
- **No Muralink dependency.** The package imports `@codemirror/*` and nothing
  else, so the whole editor — dialect included — can be lifted into another
  project as it stands. Keep it that way: anything that needs app state takes it
  as a prop or an extension option.
- **Markdown first.** Every syntax extension must degrade to something a foreign
  renderer shows sensibly (or not at all). See MARKDOWN.md.
