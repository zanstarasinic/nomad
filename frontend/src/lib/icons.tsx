import type { SVGProps } from 'react'
import * as Px from 'pixelarticons/react'

/** Pixel icons (pixelarticons, MIT) behind the names the app already uses. Drawn crisp at whole-pixel sizes. */
type P = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: number; strokeWidth?: number }
type C = (props: SVGProps<SVGSVGElement>) => JSX.Element
const icon = (Comp: C) => ({ size = 20, strokeWidth: _s, style, ...rest }: P) =>
  <Comp width={size} height={size} shapeRendering="crispEdges" aria-hidden="true" style={{ flexShrink: 0, ...style }} {...rest} />
const X = Px as unknown as Record<string, C>

export const Activity = icon(X.Chart), AlertTriangle = icon(X.WarningDiamond), ArrowDown = icon(X.ArrowDown), ArrowUp = icon(X.ArrowUp)
export const ArrowLeftRight = icon(X.ArrowsHorizontal), CalendarDays = icon(X.Calendar), Check = icon(X.Check)
export const ChevronLeft = icon(X.ChevronLeft), ChevronRight = icon(X.ChevronRight), ChevronsUpDown = icon(X.SortVertical)
export const CloudLightning = icon(X.Zap), CloudSun = icon(X.CloudSun), Sun = icon(X.Sun), EyeOff = icon(X.EyeOff)
export const LayoutGrid = icon(X.Layout), PanelLeft = icon(X.Menu), Plus = icon(X.Plus), RefreshCw = icon(X.Reload)
export const Repeat = icon(X.Repeat), Settings2 = icon(X.SettingsCog), SlidersHorizontal = icon(X.Sliders)
export const Trash2 = icon(X.Trash), Undo2 = icon(X.Undo), Upload = icon(X.Upload), Close = icon(X.Close)
export const TrendingUp = icon(X.TrendingUp), Link = icon(X.Link)
export const Coins = icon(X.Coins), Heart = icon(X.Heart), Trophy = icon(X.Trophy), Wallet = icon(X.Wallet)
export { Close as X }
