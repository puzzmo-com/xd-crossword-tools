# xd-crossword-language-server

An LSP server for [xd](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md) crosswords, so your editor can show errors, autocomplete metadata, rename a rebus key and so on in `.xd` files.

There's no VS Code extension, so you'll need an editor where you can set up a language server yourself.

```sh
npm install -g xd-crossword-language-server
```

Then have your editor run this for `.xd` files:

```sh
xd-language-server --stdio
```

If your editor doesn't do stdio, `xd-language-server --help` has the other options.

## Settings

You can change how serious an error or warning is by its code, or turn it `off`:

```json
{ "severities": { "unchecked-square": "off", "duplicate-answer": "error" } }
```

That goes in `initializationOptions`, or under `xd` in your editor's settings.

## In a browser

If you're using Monaco then you don't need a server, use [`xd-crossword-language-service`](https://www.npmjs.com/package/xd-crossword-language-service) directly. All of the features come from there anyway.

For anything else, `startXDLanguageServer` takes any `vscode-languageserver` connection, so you can put it in a web worker:

```ts
import { BrowserMessageReader, BrowserMessageWriter, createConnection } from "vscode-languageserver/browser"
import { startXDLanguageServer } from "xd-crossword-language-server"

startXDLanguageServer(createConnection(new BrowserMessageReader(self), new BrowserMessageWriter(self)))
```
