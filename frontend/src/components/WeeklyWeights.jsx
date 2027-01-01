import { isoOf, fmtDate } from '../lib/format.js'
import { dateLocale, t } from '../lib/i18n.js'

export function weeklyWeights(entries, now = new Date()) {
  const day = new Date(now)
  day.setHours(12, 0, 0, 0)
  const today = isoOf(day)
  day.setDate(day.getDate() - (day.getDay() + 6) % 7)
  return [0, 1, 2].map(offset => {
    const start = isoOf(day)
    day.setDate(day.getDate() + 6)
    const end = offset ? isoOf(day) : today
    day.setDate(day.getDate() - 13)
    const rows = entries.filter(b => b.d >= start && b.d <= end && Number.isFinite(b.w))
    const count = rows.length
    const total = rows.reduce((sum, b) => sum + Math.round(b.w * 1000), 0)
    return { start, end, count, avg: count ? Math.round(total / (10 * count)) / 100 : null }
  })
}

export default function WeeklyWeights({ entries, unit }) {
  const format = new Intl.NumberFormat(dateLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return <section style={{ marginTop: 12, fontVariantNumeric: 'tabular-nums' }}>
    <strong>{t('Weekly average')}</strong>
    {weeklyWeights(entries).map(({ start, end, count, avg }, i) =>
      <div key={start} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 9 }}>
        <div className="small">
          {i === 0 ? t('This week') : fmtDate(start) + ' – ' + fmtDate(end)}
          <div className="muted">{t('Weigh-ins')} · {count}</div>
        </div>
        <strong>{avg == null ? '—' : format.format(avg) + ' ' + unit}</strong>
      </div>)}
  </section>
}
