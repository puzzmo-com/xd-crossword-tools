# xd-crossword-language-service

Editor tooling for [xd](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md) crosswords: errors, autocomplete, hovers, rename, quick fixes, that sort of thing.

This started out as code inside [our playground](https://xd-crossword-tools.com/), and got pulled out so other editors could have it too. If you know how TypeScript's tooling fits together, it's the same idea as their language service. The LSP wrapper around it is [`xd-crossword-language-server`](https://www.npmjs.com/package/xd-crossword-language-server).

```sh
yarn add xd-crossword-language-service
```

## Monaco

```ts
import * as monaco from "monaco-editor"
import { registerXDLanguage } from "xd-crossword-language-service/monaco"

const { service, dispose } = registerXDLanguage(monaco)
monaco.editor.create(element, { value: xd, language: "xd" })
```

That's all of it, syntax highlighting included. Languages are global in Monaco, so only call it once.

Some of the highlighting needs colours from your theme, as the tokens are named after bits of a crossword: `across-clue`, `answer`, `splits` and so on. They're listed above `xdMonarchLanguage` in [monaco.ts](https://github.com/puzzmo-com/xd-crossword-tools/blob/main/packages/xd-crossword-language-service/src/monaco.ts), and there's [a theme for them](https://github.com/puzzmo-com/xd-crossword-tools/blob/main/website/src/components/XDEditor.tsx) in our playground.

## Other editors

`createLanguageService` doesn't know about any particular editor. You hand it the text of the whole file each time, and it won't re-parse if nothing has changed:

```ts
import { createLanguageService } from "xd-crossword-language-service"

const service = createLanguageService()

const diagnostics = service.getDiagnostics(xd)
const hover = service.getHover(xd, { line: 8, character: 0 })
```

Lines and characters start at 0, like in LSP.

## Turning warnings off

Every diagnostic has a code, which you can use to change its severity or turn it `off`:

```ts
import { createLanguageService } from "xd-crossword-language-service"

const service = createLanguageService({
  severities: { "unchecked-square": "off", "duplicate-answer": "error" },
})
```

In Monaco, it's the same object as the second argument to `registerXDLanguage`. The lint rules are [in this folder](https://github.com/puzzmo-com/xd-crossword-tools/tree/main/packages/xd-crossword-language-service/src/rules) if you want to see what's there.
