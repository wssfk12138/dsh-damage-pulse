/**
 * dshmarket 1.88.x discards a single field over 256 characters. This is only
 * the index for discovery. DSH installation always uses the complete engine.
 * The intersection must be exact even with only corePackageNames(null).
 */
import { legacy } from './dsh-hosts.mjs'

const prefix = '@deepseek-ai/dsh-'
const limit = 256
const join = items => items.filter(Boolean).join('||')

// These are host contracts already consumed by the plugin. The event types
// live in agent, the emitting loop in agent-loop, and the balance provider
// reads launch-environment. Do not add artificial peers for more text space.
const groups = [
  { names: ['home-paths', 'llm', 'agent', 'agent-loop', 'launch-environment'], initial: legacy[0] },
  { names: ['session'], initial: join(legacy.slice(0, 2)) },
  { names: ['tools'], initial: join(legacy) },
]
export const marketPeers = [...groups.flatMap(g => g.names), 'atomic-write'].map(name => prefix + name)

// Shortest unions for the unassigned side of a block. An interval may
// span a prerelease only if one endpoint names its exact base tuple (npm).
// Build every prefix and suffix once, including the single-pin alternative.
function covers(pins, reverse, compact) {
  const values = reverse ? [...pins].reverse() : pins
  const pre = values.map(v => v.includes('-') ? v.split('-')[0] : null)
  const best = ['']
  for (let end = 0; end < values.length; end++) {
    let result = join([best[end], values[end]])
    const bases = new Set()
    for (let start = end; start >= 0; start--) {
      if (pre[start]) bases.add(pre[start])
      if (bases.size > 2) break
      if (start === end || [...bases].some(b => b !== pre[start] && b !== pre[end])) continue
      let low = reverse ? values[end] : values[start]
      let high = reverse ? values[start] : values[end]
      if (compact) {
        // Widen *only* the unassigned side. Never cross into this peer's
        // exact slice. The peer owning the first pin of a tuple still
        // rejects everything below it. The last pin guards the upper end.
        const boundary = values[end + 1]?.split('-')[0]
        if (!reverse || low.split('-')[0] !== boundary) low = low.replace(/-.+$/, '-0')
        if (reverse || high.split('-')[0] !== boundary) high = high.replace(/-(alpha|beta|rc)\..+$/, '-z')
      }
      const span = '>=' + low + ' <=' + high
      const option = reverse ? join([span, best[start]]) : join([best[start], span])
      if (option.length < result.length) result = option
    }
    best.push(result)
  }
  return reverse ? best.reverse() : best
}

// A peer owns an exact slice, closed on both sides by actual pins. All gaps
// touching that slice are rejected. The other slices cover the remaining gaps.
// Memoize equivalent prefix budgets instead of enumerating all partitions.
export function discoveryRanges(pins) {
  // Every pin must be represented. Avoid partition search on large archives.
  if (pins.join('||').length > (marketPeers.length - 1) * limit) return undefined
  // Preserve the shipped declarations while the exact endpoints still fit.
  return partition(pins, false) ?? partition(pins, true)
}

function partition(pins, compact) {
  const left = covers(pins, false, compact), right = covers(pins, true, compact)
  const dead = new Set()
  const output = new Map()
  function assign(start, counts) {
    if (start === pins.length) return true
    const key = [start,...counts].join('/')
    if (dead.has(key)) return false
    for (let i = groups.length - 1; i >= 0; i--) {
      const { names, initial } = groups[i]
      if (counts[i] === names.length) continue
      const stem = join([initial, left[start]])
      const next = counts.slice()
      const name = names[next[i]++]
      let exact = stem
      const choices = []
      for (let end = start + 1; end <= pins.length; end++) {
        exact += '||' + pins[end - 1]
        if (exact.length > limit) break
        const value = join([exact, right[end]])
        if (value.length <= limit) choices.push({ end, value })
      }
      for (const { end, value } of choices.reverse()) {
        if (assign(end, next)) {
          output.set(prefix + name, value)
          return true
        }
      }
    }
    dead.add(key)
    return false
  }
  if (!assign(0, groups.map(() => 0))) return undefined
  // Unused peers and the atomic-write utility repeat only a safe cover.
  for (const { names, initial } of groups) {
    for (const name of names) {
      const key = prefix + name
      if (output.has(key)) continue
      const value = join([initial, right[0]])
      if (value.length > limit) return undefined
      output.set(key, value)
    }
  }
  output.set(prefix + 'atomic-write', output.get(prefix + 'home-paths'))
  return output
}
