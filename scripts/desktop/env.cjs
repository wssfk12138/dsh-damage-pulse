const fs = require('node:fs')
const {join, dirname, resolve} = require('node:path')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {DSH_EXE: exe, DSH_ROOT: root} = process.env
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
assert.equal(resolve(root), resolve(process.env.RUNNER_TEMP, 'dsh-test'))
assert.equal(resolve(exe), resolve(root, 'app/DeepSeek Harness.exe'))
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|pathext|systemroot|windir|comspec|systemdrive|programfiles|programdata|os|processor_architecture|number_of_processors)$/i.test(key)))
for (const [key, dir] of Object.entries({
  TEMP:'tmp', TMP:'tmp', DSH_HOME:'home', HOME:'user', USERPROFILE:'user',
  APPDATA:'roaming', LOCALAPPDATA:'local', WECHAT_NOTIFY_DATA_DIRECTORY:'wechat',
  NPM_CONFIG_CACHE:'npm-cache', npm_config_store_dir:'store', XDG_CACHE_HOME:'cache',
  XDG_CONFIG_HOME:'config', XDG_DATA_HOME:'data', XDG_STATE_HOME:'state'
})) {
  env[key] = join(root, dir)
  fs.mkdirSync(env[key], {recursive:true})
}
env.WECHAT_NOTIFY_CLAWBOT_INDEX = join(root,'wechat/disabled.cjs')
const profile = join(env.DSH_HOME,'profiles/desktop')
const installed = join(profile,'node_modules/dsh-damage-pulse')
const json = file => JSON.parse(fs.readFileSync(file,'utf8'))
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
module.exports = {fs, join, dirname, resolve, assert, exe, root, env, profile, installed, json, sha}
