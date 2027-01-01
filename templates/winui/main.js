'use strict'

const {
  defineWinUIHost,
} = require('winui-jsx/host')
const { winAppSdk } = require('winui-jsx-bindings/metadata')
const WinUIRuntime = require('@microsoft/dynwinrt')
const {
  createDefaultPersistedAppState,
  isAppState,
  isPersistedAppState,
} = require('./dist/app-state.js')

const host = defineWinUIHost({
  rootDirectory: __dirname,
  runtime: WinUIRuntime,
  bootstrap: winAppSdk,
  hotReload: {
    reloadFiles: [],
  },
  state: {
    channel: 'app-state',
    defaultState: createDefaultPersistedAppState,
    validate: isPersistedAppState,
    validateState: isAppState,
    initialize(loaded) {
      return {
        ...loaded.state,
        status: 'starting',
        persistenceError: loaded.error,
      }
    },
    persist(state) {
      return {
        version: 1,
        count: state.count,
        darkTheme: state.darkTheme,
        updatedAt: state.updatedAt,
      }
    },
    isReady: (state) => state.status === 'running',
    describe(_state, persisted) {
      return {
        count: persisted.count,
        updatedAt: persisted.updatedAt,
      }
    },
  },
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
