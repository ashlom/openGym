import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

export default function CollectionFilter({ all, value, onChange }) {
  const status = useStore(s => s.libraryStatus)
  const refresh = useStore(s => s.refreshLibrary)
  const entries = all.filter(e => e.library?.label)
  const videos = entries.filter(e => e.library.video).length
  if (status === 'error') return <button className="library-retry" onClick={refresh}>
    {t('Extra exercises unavailable. Retry')}
  </button>
  if (!entries.length) return null
  const tab = (key, label, count) => (
    <button type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
      {key === 'video' && <Icon name="play" />}{label}{count != null && <span>{count}</span>}
    </button>
  )
  return <div className="collection-filter" role="group" aria-label={t('Exercise collection')}>
    {tab('', t('All'))}
    {tab('collection', entries[0].library.label, entries.length)}
    {videos > 0 && tab('video', t('With video'), videos)}
  </div>
}
