'use strict'

const path = require('node:path')
const { defineWinUIHost } = require('dynwinrt-jsx/host')
const { winAppSdk } = require('dynwinrt-jsx-winui/metadata')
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
