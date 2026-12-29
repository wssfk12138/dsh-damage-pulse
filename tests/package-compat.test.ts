import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

interface Manifest {
  engines: { dsh: string; node: string }
  peerDependencies: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  dsh?: { client?: { inject?: string[] }; compatibility?: { dshReleases?: Record<string,string> } }
}

const manifest = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as Manifest

const WIRE_CONTRACT_PEERS = [
  "@deepseek-ai/dsh-session",
  "@deepseek-ai/dsh-session-persistence",
  "@deepseek-ai/dsh-session-projection",
  "@deepseek-ai/dsh-session-projection-cache",
] as const

const DUAL_RANGE_PEERS = [
  "@deepseek-ai/dsh-client-connection",
  "@deepseek-ai/dsh-client-ui-conversation",
  "@deepseek-ai/dsh-client-ui-layout",
  "@deepseek-ai/dsh-client-ui-slots",
  "@deepseek-ai/dsh-tools",
] as const

test("host filesystem utilities share the host instead of installing pinned runtime copies", () => {
  const { satisfies } = createRequire(import.meta.url)("semver") as {
    satisfies: (version: string, range: string, options: { includePrerelease: boolean }) => boolean
  }
  for (const name of ["@deepseek-ai/dsh-atomic-write", "@deepseek-ai/dsh-home-paths"]) {
    assert.equal(manifest.dependencies?.[name], undefined, `${name} must not install a separate host copy`)
    if (indexed) assert.ok(manifest.peerDependencies[name].length <= 256, "market discovery must read the host requirement")
    for (const minor of [0, 1, 2, 3, 4, 5, 6, 7, 8, 99]) {
      for (const suffix of ["", "-alpha.1", "-rc.1", "-rc.5", "-rc.8"]) {
        const version = "0.1." + minor + suffix
        assert.equal(satisfies(version, manifest.peerDependencies[name], { includePrerelease: true }),
          satisfies(version, manifest.peerDependencies["@deepseek-ai/dsh-llm"], { includePrerelease: true }),
          name + " must preserve legacy compatibility for " + version)
      }
    }
    assert.equal(manifest.devDependencies?.[name], "0.1.7-alpha.2", `${name} remains available for development`)
  }
})

test("wire-contract peers support DSH 0.1.1-rc.2 and never falsely claim 0.1.0-rc.8", () => {
  for (const name of WIRE_CONTRACT_PEERS) {
    const range = manifest.peerDependencies[name]
    assert.ok(range, `${name} must be declared in peerDependencies`)
    assert.ok(range.includes("0.1.1-rc.2"), `${name} must allow DSH 0.1.1-rc.2, got ${range}`)
    assert.ok(!range.includes("0.1.0-rc.8"), `${name} must not claim DSH 0.1.0-rc.8, got ${range}`)
  }
})

test("client and tools peers keep all supported compatibility legs", () => {
  for (const name of DUAL_RANGE_PEERS) {
    const range = manifest.peerDependencies[name]
    assert.ok(range, `${name} must be declared in peerDependencies`)
    assert.ok(range.includes("0.1.0-rc.5") || range.includes("0.1.0-rc.7"), `${name} should keep the older-client leg, got ${range}`)
    assert.ok(range.includes("0.1.1-rc.2"), `${name} should also allow DSH 0.1.1-rc.2, got ${range}`)
    assert.ok(range.includes("0.1.2-alpha.1"), `${name} should allow DSH Desktop 2.0.4, got ${range}`)
    assert.ok(range.includes("0.1.7-rc.2"), `${name} should allow the newest DSH prerelease, got ${range}`)
    assert.ok(range.includes("0.1.6-alpha.1"), `${name} should allow DSH 0.1.6 alpha hosts, got ${range}`)
  }
})

