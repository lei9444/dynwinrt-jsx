'use strict'

const path = require('node:path')
const { defineWinUIHost } = require('winui-jsx/host')
const { winAppSdk } = require('winui-jsx-bindings/metadata')
const WinUIRuntime = require('@microsoft/dynwinrt')

const host = defineWinUIHost({
  rootDirectory: __dirname,
  runtime: WinUIRuntime,
  bootstrap: winAppSdk,
  workerPath: path.join(__dirname, 'dist', 'app.js'),
})

host.run().then(
  (code) => {
    process.exitCode = code
  },
  (error) => {
    console.error(error)
    process.exitCode = 1
  },
)
