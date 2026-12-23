// Exercise the shipped executable and its embedded renderer on a disposable runner.
const { _electron } = require('playwright-core')
const { setTimeout: wait } = require('node:timers/promises')
const { fs, join, assert, exe, root, env, profile, installed, json, sha } = require('./env.cjs')
const host = json('evidence/host.json')
const plugin = json('evidence/plugin.json')
const report = {host, plugin, passed: false, checks: [], screenshots: {}, launches: []}
const save = () => fs.writeFileSync('evidence/report.json', JSON.stringify(report, null, 2))
function step(name) {
  console.log(name)
  report.step = name
  save()
}
function check(name, value) {
  assert.ok(value, name)
  report.checks.push(name)
  save()
}
async function prepare() {
  const socket = require('node:net').createServer()
  await new Promise((ok, fail) => socket.once('error', fail).listen(0, '127.0.0.1', ok))
  const port = socket.address().port
  await new Promise(ok => socket.close(ok))
  assert(![8765,18765].includes(port))
  report.port = port
  const documents = join(root,'documents')
  fs.mkdirSync(documents)
  fs.writeFileSync(join(profile,'cordis.yml'),'[]\n')
  fs.writeFileSync(join(profile,'cordis.patch.yml'), `- id: webserver
  config:
    host: 127.0.0.1
    port: ${port}
- id: dsh-token-monitor
  config:
    notificationsEnabled: false
    wechatNotificationsEnabled: false
- id: workspace-controller
  config:
    documentsDirectory: ${JSON.stringify(documents)}
- id: ui-settings-account
  config:
    version: 1
    step: done
    developerTools: true
    completion: api-key
`)
  const ledger = join(env.DSH_HOME, 'data/dsh-token-monitor')
  fs.mkdirSync(ledger, {recursive:true})
  const row = {
    sessionId:'desktop-fixture', turn:1, step:1, sourceEventSeq:1, timestamp:Date.now(),
    provider:'deepseek-official', model:'deepseek-v4-flash', inputTokens:1000000,
    cacheReadTokens:0, cacheWriteTokens:0, outputTokens:0, reasoningTokens:0,
    costInput:1, costCache:0, costCacheRead:0, costCacheWrite:0, costOutput:0, cost:1,
    peak:false, billingStatus:'priced'
  }
  fs.writeFileSync(join(ledger,'usage.jsonl'),JSON.stringify(row)+'\n',{flag:'wx'})
}
async function shot(page, name, target) {
  await target.waitFor({state:'visible'})
  await page.waitForTimeout(400)
  assert(await target.isVisible())
  const path = 'evidence/'+name+'.png'
  await page.screenshot({path, timeout:15000})
  report.screenshots[name] = sha(path)
  save()
}
async function launch(phase) {
  step(phase + ' desktop launch')
  const app = await _electron.launch({executablePath:exe, args:[
    '--user-data-dir='+join(root,'electron'), '--lang=zh-CN',
    '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=localhost;127.0.0.1;[::1]',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'
  ],env,cwd:root,timeout:60000})
  let page
  const observed = {phase, pid:app.process().pid, pageErrors:0, consoleErrors:0}
  report.launches.push(observed)
  try {
    observed.version = await app.evaluate(({app}) => app.getVersion())
    check(phase+' running desktop version', observed.version === host.hostVersion)
    for(let i=0; i<300 && !page; i++) {
      page = app.windows().find(w => w.url().startsWith('dsh-app:'))
      if(!page) await wait(200)
    }
    assert(page,'missing desktop window')
    page.setDefaultTimeout(20000)
    page.on('pageerror', () => observed.pageErrors++)
    observed.diagnostics = {}
    page.on('console', m => {
      if(m.type()!=='error') return
      observed.consoleErrors++
      // Preserve error categories without storing full messages, credentials or URLs.
      const kind = m.text().match(/net::ERR_[A-Z_]+|status of \d{3}|Content Security Policy|\w+Error\b/)?.[0] ?? 'other'
      observed.diagnostics[kind] = (observed.diagnostics[kind] ?? 0)+1
    })
    page.on('response', res => {
      const path = new URL(res.url()).pathname
      if (/^\/(api\/token-monitor|token-monitor-assets)\//.test(path) && res.status()>=400) {
        observed.pluginHttpFailures ??= []
        const route = path.match(/^\/(?:api\/token-monitor|token-monitor-assets)\/[a-z-]+/)?.[0]
        observed.pluginHttpFailures.push({status:res.status(), route})
      }
    })
    step(phase+' desktop bootstrap')
    await page.waitForFunction(() => location.protocol === 'dsh-app:' && window.dshDesktopBoot && !document.body.innerText.includes('Loading plugins'),null,{timeout:90000})
    for (const win of app.windows().filter(w=>w.url().includes('welcome.html'))) {
      await win.waitForFunction(()=>!!window.dshWelcome)
      await win.evaluate(()=>window.dshWelcome.skip())
    }
    await page.evaluate(()=>window.dshDesktopBoot.ready())
    await app.evaluate(({BrowserWindow})=>{
      const w = BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('dsh-app:'))
      w.setContentSize(1260,900)
      w.show()
      w.focus()
    })
    step(phase+' balance widget')
    const card = page.locator('[data-token-monitor-balance]').first()
    await card.waitFor({state:'visible',timeout:45000})
    const state = json(join(profile,'.dsh-damage-pulse/module-state.json'))
    check(phase+' loaded plugin revision', state.version===plugin.version && !state.restartRequired &&
      state.manifest.core.find(f=>f.root==='client' && f.path==='client.js')?.sha256===plugin.client)
    step(phase+' authenticated API and synthetic ledger')
    const result = await page.evaluate(async()=>{
      const get = async path=>{
        const response = await fetch('/api/token-monitor/'+path)
        if(!response.ok) throw Error(path+' HTTP '+response.status)
        return response.json()
      }
      const settings = await get('settings')
      const usage = await get('usage')
      const summary = await get('usage-summary?range=all')
      const modules = await get('modules')
      const image = new Image()
      image.src='/token-monitor-assets/whale-girl/idle.png'
      await image.decode()
      return {budget:settings.settings.dailyBudgetCny, revision:settings.revision, packageVersion:modules.packageVersion,
        count:usage.length, model:usage[0]?.model, amount:summary.spendCny,
        modules:modules.modules.filter(m=>m.status==='installed').map(m=>m.id).sort(),
        image:[image.naturalWidth,image.naturalHeight]}
    })
    observed.results = result
    console.log(result)
    check(phase+' billed exactly one yuan', result.count===1 && result.model==='deepseek-v4-flash' && result.amount===1)
    check(phase+' five installed modules',result.modules.join(',')==='billing,notify,overview,pet,wechat')
    check(phase+' loaded full package matches the module release',result.packageVersion===plugin.version)
    check(phase+' image decoded',result.image.every(x=>x>0))
    step(phase+' animated companion')
    const canvas = page.locator('[data-token-monitor-whale-layer] canvas')
    await canvas.waitFor()
    observed.frames = await canvas.evaluate(async el=>{
      const ctx = el.getContext('2d')
      const frames = new Set()
      for(let n=0;n<50 && frames.size<2;n++){
        const pixels = ctx.getImageData(0,0,el.width,el.height).data
        if (pixels.some((b,i)=>i%4===3 && b>0)) {
          const hash = await crypto.subtle.digest('SHA-256',pixels)
          frames.add(Array.from(new Uint8Array(hash)).join('.'))
        }
        await new Promise(resolve=>setTimeout(resolve,150))
      }
      return frames.size
    })
    check(phase+' one animated canvas', observed.frames===2 && await canvas.count()===1)
    await shot(page, phase, card)
    if (phase==='first') {
      step('reject unauthenticated write')
      const response = await fetch('http://127.0.0.1:'+report.port+'/api/token-monitor/settings',{
        method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:result.revision,patch:{dailyBudgetCny:777}})
      })
      check('unauthenticated write rejected',[401,403].includes(response.status))
      step('write isolated budget')
      const value = await page.evaluate(async revision=>{
        const r = await fetch('/api/token-monitor/settings',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:revision,patch:{dailyBudgetCny:42.5}})})
        return r.ok && (await r.json()).settings.dailyBudgetCny
      },result.revision)
      check('budget saved', result.budget!==42.5 && value===42.5)
      step('show usage details from the balance menu')
      await card.click({button:'right'})
      const item = page.getByRole('menuitem',{name:/用量|Usage/i}).first()
      await shot(page,'menu',item)
      await item.click()
      const details=page.locator('[data-token-monitor-layer="details"]')
      await details.locator('tbody tr').first().waitFor()
      await shot(page,'usage',details)
      step('check desktop theme and fee row')
      const initial = await page.evaluate(()=>document.body.hasAttribute('data-ds-dark-theme'))
      // Drive the renderer's system media query. Let Harness update its own theme.
      await page.emulateMedia({colorScheme:initial?'light':'dark'})
      await page.waitForFunction(prev=>document.body.hasAttribute('data-ds-dark-theme')!==prev,initial)
      const scene = await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--tm-glass-scene'))
      check('system theme changed the plugin scene',scene.includes(initial?'usage-morning.png':'usage-moon.png'))
      await shot(page,'alternate-theme',details)
      await page.emulateMedia({colorScheme:initial?'dark':'light'})
      await page.waitForFunction(prev=>document.body.hasAttribute('data-ds-dark-theme')===prev,initial)
      await details.getByRole('button',{name:/收起概览|Collapse overview/i}).click()
      await shot(page,'fee-row',details.locator('td[data-column="fee"]').first())
      const fees=await details.locator('td[data-column="fee"]').allInnerTexts()
      console.log('Rendered costs',fees)
      check('rendered fee',fees.some(t=>/[¥￥]\s*1(?:\.0+)?(?![\d.])/.test(t)))
    } else {
      check('budget persisted across restart',result.budget===42.5)
      step('notification settings')
      await card.click({button:'right'})
      await page.locator('[data-token-monitor-layer="context-menu"]').getByText(/通知设置|Notification settings/i).click()
      await shot(page,'settings',page.locator('[data-token-monitor-layer="settings"]'))
    }
    if (phase==='restart') {
      await page.keyboard.press('Escape')
      await page.locator('[data-token-monitor-layer="settings"]').waitFor({state:'hidden'})
      await card.click({button:'right'})
      await page.locator('[data-token-monitor-layer="context-menu"]').getByText(/计费规则|Billing rules/i).click()
      await shot(page,'billing',page.locator('[data-token-monitor-layer="billing"]'))
    }
    await page.waitForTimeout(500)
    check(phase+' no uncaught renderer errors',observed.pageErrors===0)
    check(phase+' no plugin HTTP errors',!observed.pluginHttpFailures?.length)
  } catch (error) {
    if (page && !page.isClosed()) await shot(page,'failure',page.locator('body')).catch(()=>{})
    throw error
  } finally {
    // Snapshot at the boundary. During shutdown the renderer can outlive the host.
    const live = structuredClone(observed)
    report.launches[report.launches.length-1] = live
    console.log('Closing',phase,live.diagnostics,live.pluginHttpFailures || [])
    await app.close()
    live.shutdown = {
      consoleErrors:observed.consoleErrors-live.consoleErrors,
      pageErrors:observed.pageErrors-live.pageErrors,
      pluginHttpFailures:(observed.pluginHttpFailures || []).slice(live.pluginHttpFailures?.length || 0)
    }
    save()
  }
}
async function main() {
  await prepare()
  await launch('first')
  await launch('restart')
  report.passed=true
  step('PASS')
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      '### Windows x64 · '+host.channel+' · DeepSeek Harness '+host.hostVersion+' · PASS',
      '桌面安装、合成账单、动画、菜单、设置保存和重启均通过。可下载 windows-desktop-'+host.channel+' 产物查看截图、loader.json 和 report.json。',
      json('evidence/loader.json').baseline ? '该版本在桌面基线内。' : '这是基线外的实测版本。请审核本次结果后再更新桌面基线。',
      '', '插件 '+plugin.version+' · '+report.checks.length+' 项检查 · SHA-256 `'+plugin.tgz+'`',
      '', '提交 `'+host.source+'`。仅验证隔离桌面，不含真实账户或付费调用。', ''
    ].join('\n'))
  }
}
main().catch(error=>{
  console.error(error.message.slice(0,350))
  process.exitCode=1
})
