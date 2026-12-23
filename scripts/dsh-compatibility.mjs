/** Compile the reviewed host policy into the package consumed by DSH. */
import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import semver from 'semver'
import { historical, desktopBaselines, tracks, exclusions, legacy, hostUtilities, discoveryMode } from './dsh-hosts.mjs'
import { discoveryRanges, marketPeers } from './dsh-market-ranges.mjs'

export const knownVersions = [...historical, ...desktopBaselines]
const prefix = '@deepseek-ai/dsh-'

function validatePins(pins) {
  if (new Set(pins).size !== pins.length || pins.some(v => typeof v !== 'string' ||
      semver.valid(v) !== v || semver.lt(v, '0.2.0-0'))) {
    throw new Error('Expected unique, exact DSH versions from 0.2 onwards')
  }
}

export function reservations(lines, blocked = []) {
  validatePins(knownVersions)
  validatePins(blocked)
  const pins = []
  for (const { release, stable = false, ...channels } of lines) {
    if (semver.valid(release) !== release || semver.prerelease(release) || typeof stable !== 'boolean') {
      throw new Error('Invalid release track: ' + release)
    }
    for (const [channel, count] of Object.entries(channels)) {
      if (!['alpha', 'beta', 'rc'].includes(channel) || !Number.isSafeInteger(count) || count < 1 || count > 99) {
        throw new Error('Invalid prerelease track: ' + channel)
      }
      for (let n = 1; n <= count; n++) pins.push(release + '-' + channel + '.' + n)
    }
    if (stable) pins.push(release)
  }
  validatePins(pins)
  for (const v of blocked) {
    if (!pins.includes(v) || knownVersions.includes(v)) throw new Error('Review exclusion: ' + v)
  }
  return pins.filter(v => !knownVersions.includes(v) && !blocked.includes(v)).sort(semver.compare)
}

export const reservedVersions = reservations(tracks, exclusions)
export const supportedVersions = [...knownVersions, ...reservedVersions]

export function hostStatus(version) {
  if (typeof version !== 'string' || !semver.valid(version)) return 'invalid'
  const v = semver.valid(version)
  if (desktopBaselines.includes(v)) return 'desktop'
  if (reservedVersions.includes(v)) return 'reserved'
  if (historical.includes(v) || legacy.some(r => semver.satisfies(v, r, {includePrerelease: true}))) return 'legacy'
  return exclusions.includes(v) ? 'excluded' : 'outside'
}

export function generateCompatibility(manifest, versions = supportedVersions, mode = discoveryMode) {
  validatePins(versions)
  const pins = [...versions].sort(semver.compare)
  const full = [...legacy, ...pins]
  const peers = { ...manifest.peerDependencies }
  if (mode !== 'indexed' && mode !== 'full') throw new Error('Unrecognized discovery mode')
  const short = mode === 'indexed' ? discoveryRanges(pins) : new Map()
  if (!short) throw new Error('The 256-character market index no longer fits. Review compat:report and choose full mode in dsh-hosts.mjs to keep the exact host gate.')
  for (const name of marketPeers) {
    if (!Object.hasOwn(peers, name)) throw new Error('Missing discovery peer ' + name)
  }
  for (const name of Object.keys(peers)) {
    if (name.startsWith(prefix)) peers[name] = short.get(name) ?? full.join(' || ')
  }
  Object.assign(peers, hostUtilities)
  const dshReleases = Object.fromEntries(desktopBaselines.filter(v => pins.includes(v)).map(v => [v, 'compatible']))
  const dsh = { ...manifest.dsh, compatibility: { ...manifest.dsh?.compatibility, dshReleases } }
  return { ...manifest, dsh, engines: { ...manifest.engines, dsh: full.join('||') }, peerDependencies: peers }
}

export function checkCompatibility(manifest) {
  const expected = generateCompatibility(manifest)
  if (!isDeepStrictEqual(expected, manifest)) {
    throw new Error('Stale DSH compatibility declarations. Run pnpm compat:write and review package.json.')
  }
}

const isMain = import.meta.main ?? (process.argv[1] !== undefined && process.argv[1] === import.meta.filename)
if (isMain) {
  const file = new URL('../package.json', import.meta.url)
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const mode = process.argv[2] ?? '--check'
  if (mode === '--report') {
    const ranges = discoveryRanges([...supportedVersions].sort(semver.compare))
    const versions = process.argv.slice(3)
    console.log(JSON.stringify({
      desktopBaselines, tracks, exclusions, reserved: reservedVersions.length, discoveryMode,
      versions: Object.fromEntries(versions.map(v => [v, hostStatus(v)])),
      marketLimit: 256, marketMax: ranges ? Math.max(...Array.from(ranges.values(), r => r.length)) : null,
    }, null, 2))
    if ((discoveryMode === 'indexed' && !ranges) || versions.some(v => ['invalid', 'outside', 'excluded'].includes(hostStatus(v)))) process.exitCode = 1
  } else {
    if (mode === '--write') {
      const updated = generateCompatibility(manifest)
      writeFileSync(file, JSON.stringify(updated, null, 2) + '\n')
    } else if (mode !== '--check') {
      throw new Error('Expected --check, --report or --write')
    }
    checkCompatibility(JSON.parse(readFileSync(file, 'utf8')))
    console.log('DSH compatibility declarations verified')
  }
}
