import { describe, expect, it } from 'vitest'
// @ts-expect-error 型のない .mjs
import { kessanKind, mergeRows } from '../../kabu-lens/research/extend_events.mjs'

describe('開示の一覧を足す（extend_events）', () => {
  it('決算短信の題名から四半期を読む', () => {
    expect(kessanKind('2027年3月期 第１四半期決算短信〔日本基準〕(連結)')).toBe('1Q')
    expect(kessanKind('2027年3月期 第2四半期(中間期)決算短信〔IFRS〕(連結)')).toBe('2Q')
    expect(kessanKind('2027年6月期 中間期決算短信')).toBe('2Q')
    expect(kessanKind('2026年10月期 決算短信〔日本基準〕(連結)')).toBe('通期')
  })
  it('同じ行は2回入れず、新しい順に並べる', () => {
    const d: Record<string, any> = { 9999: [{ date: '2026-11-20', time: '15:30', title: 'A' }] }
    const rows = [{ date: '2026-12-01', time: '15:30', title: 'A' }, { date: '2026-12-02', time: '12:00', title: 'B' }, { date: '2026-11-20', time: '15:30', title: 'A' }]
    expect(mergeRows(d, '9999', rows)).toBe(2)
    expect(d['9999'].map((r: any) => r.date)).toEqual(['2026-12-02', '2026-12-01', '2026-11-20'])
    expect(mergeRows(d, '9999', rows)).toBe(0)
    expect(mergeRows(d, '8888', [rows[0]])).toBe(1)
  })
})
