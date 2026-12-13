# Lesson supplements

The lessons are imported from zimankit's tutorials (`make lessons`), which rewrites `packages/content/lessons` from scratch. Zimanyar's own additions live here, so that an import keeps them.

`<lang>/<page>.mdx` is added to the lesson of the same name (`<lang>/index.mdx` to the course page), before its summary. It may use the components of `src/components.tsx`; the importer adds the import. Links are relative to the lesson's address on the website.

Keep zimankit's examples, add to them here, and check every new example with the checker: it must give no findings.
