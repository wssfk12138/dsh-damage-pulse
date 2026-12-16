/**
 * After testing a new desktop version, add its exact version here, then run
 * pnpm compat:write. Packaging checks the generated declarations without
 * rewriting package.json (the packer may already have read the manifest).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import semver from 'semver'

const legacy = [
  '^0.1.0-rc.5', '^0.1.1-rc.2', '^0.1.2-alpha.1', '^0.1.3-alpha.1',
  '^0.1.5-alpha.1', '^0.1.6-alpha.1', '^0.1.7-rc.2',
]

export const supportedVersions = [
  '0.2.0-rc.2',
  '0.2.1-rc.1', '0.2.1-rc.2', '0.2.1-rc.3', '0.2.1-rc.4', '0.2.1-rc.5',
  '0.2.2-alpha.2', '0.2.2-alpha.2-ce7073d-dirty', '0.2.2-alpha.3',
  '0.2.2-rc.1', '0.2.2-rc.2', '0.2.2-rc.3', '0.2.2-rc.4', '0.2.2-rc.5',
  '0.2.3-alpha.1', '0.2.3-alpha.2', '0.2.3-alpha.3', '0.2.3-alpha.4',
  '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3',
]

const prefix = '@deepseek-ai/dsh-'
// These real peers are in both the desktop inventory and dshmarket's
// corePackageNames(null) fallback. Discovery discards each range over 256.
const anchors = ['home-paths', 'llm', 'session', 'tools']
const limit = 256
const join = parts => parts.join('||')

// Shortest cover of a consecutive block, permitting gaps ONLY outside the
// exact block assigned to this peer. npm's default prerelease rules differ
// from DSH's includePrerelease mode, so both must admit every covered pin.
function makeCover() {
  const cache = new Map()
  function cover(pins) {
    const key = join(pins)
    if (pins.length < 2) return key
    if (cache.has(key)) return cache.get(key)
    let best = key
    for (let end = 1; end <= pins.length; end++) {
      const term = end === 1 ? pins[0] : '>=' + pins[0] + ' <=' + pins[end - 1]
      if (end > 1 && !pins.slice(0, end).every(v =>
        semver.satisfies(v, term) && semver.satisfies(v, term, { includePrerelease: true }))) continue
      const candidate = end === pins.length ? term : term + '||' + cover(pins.slice(end))
      if (candidate.length < best.length) best = candidate
    }
    cache.set(key, best)
    return best
  }
  return cover
}

// Each peer pins one contiguous block exactly. Its intervals on the left
// and right stop at actual pins outside that block. Thus every unsupported
// gap is rejected by at least one anchor, including gaps between blocks.
function discoveryRanges(pins) {
  const cover = makeCover()
  const blocks = new Map()
  function block(start, end) {
    const id = start + ':' + end
    if (!blocks.has(id)) {
      blocks.set(id, join([cover(pins.slice(0, start)), ...pins.slice(start, end),
        cover(pins.slice(end))].filter(Boolean)))
    }
    return blocks.get(id)
  }
  let best
  function partition(start, ranges) {
    const remaining = anchors.length - ranges.length
    if (remaining > 1) {
      for (let end = start + 1; end <= pins.length - remaining + 1; end++) {
        partition(end, [...ranges, block(start, end)])
      }
      return
    }
    // The two filesystem peers have always used a shorter 0.1 declaration.
    // Give the longest suffix to home-paths to minimize the longest range.
    const suffixes = [...ranges, block(start, pins.length)].sort((a, b) => b.length - a.length)
    const values = suffixes.map((s, i) => join([i === 0 ? legacy[0] : join(legacy), s]))
    const max = Math.max(...values.map(r => r.length))
    const total = values.reduce((n, r) => n + r.length, 0)
    if (!best || max < best.max || (max === best.max && total < best.total)) {
      best = { values, max, total, atomic: join([legacy[0], suffixes[1]]) }
    }
  }
  partition(0, [])
  if (!best || best.max > limit) {
    throw new Error('Cannot encode the tested versions in four dshmarket ranges of at most 256 characters. Review compatibility before packing.')
  }
  const short = new Map(anchors.map((name, i) => [prefix + name, best.values[i]]))
  short.set(prefix + 'atomic-write', best.atomic)
  return short
}

export function generateCompatibility(manifest, versions = supportedVersions) {
  const pins = [...versions].sort(semver.compare)
  if (new Set(pins).size !== pins.length || pins.some(v => semver.valid(v) !== v || semver.lt(v, '0.2.0-0'))) {
    throw new Error('Expected unique, exact DSH versions from 0.2 onwards')
  }
  const short = discoveryRanges(pins)
  const peers = { ...manifest.peerDependencies }
  for (const name of short.keys()) {
    if (!Object.hasOwn(peers, name)) throw new Error('Missing discovery peer ' + name)
  }
  const full = [...legacy, ...pins]
  for (const name of Object.keys(peers)) {
    if (name.startsWith(prefix)) peers[name] = short.get(name) ?? full.join(' || ')
  }
  return { ...manifest, engines: { ...manifest.engines, dsh: join(full) }, peerDependencies: peers }
}

export function checkCompatibility(manifest) {
  const expected = generateCompatibility(manifest)
  if (manifest.engines?.dsh !== expected.engines.dsh ||
      Object.entries(expected.peerDependencies).some(([k, v]) => manifest.peerDependencies[k] !== v)) {
    throw new Error('Stale DSH compatibility declarations. Run pnpm compat:write and review package.json.')
  }
}

// Node 24.0 and 24.1 predate import.meta.main. Their CLI still supplies
// the absolute entry path in argv[1]. Imports must not run the commands.
const isMain = import.meta.main ?? (process.argv[1] !== undefined && process.argv[1] === import.meta.filename)
if (isMain) {
  const file = new URL('../package.json', import.meta.url)
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const mode = process.argv[2] ?? '--check'
  if (mode === '--write') {
    const updated = generateCompatibility(manifest)
    writeFileSync(file, JSON.stringify(updated, null, 2) + '\n')
  } else if (mode !== '--check') {
    throw new Error('Expected --check or --write')
  }
  checkCompatibility(JSON.parse(readFileSync(file, 'utf8')))
  console.log('DSH compatibility declarations verified')
}
