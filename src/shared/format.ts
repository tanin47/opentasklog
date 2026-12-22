import type { NotificationPermission } from './types'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 })

export function formatMoney(micros: number): string {
  return money.format(micros / 1e6)
}

export function lineAmountMicros(quantity: number, unitPriceMicros: number): number {
  const cents = (quantity * unitPriceMicros) / 10000
  return Math.sign(cents) * Math.round(Math.abs(cents)) * 10000
}

export function formatQuantity(quantity: number): string {
  return String(Math.round(quantity * 1e6) / 1e6)
}

export function formatCalendarDate(value: string): string {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

export function badgesAllowed(permission: NotificationPermission): boolean {
  return permission.badge === 'enabled' && (permission.authorization === 'authorized' || permission.authorization === 'provisional')
}

const monthDay = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const full = (d: Date) => `${monthDay(d)}, ${d.getFullYear()}`

export function formatDateSpan(start: number, end: number): string {
  const a = new Date(start)
  const b = new Date(end)
  if (a.getFullYear() !== b.getFullYear()) return `${full(a)} – ${full(b)}`
  if (a.getMonth() !== b.getMonth()) return `${monthDay(a)} – ${monthDay(b)}, ${b.getFullYear()}`
  if (a.getDate() !== b.getDate()) return `${monthDay(a)} – ${b.getDate()}, ${b.getFullYear()}`
  return full(a)
}
