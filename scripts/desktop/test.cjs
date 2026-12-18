const { _electron } = require('playwright-core')
const {fs, join, exe, root, env, profile} = require('./env.cjs')
fs.writeFileSync(join(profile,'cordis.yml'),'[]\n')
console.log('Launching isolated desktop')
async function run() {
  const app = await _electron.launch({executablePath:exe, args:['--user-data-dir='+join(root,'electron'),'--proxy-server=http://127.0.0.1:9'],env,cwd:root,timeout:60000})
  try {
    console.log('Desktop version', await app.evaluate(({app})=>app.getVersion()))
    await app.firstWindow()
    await new Promise(resolve=>setTimeout(resolve,15000))
    console.log('Desktop windows',app.windows().map(w=>new URL(w.url()).protocol))
  } finally { await app.close() }
}
run().catch(e=>{console.error(e.message.slice(0,350));process.exit(1)})
