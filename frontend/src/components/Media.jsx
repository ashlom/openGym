import { useState } from 'react'
import { exerciseMediaUrl, imgSrc, gifSrc, videoVariants } from '../lib/exercises.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

// The list only loads posters. A video element is mounted on the exercise
// itself, so the browser can request individual byte ranges as needed.
export default function Media(props) {
  const { ex } = props
  if (!ex.gif && !ex.library?.video) return null
  const alternatives = ex.custom || ex.library?.video ? [] : videoVariants(ex.id)
  return <>
    <Player key={ex.id + (ex.library?.video || '')} {...props} />
    {alternatives.length > 0 && <button type="button" className="variant-link"
      onClick={() => useUI.getState().openSheet(close => <VariantPreview options={alternatives} close={close} />)}>
      <Icon name="play" />{t('Video variations')} ({alternatives.length})
    </button>}
  </>
}

function VariantPreview({ options, close }) {
  const [selected, select] = useState(0)
  const entry = options[selected]
  return <>
    <h3>{entry.n}</h3>
    <div className="library-credit">{entry.library.label} · {t('Preview only. Your exercise stays the same.')}</div>
    <Player key={entry.id} ex={entry} />
    {options.length > 1 && <div className="list">
      {options.map((ex, i) => <button type="button" className="item variant-option" key={ex.id}
        aria-pressed={i === selected} onClick={() => select(i)}>
        <Thumb ex={ex} /><span className="grow tt">{ex.n}</span>
        <Icon name={i === selected ? 'check' : 'play'} />
      </button>)}
    </div>}
    <button type="button" className="btn variant-close" onClick={close}>{t('Back to exercise')}</button>
  </>
}

function Player({ ex, id, compact, minimizable }) {
  const [playing, setPlaying] = useState(true)
  const [animation, setAnimation] = useState(false)
  const [failed, setFailed] = useState(false)
  const gifSize = useStore(s => s.S.gifSize)
  const update = useStore(s => s.update)
  const { video, poster } = ex.library || {}
  const showVideo = video && !animation && !failed
  const mini = minimizable && gifSize === 'mini'
  const toggleSize = e => { e.stopPropagation(); update(s => { s.gifSize = mini ? 'full' : 'mini' }) }
  const sizeButton = minimizable && (
    <button type="button" className="giftoggle" onClick={toggleSize}>
      <Icon name={mini ? 'expand' : 'minimize'} />{mini ? t('Expand') : t('Minimize')}
    </button>
  )
  return <>
    {video && (ex.gif || minimizable || failed) && <div className="media-actions">
      {failed ? <button type="button" onClick={() => { setFailed(false); setAnimation(false) }}>
        <Icon name="play" />{t('Retry video')}
      </button> : ex.gif && <>
        <button type="button" aria-pressed={!!showVideo} onClick={() => setAnimation(false)}>
          <Icon name="play" />{t('Video')}
        </button>
        <button type="button" aria-pressed={animation} onClick={() => setAnimation(true)}>{t('Animation')}</button>
      </>}
      {sizeButton}
    </div>}
    {showVideo ? (
      <div id={id} className={'exmedia video' + (compact ? ' compact' : '') + (mini ? ' mini' : '')}>
        <video aria-label={ex.n} controls playsInline muted loop autoPlay preload="metadata"
          poster={poster ? exerciseMediaUrl(poster) : undefined} src={exerciseMediaUrl(video)}
          onError={() => setFailed(true)} />
      </div>
    ) : ex.gif ? (
      <div className={'exmedia' + (compact ? ' compact' : '') + (mini ? ' mini' : '')} id={id} onClick={() => setPlaying(p => !p)}>
        <img decoding="async" src={playing ? gifSrc(ex) : imgSrc(ex)} alt={ex.n} />
        {!video && sizeButton}
        {!mini && <span className="gifhint">
          <Icon name={playing ? 'pause' : 'play'} />{playing ? t('tap to pause') : t('tap to play')}
        </span>}
      </div>
    ) : <div className="library-credit" role="status">{t('Video unavailable')}</div>}
  </>
}

export function Thumb({ ex }) {
  const [broken, setBroken] = useState('')
  const poster = ex.library?.poster
  if (poster && poster !== broken) return (
    <span className="thumb video-thumb">
      <img loading="lazy" decoding="async" src={exerciseMediaUrl(poster)} alt="" onError={() => setBroken(poster)} />
      {ex.library.video && <span aria-label={t('Video')} role="img"><Icon name="play" /></span>}
    </span>
  )
  if (!ex.img) return <div className="thumb thumb-x"><Icon name="dumbbell" /></div>
  return <img className="thumb" loading="lazy" decoding="async" src={imgSrc(ex)} alt="" />
}
