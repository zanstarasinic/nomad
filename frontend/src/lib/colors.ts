/** Chart colours, as CSS variables and as plain hex for renderers that cannot read CSS. */
export const C = {
  blue: '#2CE8F5', violet: '#8B5CF6', mint: '#3DFF7A', amber: '#FFD23F', orange: '#FF8A1F',
  canvas: '#F5F5F7', surface: '#FFFFFF', elevated: '#221E5C', control: '#4B45A8', ink: '#F4F1E8', soft: '#A6A2D4',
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
