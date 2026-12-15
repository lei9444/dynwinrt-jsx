'use strict'

const manifest = require('./bindings-manifest.json')

const winAppSdk = Object.freeze({
  major: manifest.winAppSdk.major,
  minor: manifest.winAppSdk.minor,
  packageId: manifest.winAppSdk.bootstrapPackage,
  packageVersion: manifest.winAppSdk.bootstrapVersion,
  sdkPackage: manifest.winAppSdk.sdkPackage,
  sdkVersion: manifest.winAppSdk.sdkVersion,
})

const dynwinrtRuntimeVersion = manifest.dynwinrtRuntimeVersion
const bindingsManifest = Object.freeze(manifest)

module.exports = {
  bindingsManifest,
  dynwinrtRuntimeVersion,
  winAppSdk,
}
