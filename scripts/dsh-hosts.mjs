// One maintenance input. Promotion changes the status, never the window.
export const legacy = [
  '^0.1.0-rc.5', '^0.1.1-rc.2', '^0.1.2-alpha.1', '^0.1.3-alpha.1',
  '^0.1.5-alpha.1', '^0.1.6-alpha.1', '^0.1.7-rc.2',
]

export const historical = [
  '0.2.0-rc.2',
  '0.2.1-rc.1', '0.2.1-rc.2', '0.2.1-rc.3', '0.2.1-rc.4', '0.2.1-rc.5',
  '0.2.2-alpha.2', '0.2.2-alpha.2-ce7073d-dirty', '0.2.2-alpha.3',
  '0.2.2-rc.1', '0.2.2-rc.2', '0.2.2-rc.3', '0.2.2-rc.4', '0.2.2-rc.5',
  '0.2.3-alpha.1', '0.2.3-alpha.2', '0.2.3-alpha.3', '0.2.3-alpha.4',
  '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4',
]

// The Windows desktop matrix covers these builds. Keep the evidence on the release.
export const desktopBaselines = ['0.3.0-rc.5', '0.4.0-alpha.1']

// Each number is an inclusive maximum. Omitted channels stay closed.
// Use exclusions for a broken build without changing the next pin.
export const tracks = [
  { release: '0.3.0', rc: 12, stable: true },
  { release: '0.3.1', alpha: 5, rc: 5, stable: true },
  { release: '0.4.0', alpha: 9, rc: 8, stable: true },
  { release: '0.4.1', stable: true },
]
export const exclusions = []

// When the optional market index cannot fit, a reviewed switch to 'full'
// keeps every install decision exact. Older markets then show 'unknown'.
export const discoveryMode = 'indexed'

export const hostUtilities = {
  '@deepseek-ai/cordis': '^4.0.1 || 4.2.0-alpha.1 || 4.2.0-alpha.2 || 4.2.0-alpha.3 || 4.2.0-alpha.4 || 4.2.2-alpha.3',
  '@deepseek-ai/schemastery': '^3.18.1 || 3.20.0-alpha.3 || 3.20.0-alpha.4 || 3.20.2-alpha.3',
}
