import { expect, test } from 'vitest'
import { weeklyWeights } from './WeeklyWeights.jsx'

test('Monday weeks across New Year, excluding future entries', () => {
  const entries = ['12-28','12-29','12-31','01-01','01-02','12-27'].map((date,i) => ({
    d: (date.startsWith('01') ? '2027-' : '2026-') + date, w: [73.2,73.8,73.8,73.5,90,74][i]
  }))
  expect(weeklyWeights(entries, new Date(2027,0,1)).map(x => [x.start,x.count,x.avg])).toEqual([
    ['2026-12-28',4,73.58], ['2026-12-21',1,74], ['2026-12-14',0,null]
  ])
})
