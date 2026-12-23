// Convert the pnpm payload once, then test the exact archive used by both desktops.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const [cli, input, output] = process.argv.slice(2).map(arg => resolve(arg))
const name = 'dsh-damage-pulse'
const version = JSON.parse(readFileSync('package.json')).version
assert.match(version, /^\d+\.\d+\.\d+$/)
const filename = name + '-' + version + '.tgz'
const base = mkdtempSync(join(tmpdir(), 'dsh-npm-'))
const fixture = randomUUID()
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|SYSTEMDRIVE|OS|PROCESSOR_ARCHITECTURE)$/i.test(key)))
const digest = (bytes, algorithm = 'sha256', encoding = 'hex') => createHash(algorithm).update(bytes).digest(encoding)
const sources = ['_resolved', '_from', '_where', '_location', '_spec', '_args', '_requested', '_path', '_realpath']

async function run(cwd, tool, args) {
  try {
    return (await promisify(execFile)(tool, args, { cwd, env, windowsHide: true, timeout: 120000 })).stdout.trim()
  } catch {
    throw new Error('Isolated ' + (tool === process.execPath ? 'npm ' + args[1] : 'unpack') + ' failed')
  }
}

async function unpack(archive, id) {
  const root = join(base, id)
  mkdirSync(root)
  await run(root, 'tar', ['-xzf', archive])
  const cwd = join(root, 'package')
  const files = {}
  for (const file of readdirSync(cwd, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue
    assert.ok(file.isFile() && file.name.toLowerCase() !== '.npmrc', 'Unexpected file in npm payload')
    const path = join(file.parentPath, file.name)
    files[path.slice(cwd.length + 1)] = digest(readFileSync(path))
  }
  const pkg = JSON.parse(readFileSync(join(cwd, 'package.json')))
  assert.ok(pkg.name === name && pkg.version === version && !pkg.publishConfig && !pkg.workspaces)
  return { cwd, files }
}

// Do not log the request, credentials, npm output or any source values.
function checkRequest(body, expected) {
  const meta = body.versions[version]
  const attachment = body._attachments[filename]
  const uploaded = Buffer.from(attachment.data, 'base64')
  assert.ok(body.name === name && meta.name === name && meta.version === version && meta._npmVersion === '11.16.0')
  assert.ok(body.access === 'public' && body['dist-tags']?.latest === version)
  assert.ok(Object.keys(body.versions).length === 1 && Object.keys(body._attachments).length === 1)
  for (const key of sources) assert.ok(!Object.hasOwn(meta, key), 'Unexpected source field ' + key)
  assert.ok(Object.keys(meta).every(key => !key.startsWith('_') || ['_id', '_nodeVersion', '_npmVersion'].includes(key)))
  assert.ok(attachment.length === uploaded.length && uploaded.equals(expected), 'Uploaded archive differs')
  assert.ok(meta.dist.integrity === 'sha512-' + digest(uploaded, 'sha512', 'base64'))
}

let expected, accepted = 0, rejected = false
const server = createServer(async (req, res) => {
  const reply = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  try {
    assert.ok(req.socket.remoteAddress === '127.0.0.1' && req.url.split('?')[0] === '/' + name)
    if (req.method === 'GET') return reply(404, { error: 'not found' })
    assert.ok(req.method === 'PUT' && req.headers.authorization === 'Bearer ' + fixture)
    let length = 0
    const chunks = []
    for await (const chunk of req) {
      length += chunk.length
      assert.ok(length <= 128 * 1024 * 1024)
      chunks.push(chunk)
    }
    checkRequest(JSON.parse(Buffer.concat(chunks).toString('utf8')), expected)
    accepted++
    reply(201, { ok: true })
  } catch {
    rejected = true
    reply(400, { error: 'Local upload check failed' })
  }
})

try {
  for (const key of ['HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'TMP', 'TEMP', 'TMPDIR', 'NPM_CONFIG_PREFIX', 'NPM_CONFIG_CACHE']) {
    env[key] = join(base, key)
    mkdirSync(env[key])
  }
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const host = '127.0.0.1:' + server.address().port
  const registry = 'http://' + host + '/'
  Object.assign(env, {
    NPM_CONFIG_REGISTRY: registry, NPM_CONFIG_USERCONFIG: join(base, 'user.npmrc'),
    NPM_CONFIG_GLOBALCONFIG: join(base, 'global.npmrc'), NPM_CONFIG_LOGS_MAX: '0',
    NPM_CONFIG_FETCH_RETRIES: '0', NPM_CONFIG_UPDATE_NOTIFIER: 'false', FIXTURE_ONLY: fixture,
  })
  writeFileSync(env.NPM_CONFIG_GLOBALCONFIG, '')
  writeFileSync(env.NPM_CONFIG_USERCONFIG, 'registry=' + registry + '\n//' + host + '/:_authToken=$' + '{FIXTURE_ONLY}\n')
  const npm = (cwd, ...args) => run(cwd, process.execPath, [cli, ...args])
  const original = await unpack(input, 'original')
  assert.equal(await npm(original.cwd, '--version'), '11.16.0')
  await npm(original.cwd, 'pack', '--ignore-scripts', '--pack-destination', base)
  const archive = join(base, filename)
  const final = await unpack(archive, 'final')
  assert.deepEqual(final.files, original.files)
  expected = readFileSync(archive)
  assert.ok((await npm(final.cwd, 'config', 'get', 'registry')) === registry)
  // OIDC and provenance only exist in the protected job. Everything else matches it.
  await npm(final.cwd, 'publish', '.', '--ignore-scripts', '--access', 'public', '--tag', 'latest')
  assert.ok(!rejected && accepted === 1, 'Expected one verified loopback upload')
  copyFileSync(archive, join(output, filename), constants.COPYFILE_EXCL)
  console.log(JSON.stringify({ version, npm: '11.16.0', files: Object.keys(final.files).length,
    absent: sources, accepted, bytes: expected.length, sha256: digest(expected) }))
} finally {
  server.close()
  rmSync(base, { recursive: true, force: true })
}
