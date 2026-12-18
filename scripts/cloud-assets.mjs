// Build all update assets from the actual packed bytes, without a second compilation.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const [root, output] = process.argv.slice(2)
const read = path => readFileSync(resolve(root, path))
const pkg = JSON.parse(read('package.json'))
const source = JSON.parse(readFileSync('package.json'))
assert.equal(pkg.name, 'dsh-damage-pulse')
assert.equal(pkg.version, source.version)
assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
assert.deepEqual(pkg.engines, source.engines)
assert.deepEqual(pkg.peerDependencies, source.peerDependencies)
const note = 'docs/releases/v' + pkg.version + '.md'
assert.ok(read(note).equals(readFileSync(note)) && read(note).length > 0)
const prefix = resolve(output, 'token-monitor-' + pkg.version + '.')
const bytes = read('runtime/manifest.json')
assert.ok(bytes.equals(readFileSync('runtime/manifest.json')))
const manifest = JSON.parse(bytes)
assert.equal(manifest.version, pkg.version)
assert.equal(manifest.schemaVersion, 1)
const groups = [{ id: 'core', files: manifest.core }, ...manifest.modules]
assert.deepEqual(groups.map(g => g.id).sort(), ['billing', 'core', 'notify', 'overview', 'pet', 'wechat'])
const seen = new Set()
for (const group of groups) {
  assert.ok(group.files.length)
  const files = group.files.map(file => {
    const key = file.root + '/' + file.path
    assert.match(key, /^(assets|client|host)\//)
    assert.ok(!key.includes('\\') && !key.split('/').some(part => ['', '.', '..'].includes(part)))
    assert.ok(!seen.has(key))
    seen.add(key)
    const data = read('runtime/' + key)
    assert.equal(data.length, file.size)
    assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256)
    return { key, data: data.toString('base64') }
  })
  writeFileSync(prefix + group.id + '.json.gz', gzipSync(JSON.stringify({ schemaVersion: 1, files })))
}
writeFileSync(prefix + 'manifest.json', bytes)
console.log('Verified runtime files:', seen.size)
