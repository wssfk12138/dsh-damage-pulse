import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

interface Manifest {
  peerDependencies: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  dsh?: { client?: { inject?: string[] } }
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
    assert.ok(manifest.peerDependencies[name].length <= 256, "market discovery must read the host requirement")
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

test("dsh-tools is declared as a peer and pinned for development builds", () => {
  assert.equal(manifest.peerDependencies["@deepseek-ai/dsh-tools"], "^0.1.0-rc.5 || ^0.1.1-rc.2 || ^0.1.2-alpha.1 || ^0.1.3-alpha.1 || ^0.1.5-alpha.1 || ^0.1.6-alpha.1 || ^0.1.7-rc.2 || 0.2.0-rc.2 || 0.2.1-rc.1 || 0.2.1-rc.2 || 0.2.1-rc.3 || 0.2.1-rc.4 || 0.2.1-rc.5 || 0.2.2-alpha.2 || 0.2.2-alpha.2-ce7073d-dirty || 0.2.2-alpha.3 || 0.2.2-rc.1 || 0.2.2-rc.2 || 0.2.2-rc.3 || 0.2.2-rc.4 || 0.2.2-rc.5 || 0.2.3-alpha.1 || 0.2.3-alpha.2 || 0.2.3-alpha.3 || 0.2.3-alpha.4 || 0.3.0-alpha.1")
  assert.ok(manifest.devDependencies?.["@deepseek-ai/dsh-tools"], "dsh-tools devDependency must be pinned")
})

test("current peers preserve the established 0.2 releases", () => {
  for (const [name, range] of Object.entries(manifest.peerDependencies)) {
    if (!name.startsWith("@deepseek-ai/dsh-")) continue
    assert.ok(range.split(/\s*\|\|\s*/).includes("0.2.0-rc.2"), name)
    assert.ok(range.split(/\s*\|\|\s*/).includes("0.2.2-alpha.2"), name)
    assert.ok(range.split(/\s*\|\|\s*/).includes("0.2.2-alpha.2-ce7073d-dirty"), name)
    assert.ok(range.split(/\s*\|\|\s*/).includes("0.2.2-alpha.3"), name)
    assert.ok(!range.includes("^0.2"), name)
  }
})

test("recent host versions are pinned exactly", () => {
  const { satisfies } = createRequire(import.meta.url)("semver") as {
    satisfies: (version: string, range: string, options?: { includePrerelease?: boolean }) => boolean
  }
  const accepted = ["0.2.2-alpha.2", "0.2.2-alpha.2-ce7073d-dirty", "0.2.2-alpha.3", "0.2.2-rc.1", "0.2.2-rc.2", "0.2.2-rc.3", "0.2.2-rc.4", "0.2.2-rc.5", "0.2.3-alpha.1", "0.2.3-alpha.2", "0.2.3-alpha.3", "0.2.3-alpha.4", "0.3.0-alpha.1", "0.2.1-rc.1", "0.2.1-rc.2", "0.2.1-rc.3", "0.2.1-rc.4", "0.2.1-rc.5"]
  const rejected = ["0.2.2-alpha.4", "0.2.2-alpha.999", "0.2.2-beta.1", "0.2.2-preview.1", "0.2.2-alpha.2-ce7073d", "0.2.2-alpha.2-x", "0.2.2-rc.5-local", "0.2.2-rc.6", "0.2.2", "0.2.3-alpha.3-local", "0.2.3-alpha.4-local", "0.2.3-alpha.5", "0.2.3", "0.3.0", "0.3.0-alpha.1-local", "0.3.0-alpha.2", "0.3.0-beta.1", "0.2.0-alpha.1", "0.2.1-rc.6"]
  const discoveryPeers = ["@deepseek-ai/dsh-atomic-write", "@deepseek-ai/dsh-home-paths"]
  // Discovery ignores ranges over 256 characters. Each of the two short ranges
  // keeps exact pins where the other uses a closed interval, so both checks
  // together still reject intermediate RC builds from either series.
  for (const version of [...rejected, "0.2.1-rc.2.1", "0.2.2-rc.2.1"]) {
    assert.ok(discoveryPeers.some(name => !satisfies(version, manifest.peerDependencies[name], { includePrerelease: true })), version)
  }
  for (const [name, range] of Object.entries(manifest.peerDependencies)) {
    if (!name.startsWith("@deepseek-ai/dsh-")) continue
    for (const version of accepted) {
      assert.equal(satisfies(version, range, { includePrerelease: true }), true, `${name} must accept ${version}: ${range}`)
    }
    if (discoveryPeers.includes(name)) continue
    for (const version of [...rejected, "0.2.1-rc.2.1", "0.2.2-rc.2.1"]) {
      assert.equal(satisfies(version, range, { includePrerelease: true }), false, `${name} must not claim ${version}: ${range}`)
    }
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

test("allows the Cordis and Schemastery prereleases used by supported desktop hosts", () => {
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

  const schemaRange = manifest.peerDependencies["@deepseek-ai/schemastery"]
  assert.equal(satisfies("3.18.4", schemaRange), true)
  assert.equal(satisfies("3.20.0-alpha.3", schemaRange), true)
  assert.equal(satisfies("3.20.0-alpha.4", schemaRange), true)
  assert.equal(satisfies("3.20.0-alpha.5", schemaRange), false)
})
