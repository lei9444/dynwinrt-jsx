'use strict'

const { parentPort } = require('node:worker_threads')

parentPort.postMessage({ type: 'ready' })
parentPort.postMessage({
  type: 'diagnostics',
  value: {
    nativeCreated: 2,
    nativeDisposed: 2,
    activeNative: 0,
    componentsMounted: 1,
    componentsDisposed: 1,
    activeComponents: 0,
    listEntriesCreated: 0,
    listEntriesReused: 0,
  },
})
parentPort.close()
