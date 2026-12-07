import type { SVGProps } from 'react'
import {
  ArrowDown as PxArrowDown, ArrowUp as PxArrowUp, ArrowsHorizontal as PxArrowsHorizontal, Calendar as PxCalendar, Chart as PxChart, Check as PxCheck, ChevronLeft as PxChevronLeft, ChevronRight as PxChevronRight, Close as PxClose, CloudSun as PxCloudSun, Coins as PxCoins, EyeOff as PxEyeOff, Heart as PxHeart, Layout as PxLayout, Link as PxLink, Menu as PxMenu, MoreHorizontal as PxMoreHorizontal, Plus as PxPlus, Reload as PxReload, Repeat as PxRepeat, SettingsCog as PxSettingsCog, Sliders as PxSliders, SortVertical as PxSortVertical, Sun as PxSun, Trash as PxTrash, TrendingUp as PxTrendingUp, Trophy as PxTrophy, Undo as PxUndo, Upload as PxUpload, Wallet as PxWallet, WarningDiamond as PxWarningDiamond, Zap as PxZap,
  Search as PxSearch, ShoppingBag as PxShoppingBag, Coffee as PxCoffee, Truck as PxTruck, Bus as PxBus, Shirt as PxShirt, Monitor as PxMonitor, Gift as PxGift, Music as PxMusic, Gamepad as PxGamepad, Banknote as PxBanknote, CreditCard as PxCreditCard, Users as PxUsers, Archive as PxArchive, Filter as PxFilter, Flag as PxFlag, Pencil as PxPencil, Crown as PxCrown, Star as PxStar, Clock as PxClock, Store as PxStore, Receipt as PxReceipt, Hourglass as PxHourglass, Calendar2 as PxCalendar2, Fire as PxFire, Download as PxDownload, Printer as PxPrinter,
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
export const Search = icon(PxSearch as unknown as C), ShoppingBag = icon(PxShoppingBag as unknown as C), Coffee = icon(PxCoffee as unknown as C), Truck = icon(PxTruck as unknown as C), Bus = icon(PxBus as unknown as C), Shirt = icon(PxShirt as unknown as C), Monitor = icon(PxMonitor as unknown as C), Gift = icon(PxGift as unknown as C), Music = icon(PxMusic as unknown as C), Gamepad = icon(PxGamepad as unknown as C), Banknote = icon(PxBanknote as unknown as C), CreditCard = icon(PxCreditCard as unknown as C), Users = icon(PxUsers as unknown as C), Archive = icon(PxArchive as unknown as C), Filter = icon(PxFilter as unknown as C)
export const Flag = icon(PxFlag as unknown as C), Pencil = icon(PxPencil as unknown as C)
export const Crown = icon(PxCrown as unknown as C), Star = icon(PxStar as unknown as C), Clock = icon(PxClock as unknown as C), Store = icon(PxStore as unknown as C), Receipt = icon(PxReceipt as unknown as C), Hourglass = icon(PxHourglass as unknown as C), Calendar2 = icon(PxCalendar2 as unknown as C), Fire = icon(PxFire as unknown as C)
export const Download = icon(PxDownload as unknown as C), Printer = icon(PxPrinter as unknown as C)
export { Close as X }
