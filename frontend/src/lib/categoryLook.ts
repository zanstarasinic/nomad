import type { Tx } from './api'
import { Archive, ArrowLeftRight, Banknote, Bus, Coffee, Coins, CreditCard, Gamepad, Gift, Monitor, Music, Repeat, Shirt, ShoppingBag, Trophy, Truck, Users, CloudLightning as Zap } from './icons'

type Look = { icon: typeof Archive; color: string }
const soft = '#A6A2D4'
/** One pixel icon and one arcade colour per category, for the tiles in phone lists. */
const LOOK: Record<string, Look> = {
  'Trgovina / Vsakdan': { icon: ShoppingBag, color: '#3DFF7A' }, 'Hrana zunaj': { icon: Coffee, color: '#FF8A1F' },
  Dostava: { icon: Truck, color: '#FF8A1F' }, 'Šport / Dodatki': { icon: Zap, color: '#2CE8F5' }, 'Najem športa': { icon: Trophy, color: '#2CE8F5' },
  Prevoz: { icon: Bus, color: '#FFD23F' }, Naročnine: { icon: Repeat, color: '#B98CFF' }, Oblačila: { icon: Shirt, color: '#FF3DA8' },
  Elektronika: { icon: Monitor, color: '#2CE8F5' }, 'Osebni nakupi / Oprema': { icon: Gift, color: '#B98CFF' },
  'Druženje / Zabava': { icon: Music, color: '#FF3DA8' }, Stave: { icon: Gamepad, color: '#FF3DA8' }, Gotovina: { icon: Banknote, color: '#FFD23F' },
  'Bančni stroški': { icon: CreditCard, color: '#B98CFF' }, 'P2P / Flik': { icon: Users, color: '#2CE8F5' }, Prihodki: { icon: Coins, color: '#3DFF7A' },
}
export const lookOf = (category: string): Look => LOOK[category] ?? { icon: Archive, color: soft }
export const txLook = (t: Tx): Look => t.is_internal_transfer ? { icon: ArrowLeftRight, color: soft } : lookOf(t.category)
