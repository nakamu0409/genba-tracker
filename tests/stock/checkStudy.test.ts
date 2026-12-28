import { describe, expect, it } from 'vitest'
import { checkStudy, dayT } from '../../.claude/scripts/check-study.mjs'

const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)
const good = Array.from({ length: 300 }, (_, i) => ({ code: String(1000 + i % 150), date: day(i), price: 1000, v: 1 + (i % 5) - 2 }))
const level = (rows: any[], name: string) => checkStudy(rows).marks.find((m: any) => m.name === name)?.level

describe('検証の点検', () => {
  it('問題の無いデータは全部 OK', () => {
    expect(checkStudy(good).marks.filter((m: any) => m.level !== 'OK')).toEqual([])
  })
  it('安い1銘柄がたくさん混ざると ✕', () => {
    const rows = [...good, ...Array.from({ length: 60 }, (_, i) => ({ code: '9999', date: day(i), price: 8, v: -12.5 }))]
    expect(level(rows, '安すぎる株')).toBe('NG')
    expect(level(rows, '1銘柄にかたより')).toBe('NG')
  })
  it('期間で向きが変わると ✕、読めないと ✕', () => {
    expect(level(good.map((r, i) => ({ ...r, v: i < 100 ? -1 : 3 })), '3つの期間')).toBe('NG')
    expect(checkStudy([{ code: '1', date: day(0), v: NaN }]).n).toBe(0)
  })
  it('同じ日の回をまとめると t は小さくなる', () => {
    const rows = good.map((r, i) => ({ ...r, date: day(Math.floor(i / 30)), v: Math.floor(i / 30) % 2 ? 3 : -1 }))
    expect(dayT(rows)).toBeLessThan(dayT(rows.map((r, i) => ({ ...r, date: day(i) }))))
  })
})
