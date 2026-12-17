/** The red and green channels tilt the backdrop inward at opposite edges.
 * The map stays neutral under the text and stretches with the native window.
 * It contains no page pixels and needs no screen capture, WebGL or render loop. */
const map = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" preserveAspectRatio="none">'
  + '<linearGradient id="x"><stop stop-color="#f00"/><stop offset=".04" stop-color="#800000"/>'
  + '<stop offset=".96" stop-color="#800000"/><stop offset="1" stop-color="#000"/></linearGradient>'
  + '<linearGradient id="y" x2="0" y2="1"><stop stop-color="#0f0"/><stop offset=".055" stop-color="#008000"/>'
  + '<stop offset=".945" stop-color="#008000"/><stop offset="1" stop-color="#000"/></linearGradient>'
  + '<rect width="128" height="128" fill="url(#x)"/>'
  + '<rect width="128" height="128" fill="url(#y)" style="mix-blend-mode:screen"/></svg>',
)

/** Shared by the floating windows. Compact menus keep the cheaper CSS blur. */
export function GlassLens() {
  return <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
    <defs>
      <filter id="dsh-token-monitor-rim" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={map} preserveAspectRatio="none" result="edgeMap" />
        <feDisplacementMap in="SourceGraphic" in2="edgeMap" xChannelSelector="R" yChannelSelector="G" scale="32" />
      </filter>
    </defs>
  </svg>
}
