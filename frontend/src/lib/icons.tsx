import type { SVGProps } from 'react'
import {
  ArrowDown as PxArrowDown, ArrowUp as PxArrowUp, ArrowsHorizontal as PxArrowsHorizontal, Calendar as PxCalendar, Chart as PxChart, Check as PxCheck, ChevronLeft as PxChevronLeft, ChevronRight as PxChevronRight, Close as PxClose, CloudSun as PxCloudSun, Coins as PxCoins, EyeOff as PxEyeOff, Heart as PxHeart, Layout as PxLayout, Link as PxLink, Menu as PxMenu, MoreHorizontal as PxMoreHorizontal, Plus as PxPlus, Reload as PxReload, Repeat as PxRepeat, SettingsCog as PxSettingsCog, Sliders as PxSliders, SortVertical as PxSortVertical, Sun as PxSun, Trash as PxTrash, TrendingUp as PxTrendingUp, Trophy as PxTrophy, Undo as PxUndo, Upload as PxUpload, Wallet as PxWallet, WarningDiamond as PxWarningDiamond, Zap as PxZap,
} from 'pixelarticons/react'

/** Pixel icons (pixelarticons, MIT) behind the names the app already uses. Drawn crisp at whole-pixel sizes. */
type P = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: number; strokeWidth?: number }
type C = (props: SVGProps<SVGSVGElement>) => JSX.Element
const icon = (Comp: C) => ({ size = 20, strokeWidth: _s, style, ...rest }: P) =>
  <Comp width={size} height={size} shapeRendering="crispEdges" aria-hidden="true" style={{ flexShrink: 0, ...style }} {...rest} />

export const Activity = icon(PxChart as unknown as C), AlertTriangle = icon(PxWarningDiamond as unknown as C), ArrowDown = icon(PxArrowDown as unknown as C), ArrowUp = icon(PxArrowUp as unknown as C)
export const ArrowLeftRight = icon(PxArrowsHorizontal as unknown as C), CalendarDays = icon(PxCalendar as unknown as C), Check = icon(PxCheck as unknown as C)
export const ChevronLeft = icon(PxChevronLeft as unknown as C), ChevronRight = icon(PxChevronRight as unknown as C), ChevronsUpDown = icon(PxSortVertical as unknown as C)
export const CloudLightning = icon(PxZap as unknown as C), CloudSun = icon(PxCloudSun as unknown as C), Sun = icon(PxSun as unknown as C), EyeOff = icon(PxEyeOff as unknown as C)
export const LayoutGrid = icon(PxLayout as unknown as C), PanelLeft = icon(PxMenu as unknown as C), Plus = icon(PxPlus as unknown as C), RefreshCw = icon(PxReload as unknown as C)
export const Repeat = icon(PxRepeat as unknown as C), Settings2 = icon(PxSettingsCog as unknown as C), SlidersHorizontal = icon(PxSliders as unknown as C)
export const Trash2 = icon(PxTrash as unknown as C), Undo2 = icon(PxUndo as unknown as C), Upload = icon(PxUpload as unknown as C), Close = icon(PxClose as unknown as C)
export const TrendingUp = icon(PxTrendingUp as unknown as C), Link = icon(PxLink as unknown as C)
export const Coins = icon(PxCoins as unknown as C), Heart = icon(PxHeart as unknown as C), Trophy = icon(PxTrophy as unknown as C), Wallet = icon(PxWallet as unknown as C)
export const More = icon(PxMoreHorizontal as unknown as C)
export { Close as X }