test("legacy client runtime stays development-only", () => {
  assert.equal(manifest.peerDependencies["@deepseek-ai/dsh-client-runtime"], undefined)
  assert.ok(!manifest.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-runtime"))
  assert.ok(manifest.devDependencies?.["@deepseek-ai/dsh-client-runtime"], "legacy registry regression needs a pinned devDependency")
})

const { satisfies, valid } = createRequire(import.meta.url)("semver") as {
  satisfies: (version: string, range: string, options?: { includePrerelease: boolean }) => boolean
  valid: (version: string) => string | null
}
const { knownVersions, reservedVersions, supportedVersions, generateCompatibility, checkCompatibility } =
  createRequire(import.meta.url)("../scripts/dsh-compatibility.mjs") as {
    knownVersions: string[]
    reservedVersions: string[]
    supportedVersions: string[]
    generateCompatibility: (manifest: Manifest, versions?: string[], mode?: 'indexed' | 'full') => Manifest
    checkCompatibility: (manifest: Manifest) => void
  }

const prefix = "@deepseek-ai/dsh-"
const { discoveryMode, tracks } = createRequire(import.meta.url)("../scripts/dsh-hosts.mjs")
const { reservations, hostStatus } = createRequire(import.meta.url)("../scripts/dsh-compatibility.mjs")
const indexed = discoveryMode === "indexed"
// Frozen regression cases from the first 4.3.16 package, not the release input.
const historical = [
  "0.2.0-rc.2",
  "0.2.1-rc.1", "0.2.1-rc.2", "0.2.1-rc.3", "0.2.1-rc.4", "0.2.1-rc.5",
  "0.2.2-alpha.2", "0.2.2-alpha.2-ce7073d-dirty", "0.2.2-alpha.3",
  "0.2.2-rc.1", "0.2.2-rc.2", "0.2.2-rc.3", "0.2.2-rc.4", "0.2.2-rc.5",
  "0.2.3-alpha.1", "0.2.3-alpha.2", "0.2.3-alpha.3", "0.2.3-alpha.4",
  "0.3.0-alpha.1", "0.3.0-rc.1",
]
const fallback = ["home-paths", "llm", "session", "tools", "agent", "agent-loop", "launch-environment"].map(name => prefix + name)
const short = [...fallback, prefix + "atomic-write"]
const dshPeers = (p: Manifest) => Object.entries(p.peerDependencies).filter(([name]) => name.startsWith(prefix))
const hostMatch = (v: string, range: string) => satisfies(v, range, { includePrerelease: true })

test("direct compatibility checks run even on Node versions without import.meta.main", () => {
  const script = fileURLToPath(new URL("../scripts/dsh-compatibility.mjs", import.meta.url))
  const output = execFileSync(process.execPath, [script, "--check"], { encoding: "utf8", windowsHide: true })
  assert.equal(output.trim(), "DSH compatibility declarations verified")
})

test("generated ranges retain the shipped versions and actual dependencies", () => {
  checkCompatibility(manifest)
  assert.equal(dshPeers(manifest).length, 18)
  assert.equal(manifest.devDependencies?.[prefix + "tools"], "0.1.7-alpha.2")
  assert.ok(manifest.engines.node)
  for (const name of short) assert.equal(manifest.peerDependencies[name].length <= 256, indexed, name)
  for (const v of historical) assert.ok(supportedVersions.includes(v), v)
  for (const [name, range] of dshPeers(manifest)) {
    assert.ok(!range.includes("^0.2"), name)
    assert.ok(!manifest.dependencies?.[name], name)
    for (const v of supportedVersions) {
      assert.ok(satisfies(v, range) && hostMatch(v, range), name + " must accept " + v)
    }
  }
})

const releasedRCs = ["0.3.0-rc.2", "0.3.0-rc.3", "0.3.0-rc.4", "0.3.0-rc.5", "0.4.0-alpha.1", "0.4.0-rc.2", "0.4.1-alpha.1"]
// Independent of the generator so an accidental pin change fails prepack.
const expectedReservations = [
  "0.3.0-rc.6", "0.3.0-rc.7", "0.3.0-rc.8",
  "0.3.0-rc.9", "0.3.0-rc.10", "0.3.0-rc.11", "0.3.0-rc.12", "0.3.0",
  "0.3.1-alpha.1", "0.3.1-alpha.2", "0.3.1-alpha.3", "0.3.1-alpha.4", "0.3.1-alpha.5",
  "0.3.1-rc.1", "0.3.1-rc.2", "0.3.1-rc.3", "0.3.1-rc.4", "0.3.1-rc.5", "0.3.1",
  "0.4.0-alpha.2", "0.4.0-alpha.3", "0.4.0-alpha.4", "0.4.0-alpha.5",
  "0.4.0-alpha.6", "0.4.0-alpha.7", "0.4.0-alpha.8", "0.4.0-alpha.9",
  "0.4.0-rc.1", "0.4.0-rc.3", "0.4.0-rc.4",
  "0.4.0-rc.5", "0.4.0-rc.6", "0.4.0-rc.7", "0.4.0-rc.8", "0.4.0",
  "0.4.1-alpha.2", "0.4.1-alpha.3", "0.4.1-alpha.4", "0.4.1-alpha.5",
  "0.4.1-alpha.6", "0.4.1-alpha.7", "0.4.1-alpha.8", "0.4.1-alpha.9",
  "0.4.1-rc.1", "0.4.1-rc.2", "0.4.1-rc.3", "0.4.1-rc.4",
  "0.4.1-rc.5", "0.4.1-rc.6", "0.4.1-rc.7", "0.4.1-rc.8", "0.4.1",
]
const releasedPins = [...historical, ...releasedRCs]

test("the manifest admits established hosts and the exact reserved builds of the 0.3 and 0.4 lines", () => {
  assert.deepEqual(knownVersions, releasedPins)
  assert.deepEqual(reservedVersions, expectedReservations)
  assert.deepEqual(manifest.engines.dsh.split("||").filter(v => !v.startsWith("^")).sort(), [...releasedPins, ...expectedReservations].sort())
  const peers = dshPeers(manifest)
  assert.equal(peers.length, 18)
  const visible = peers.filter(([, range]) => range.trim().length <= 256)
  const seed = visible.filter(([name]) => fallback.includes(name))
  assert.deepEqual(visible.map(([name]) => name).sort(), indexed ? [...short].sort() : [], "market inventory")
  assert.deepEqual(seed.map(([name]) => name).sort(), indexed ? [...fallback].sort() : [], "fallback inventory")
  for (const v of [...releasedPins, ...expectedReservations]) {
    assert.equal(hostMatch(v, manifest.engines.dsh), true, "engines.dsh must admit " + v + " for the host")
    assert.equal(satisfies(v, manifest.engines.dsh), true, "engines.dsh must admit " + v + " for npm")
    for (const [name, range] of peers) {
      assert.equal(hostMatch(v, range), true, name + " must admit " + v + " for the host")
      assert.equal(satisfies(v, range), true, name + " must admit " + v + " for npm")
    }
    for (const inventory of indexed ? [peers, visible, seed] : [peers]) {
      assert.equal(inventory.every(([, range]) => hostMatch(v, range)), true, "market inventory must admit " + v)
      assert.equal(inventory.every(([, range]) => satisfies(v, range)), true, "npm inventory must admit " + v)
    }
  }
  // Short peers are intersected. A single peer can span a gap that
  // another peer explicitly excludes.
  for (const v of ["0.3.0-rc.13", "0.3.1-alpha.6", "0.3.1-rc.6", "0.3.2", "0.4.0-alpha.10", "0.4.0-rc.9", "0.4.0-beta.1", "0.4.2", "0.5.0-alpha.1"]) {
    for (const match of [hostMatch, satisfies]) {
      assert.equal(match(v, manifest.engines.dsh), false, "engine " + v)
      for (const inventory of indexed ? [peers, visible, seed] : [peers]) {
        assert.equal(inventory.every(([, range]) => match(v, range)), false, "inventory " + v)
      }
    }
  }
})

function checkDecisions(p: Manifest, pins: string[]) {
  const peers = dshPeers(p)
  // dshmarket filters each field independently before applying engine priority.
  const visible = peers.filter(([, r]) => r.trim().length <= 256)
  const seed = visible.filter(([name]) => fallback.includes(name))
  assert.deepEqual(seed.map(([name]) => name).sort(), indexed ? [...fallback].sort() : [])
  const rejected = [
    "0.2.0-alpha.1", "0.2.1-rc.2.1", "0.2.1-rc.6", "0.2.2-alpha.4", "0.2.2-alpha.999",
    "0.2.2-beta.1", "0.2.2-preview.1", "0.2.2-alpha.2-ce7073d", "0.2.2-alpha.2-x",
    "0.2.2-rc.2.1", "0.2.2-rc.5-local", "0.2.2-rc.6", "0.2.2", "0.2.3-alpha.5",
    "0.2.3", "0.3.0-alpha.2", "0.3.0-beta.1", "0.3.0-rc.0", "0.3.0-rc.13", "0.3.0-rc.99",
    "0.3.0-zz.1", "0.3.1-alpha.0", "0.3.1-alpha.6", "0.3.1-beta.1", "0.3.1-rc.0", "0.3.1-rc.6",
    "0.3.1-rc.11", "0.3.2-alpha.1", "0.3.2-rc.1", "0.3.2", "0.4.0-alpha.0", "0.4.0-alpha.10",
    "0.4.0-alpha.1-local", "0.4.0-beta.1", "0.4.0-rc.0", "0.4.0-rc.9", "0.4.2", "0.5.0",
  ]
  const adjacent = pins.flatMap(v => [v + ".0", v + ".1", v + "-local", v + "-dirty"]).filter(v => valid(v))
  for (const v of new Set([...pins, ...rejected, ...adjacent])) {
    const expected = pins.includes(v)
    assert.equal(hostMatch(v, p.engines.dsh), expected, "engine " + v)
    assert.equal(satisfies(v, p.engines.dsh), expected, "npm engine " + v)
    for (const [name, range] of peers) {
      if (!short.includes(name)) assert.equal(hostMatch(v, range), expected, name + " " + v)
    }
    for (const inventory of indexed ? [peers, visible, seed] : [peers]) {
      assert.equal(inventory.every(([, range]) => hostMatch(v, range)), expected, "host/market " + v)
      assert.equal(inventory.every(([, range]) => satisfies(v, range)), expected, "npm " + v)
    }
  }
}

test("new engines, legacy peers and both market inventories admit only the selected pins", () => {
  checkDecisions(manifest, supportedVersions)
  for (const minor of [0, 1, 2, 3, 4, 5, 6, 7, 8, 99]) {
    for (const suffix of ["", "-alpha.1", "-rc.1", "-rc.5", "-rc.8"]) {
      const v = "0.1." + minor + suffix
      const expected = hostMatch(v, "^0.1.0-rc.5")
      assert.equal(hostMatch(v, manifest.engines.dsh), expected, v)
      for (const [name, range] of dshPeers(manifest)) assert.equal(hostMatch(v, range), expected, name + " " + v)
    }
  }
})

test("build metadata keeps its base pin while local prerelease suffixes stay distinct", () => {
  for (const pin of expectedReservations) {
    for (const match of [hostMatch, satisfies]) {
      assert.ok(match(pin + "+build.2", manifest.engines.dsh), pin)
      assert.ok(dshPeers(manifest).every(([, range]) => match(pin + "+build.2", range)), pin)
      assert.ok(!match(pin + "-local", manifest.engines.dsh), pin)
    }
  }
})

test("one incompatible RC can be removed without dropping later releases", () => {
  const pins = [...releasedPins, ...expectedReservations.filter(v => v !== "0.3.0-rc.6")]
  const updated = generateCompatibility(manifest, pins)
  assert.equal(hostMatch("0.3.0-rc.6", updated.engines.dsh), false)
  const seed = dshPeers(updated).filter(([name]) => fallback.includes(name))
  assert.equal(seed.every(([, r]) => hostMatch("0.3.0-rc.6", r)), false)
  assert.equal(seed.every(([, r]) => satisfies("0.3.0-rc.6", r)), false)
  checkDecisions(updated, pins)
})

test("generation is deterministic and admits a newly tested RC and stable release without losing prereleases", () => {
  assert.deepEqual(generateCompatibility(manifest, [...supportedVersions].reverse()), manifest)
  const trial = [...releasedPins, "0.3.0", "0.3.1-alpha.1", "0.3.1-rc.1", "0.3.1", "0.4.0-rc.1", "0.4.0"]
  const updated = generateCompatibility(manifest, trial)
  checkDecisions(updated, trial)
  assert.deepEqual(updated.dependencies, manifest.dependencies)
  assert.deepEqual(updated.devDependencies, manifest.devDependencies)
  assert.equal(updated.engines.node, manifest.engines.node)
})

test("stale, missing, malformed and oversized declarations fail before packing", () => {
  const changed = structuredClone(manifest)
  changed.engines.dsh = "*"
  assert.throws(() => checkCompatibility(changed), /Stale/)
  changed.engines.dsh = manifest.engines.dsh
  changed.peerDependencies[fallback[0]] = "*"
  assert.throws(() => checkCompatibility(changed), /Stale/)
  delete changed.peerDependencies[fallback[0]]
  assert.throws(() => checkCompatibility(changed), /Missing discovery peer/)
  assert.throws(() => generateCompatibility(manifest, [...historical, historical[0]]), /unique/)
  assert.throws(() => generateCompatibility(manifest, [...historical, "^0.3.0"]))
  const oversized = Array.from({ length: 24 }, (_, i) => "0.5.0-preview.with.a.long.identifier." + i)
  assert.throws(() => generateCompatibility(manifest, oversized, 'indexed'), /256/)
})

test("desktop evidence and forward reservations stay distinct", () => {
  assert.equal(hostStatus("0.4.0-alpha.1+windows"), "desktop")
  assert.equal(hostStatus("0.4.0-rc.2"), "desktop")
  assert.equal(hostStatus("0.4.1-alpha.1+windows"), "desktop")
  assert.equal(hostStatus("0.3.0-rc.5"), "desktop")
  assert.equal(hostStatus("0.4.0-alpha.2"), "reserved")
  assert.equal(hostStatus("0.4.0"), "reserved")
  assert.equal(hostStatus("0.5.0-alpha.1"), "outside")
  assert.equal(hostStatus("0.4"), "invalid")
  assert.deepEqual(manifest.dsh?.compatibility?.dshReleases, {
    "0.3.0-rc.5": "compatible", "0.4.0-alpha.1": "compatible", "0.4.0-rc.2": "compatible", "0.4.1-alpha.1": "compatible",
  })
  assert.throws(() => reservations([{ release: "0.4.0", alpah: 3 }]), /track/)
  assert.throws(() => reservations(tracks, ["0.4.0-alpha.1"]), /exclusion/)
  for (const name of ["agent", "agent-loop", "launch-environment"]) {
    assert.equal(manifest.devDependencies?.[prefix + name], "0.1.7-alpha.2")
    assert.equal(manifest.dependencies?.[prefix + name], undefined)
  }
})

test("any one reservation can be withdrawn while both adjacent pins and older hosts survive", () => {
  for (const v of expectedReservations) {
    const pins = [...knownVersions, ...reservations(tracks, [v])]
    assert.deepEqual(pins, supportedVersions.filter(p => p !== v))
    const next = generateCompatibility(manifest, pins)
    const seed = dshPeers(next).filter(([name]) => fallback.includes(name))
    for (const check of [hostMatch, satisfies]) {
      assert.equal(check(v, next.engines.dsh), false, v)
      assert.equal(seed.every(([,range]) => check(v,range)), false, v)
      const index = supportedVersions.indexOf(v)
      for (const neighbor of [supportedVersions[index - 1], supportedVersions[index + 1]]) {
        if (neighbor) assert.ok(seed.every(([,r]) => check(neighbor,r)), neighbor)
      }
    }
  }
})

test("compact discovery preserves exact boundaries when a new patch line adds prereleases", () => {
  // These are test inputs only. Exercise the real index even in full mode.
  const extra = ["0.4.2-alpha.1", "0.4.2-alpha.2", "0.4.2-alpha.3", "0.4.2-rc.1", "0.4.2-rc.2", "0.4.2-rc.3"]
  const trial = [...releasedPins, ...expectedReservations, ...extra]
  const gaps = ["0.2.1-0", "0.2.2-z", "0.2.3-0", "0.3.0-0", "0.3.1-z", "0.4.0-z", "0.4.1-0",
    "0.4.1-alpha.10", "0.4.1-beta.1", "0.4.1-rc.9", "0.4.1-z", "0.4.2", "0.5.0-alpha.1"]
  for (const removed of [undefined, "0.4.1-alpha.2", "0.4.0-rc.8", "0.3.1", "0.4.1"]) {
    const pins = trial.filter(v => v !== removed)
    const next = generateCompatibility(manifest, pins, discoveryMode)
    const ranges = fallback.map(name => next.peerDependencies[name])
    if (discoveryMode === 'indexed') assert.ok(ranges.every(r => r.length <= 256))
    for (const v of [...trial, ...gaps, ...trial.filter(v => v.includes('-')).map(v => v + '.0')]) {
      for (const match of [hostMatch, satisfies]) {
        assert.equal(match(v, next.engines.dsh), pins.includes(v), 'engine ' + v)
        assert.equal(ranges.every(r => match(v, r)), pins.includes(v), 'market ' + v)
      }
    }
  }
})

test("the host-only production path keeps exact decisions when discovery cannot represent a long history", () => {
  const future = Array.from({length: 300}, (_,i) => '0.5.0-alpha.' + (i+1))
  const many = [...supportedVersions, ...future]
  assert.throws(() => generateCompatibility(manifest, many, 'indexed'), /256/)
  const full = generateCompatibility(manifest, many, 'full')
  const peers = dshPeers(full)
  assert.ok(peers.every(([,r]) => r.length > 256))
  for (const v of ['0.3.0-rc.5', '0.4.0-alpha.1', future[0], future[299], '0.5.0-alpha.301', '0.5.0', '0.6.0-alpha.1']) {
    assert.equal(hostMatch(v, full.engines.dsh), many.includes(v), v)
    assert.equal(peers.every(([,r]) => satisfies(v, r)), many.includes(v), v)
  }
})

test("the reported local build is pinned exactly instead of widening the alpha range", () => {
  const { satisfies } = createRequire(import.meta.url)("semver") as {
    satisfies: (version: string, range: string, options?: { includePrerelease?: boolean }) => boolean
  }
  const dirty = "0.2.2-alpha.2-ce7073d-dirty"
  assert.equal(satisfies(dirty, "0.2.2-alpha.2", { includePrerelease: true }), false, "exact pin misses local builds")
  assert.equal(satisfies(dirty, "0.2.2-alpha.2-ce7073d-dirty", { includePrerelease: true }), true)
  assert.equal(satisfies("0.2.2-alpha.4", "0.2.2-alpha.2-ce7073d-dirty", { includePrerelease: true }), false)
  assert.equal(satisfies("0.2.2-rc.1", "0.2.2-rc.1", { includePrerelease: true }), true)
})

test("allows the Cordis and Schemastery versions used by supported desktop hosts", () => {
  const { satisfies } = createRequire(import.meta.url)("semver") as {
    satisfies: (version: string, range: string) => boolean
  }
  const range = manifest.peerDependencies["@deepseek-ai/cordis"]
  assert.equal(satisfies("4.1.0", range), true)
  assert.equal(satisfies("4.2.0-alpha.1", range), true)
  assert.equal(satisfies("4.2.0-alpha.2", range), true)
  assert.equal(satisfies("4.2.0-alpha.3", range), true)
  assert.equal(satisfies("4.2.0-alpha.4", range), true)
  assert.equal(satisfies("4.2.0-alpha.5", range), false)
  assert.equal(satisfies("4.2.2-alpha.3", range), true)
  assert.equal(satisfies("4.2.2-alpha.4", range), false)
  assert.equal(satisfies("4.2.0", range), true)

  const schemaRange = manifest.peerDependencies["@deepseek-ai/schemastery"]
  assert.equal(satisfies("3.18.4", schemaRange), true)
  assert.equal(satisfies("3.20.0-alpha.3", schemaRange), true)
  assert.equal(satisfies("3.20.0-alpha.4", schemaRange), true)
  assert.equal(satisfies("3.20.0-alpha.5", schemaRange), false)
  assert.equal(satisfies("3.20.2-alpha.3", schemaRange), true)
  assert.equal(satisfies("3.20.2-alpha.4", schemaRange), false)
  assert.equal(satisfies("3.20.0", schemaRange), true)
})

test("desktop utility prereleases pass the default npm check only within the reserved window", () => {
  for (const [name, version] of [["@deepseek-ai/cordis", "4.3.1"], ["@deepseek-ai/schemastery", "3.21.1"]]) {
    const range = manifest.peerDependencies[name]
    for (const [channel, count] of [["alpha", 9], ["rc", 8]] as const) {
      for (let i = 1; i <= count; i++) {
        const pin = version + "-" + channel + "." + i
        assert.equal(satisfies(pin, range), true, name + " must admit " + pin)
      }
    }
    for (const suffix of ["alpha.0", "alpha.10", "alpha.1-local", "rc.0", "rc.9", "beta.1"]) {
      assert.equal(satisfies(version + "-" + suffix, range), false, name + " must reject " + suffix)
    }
  }
  assert.ok(satisfies("19.3.1", manifest.peerDependencies.react))
  assert.ok(satisfies("18.2.0", manifest.peerDependencies.react))
})
