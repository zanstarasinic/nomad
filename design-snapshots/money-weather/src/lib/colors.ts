/** Chart colours, as CSS variables and as plain hex for renderers that cannot read CSS. */
export const C = {
  blue: '#0071E3', violet: '#5E5CE6', mint: '#34C759', amber: '#B25000', orange: '#FF9500',
  canvas: '#F5F5F7', surface: '#FFFFFF', elevated: '#F2F2F4', control: '#D2D2D7', ink: '#1D1D1F', soft: '#86868B',
} as const

let probe: CanvasRenderingContext2D | null = null

/**
 * Turn `var(--chart-blue)`, `--chart-blue` or any CSS colour (including `oklch(...)`) into a
 * `#rrggbb` / `rgba(...)` string a canvas or third-party chart can parse.
 */
export function resolveCssColor(cssVar: string): string {
  let value = cssVar.trim()
  const name = value.startsWith('var(') ? value.slice(4, -1).split(',')[0].trim() : value.startsWith('--') ? value : null
  if (name) value = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || C.soft
  if (/^#[0-9a-f]{3,8}$/i.test(value) || /^rgba?\(/i.test(value)) return value
  // The canvas normalises any colour the browser understands (oklch, hsl, named) to hex or rgba.
  probe ??= document.createElement('canvas').getContext('2d')
  if (!probe) return value
  probe.fillStyle = '#000000'
  probe.fillStyle = value
  return String(probe.fillStyle)
}
