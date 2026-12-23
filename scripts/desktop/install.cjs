const {execFileSync} = require('node:child_process')
const {fs, join, resolve, assert, exe, root, env, profile, installed, json, sha} = require('./env.cjs')
const archives = fs.readdirSync('candidate').filter(f=>f.endsWith('.tgz'))
assert.equal(archives.length, 1)
const tgz = resolve('candidate', archives[0])
const metadata = JSON.parse(execFileSync('tar.exe', ['-xOzf',tgz,'package/package.json'], {encoding:'utf8'}))
const host = json('evidence/host.json')
const result = require('./probe.cjs')(exe,root,env,metadata)
fs.writeFileSync('evidence/loader.json',JSON.stringify({channel:host.channel,tgz:sha(tgz),...result},null,2))
assert.equal(result.version,host.hostVersion,'Installer and embedded host versions differ')
assert.deepEqual(result.unmet,[], 'DSH '+host.hostVersion+' rejected this package. Check pnpm compat:report '+host.hostVersion+' and the official upgrade guide.')
assert.deepEqual(result.peerUnmet,[], 'DSH peer declarations disagree with the engine. Check loader.json.')
assert.deepEqual(result.utilityUnmet,[], 'Host dependency versions changed. Check loader.json and scripts/dsh-hosts.mjs.')
const cli = join(root,'app/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')
fs.mkdirSync(profile, {recursive:true})
fs.writeFileSync(join(profile,'package.json'), JSON.stringify({
  name:'isolated-desktop', private:true, dependencies:{},
  dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@deepseek-ai/dsh-desktop-host']}}
}))
const args = ['--expose-internals', cli, 'plugin', '--profile', 'desktop', 'add', tgz]
execFileSync(exe, args, {cwd:root, timeout:240000, stdio:'inherit', env:{
  ...env, ELECTRON_RUN_AS_NODE:'1', PNPM_CONFIG_NODE_LINKER:'hoisted', PNPM_CONFIG_AUTO_INSTALL_PEERS:'false'
}})
const pkg = json(join(installed,'package.json'))
assert.equal(pkg.version, json('package.json').version)
assert.equal(pkg.name,'dsh-damage-pulse')
assert.equal(fs.realpathSync(installed).toLowerCase(), installed.toLowerCase())
for (const file of ['package.json','lib/client.js','lib/index.js','runtime/manifest.json']) {
  const packed = execFileSync('tar.exe',['-xOzf',tgz,'package/'+file], {maxBuffer:32*1024*1024})
  assert(packed.equals(fs.readFileSync(join(installed,file))), 'Installed bytes differ for '+file)
}
const manifest = json(join(installed,'runtime/manifest.json'))
assert.equal(manifest.version, pkg.version)
const files = [...manifest.core, ...manifest.modules.flatMap(m=>m.files)]
for (const f of files) assert.equal(sha(join(installed,'runtime',f.root,f.path)),f.sha256)
const proof = {version:pkg.version, tgz:sha(tgz), files:files.length, client:sha(join(installed,'lib/client.js'))}
console.log(proof)
fs.writeFileSync('evidence/plugin.json',JSON.stringify(proof,null,2))
