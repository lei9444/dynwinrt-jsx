'use strict'

const {
  parentPort,
  workerData,
} = require('node:worker_threads')

const statePort = workerData.statePort
const timeout = setTimeout(() => {
  parentPort.off('message', onMessage)
  parentPort.postMessage({
    type: 'hot-reload-probe-timeout',
  })
  statePort.close()
  parentPort.close()
}, 5_000)

function onMessage(message) {
  if (message?.type !== 'hot-reload') {
    return
  }
  clearTimeout(timeout)
  parentPort.off('message', onMessage)
  parentPort.postMessage({
    type: 'hot-reload-probe',
    value: message,
  })
  statePort.close()
  parentPort.close()
}

parentPort.on('message', onMessage)
parentPort.postMessage({
  type: 'hot-reload-probe-ready',
  hotReloadEnabled: workerData.hotReloadEnabled,
})
