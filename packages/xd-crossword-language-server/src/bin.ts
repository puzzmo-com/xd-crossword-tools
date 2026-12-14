#!/usr/bin/env node
import { createConnection } from "vscode-languageserver/node"
import { startXDLanguageServer } from "./server"

const usage = `xd-language-server: a Language Server Protocol server for xd crossword files

Usage: xd-language-server --stdio
       xd-language-server --node-ipc | --socket=<port> | --pipe=<name>

Settings go in the client's initializationOptions, or the "xd" section of its settings:
  { "severities": { "unchecked-square": "off", "duplicate-answer": "error" } }
`

const args = process.argv.slice(2)
if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write(usage)
} else if (!args.some((arg) => /^--(stdio|node-ipc|socket|pipe)\b/.test(arg))) {
  process.stderr.write(usage)
  process.exitCode = 1
} else {
  // The connection reads its transport from the arguments
  startXDLanguageServer(createConnection())
}
