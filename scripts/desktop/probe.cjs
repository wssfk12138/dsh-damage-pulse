const {execFileSync} = require('node:child_process')
const semver = require('semver')

// The native gate checks engines.dsh first. Exercise its peer-only path too,
// then check the two independent host packages against their own versions.
const probe = `
  const path = require('node:path')
  const fs = require('node:fs')
  const base = path.join(path.dirname(process.execPath),'resources/app.asar/dsh/node_modules/@deepseek-ai')
  const boot = require(path.join(base,'dsh-app-boot/lib/index.js'))
  const doc = JSON.parse(fs.readFileSync(0,'utf8'))
  const {engines, ...peers} = doc
  const unmet = p => Object.keys(boot.evaluatePluginCompatibility(p)?.requirements ?? {})
  const utilities = Object.fromEntries(['cordis','schemastery'].map(name => [
    '@deepseek-ai/'+name, JSON.parse(fs.readFileSync(path.join(base,name,'package.json'),'utf8')).version
  ]))
  console.log(JSON.stringify({version:boot.getDshRuntimeVersion(),unmet:unmet(doc),peerUnmet:unmet(peers),utilities}))
`

module.exports = function inspectHost(exe, root, env, manifest) {
  const result = JSON.parse(execFileSync(exe, ['--expose-internals','-e',probe], {
    cwd:root, input:JSON.stringify(manifest), encoding:'utf8', timeout:30000, windowsHide:true,
    env:{...env,ELECTRON_RUN_AS_NODE:'1'}
  }))
  const utilityUnmet = Object.entries(result.utilities).filter(([name, version]) => {
    const range = manifest.peerDependencies?.[name]
    return !range || !semver.satisfies(version, range)
  }).map(([name]) => name)
  const baseline = manifest.dsh?.compatibility?.dshReleases?.[result.version] === 'compatible'
  return {...result, utilityUnmet, baseline}
}
