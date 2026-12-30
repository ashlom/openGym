import { EXDB } from './exercises-data.js'
import { getLang, t } from './i18n.js'

export { EXDB }
const builtIn = new Map(EXDB.map(e => [e.id, e]))
export const EXIDX = Object.assign(Object.create(null), Object.fromEntries(builtIn))
export const BODYPARTS = [...new Set(EXDB.map(e => e.bp))].sort()

// Equipment options present in a given list of exercises, most common first (issue #6).
// Deriving them from the *already filtered* list keeps the chip row short and means
// every body-part × equipment combination on screen has results behind it.
export function equipmentOf(list) {
  const c = {}
  list.forEach(e => { if (e.eq) c[e.eq] = (c[e.eq] || 0) + 1 })
  return Object.keys(c).sort((a, b) => c[b] - c[a] || (a < b ? -1 : 1))
}

// Custom (user-created) exercises live in synced state S.customEx (issue #11) and are
// merged into the id index here so every EXIDX[id] lookup keeps working unchanged.
let customs = []
let overlay = new Map()
let catalog = EXDB
let variants = new Map()
export const videoVariants = id => variants.get(id) || []
export function registerCustom(list) {
  for (const { id } of customs) {
    const original = overlay.get(id) || builtIn.get(id)
    if (original) EXIDX[id] = original
    else delete EXIDX[id]
  }
  customs = list || []
  for (const e of customs) EXIDX[e.id] = e
}

// One entry per ID across the picker, plans and history. An overlay can add a
// demonstration to a built-in exercise without changing its logging semantics,
// instructions or original animation. Never put this catalog in synced state.
export function registerLibrary(data) {
  const next = new Map()
  const related = new Map()
  const extra = []
  if (data?.version === 1 && Array.isArray(data.exercises)) {
    for (const [order, entry] of data.exercises.entries()) {
      const { id, name, names, bp, eq, tg, sm, mode, keywords, video, poster } = entry
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !name || next.has(id)) continue
      const base = builtIn.get(id)
      if (!base && (!bp || !eq || !tg)) continue
      const original = base?.n || name
      const ex = {
        ...(base || { id, bp, eq, tg, sm: Array.isArray(sm) ? sm : [], st: [] }),
        get n() { return names?.[getLang()] || original },
        library: { label: data.label, order, name, names, original, keywords, video, poster,
          mode: !base && mode === 'time' ? 'time' : undefined }
      }
      next.set(id, ex)
      if (!base) extra.push(ex)
      // A demonstration with a different grip, stance or machine can be
      // previewed separately. It is never substituted for the original.
      if (video && Array.isArray(entry.relatedTo)) {
        for (const target of new Set(entry.relatedTo)) {
          if (!builtIn.has(target) || target === id) continue
          if (!related.has(target)) related.set(target, [])
          related.get(target).push(ex)
        }
      }
    }
  }
  for (const id of overlay.keys()) {
    if (builtIn.has(id)) EXIDX[id] = builtIn.get(id)
    else delete EXIDX[id]
  }
  overlay = next
  variants = related
  for (const [id, ex] of next) EXIDX[id] = ex
  for (const ex of customs) EXIDX[ex.id] = ex
  catalog = next.size ? [...EXDB.map(ex => next.get(ex.id) || ex), ...extra] : EXDB
}

export function allExercises(st) {
  const custom = st.customEx || []
  if (!custom.length) return [...catalog]
  const ids = new Set(custom.map(e => e.id))
  return [...custom, ...catalog.filter(e => !ids.has(e.id))]
}

export const exerciseMediaUrl = file => '/api/exercise-media?file=' + encodeURIComponent(file)

// Keep offline plans readable without saving the private catalog or media.
// Only non-built-in exercises that this profile actually uses need a fallback.
export function usedDefinitions(st) {
  const ids = new Set()
  for (const r of st.routines || []) for (const e of r.ex || []) ids.add(e.id)
  for (const w of st.workouts || []) for (const e of w.entries || []) ids.add(e.id)
  for (const e of st.active?.entries || []) ids.add(e.id)
  const exercises = []
  for (const id of ids) {
    const e = overlay.get(id)
    if (!e || builtIn.has(id)) continue
    const { name, names, mode } = e.library
    exercises.push({ id, name, names, mode, bp: e.bp, eq: e.eq, tg: e.tg, sm: e.sm })
  }
  return exercises
}

const normalize = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Same search in the library and when choosing an exercise mid-workout.
export function filterExercises(list, query, collection) {
  const terms = normalize(query).split(' ').filter(Boolean)
  const found = list.filter(e => {
    const lib = e.library
    if (collection && (!lib?.label || (collection === 'video' && !lib.video))) return false
    if (!terms.length) return true
    const fields = [e.id, e.n, e.bp, e.tg, e.eq, t(e.bp), t(e.tg), t(e.eq), e.desc,
      lib?.label, lib?.name, lib?.original, lib?.keywords, ...Object.values(lib?.names || {})]
    const text = normalize(fields.join(' '))
    return terms.every(term => text.includes(term))
  })
  if (collection) found.sort((a, b) => a.library.order - b.library.order)
  return found
}

// Media normally sits next to the app (img/ and gif/, mounted into the web container).
// A build can point them somewhere else — the demo build pulls them off a CDN instead of
// shipping ~140 MB of images into the deployment.
const IMG_BASE = import.meta.env.VITE_IMG_BASE || 'img/'
const GIF_BASE = import.meta.env.VITE_GIF_BASE || 'gif/'
export const imgSrc = ex => IMG_BASE + ex.img
export const gifSrc = ex => GIF_BASE + ex.gif

// Cardio exercises log time + speed instead of weight × reps.
export const isCardio = idOrEx => (typeof idOrEx === 'string' ? EXIDX[idOrEx] : idOrEx)?.bp === 'cardio'

// Exercises the dataset already knows carry no external load (issue #32) — a quarter of the
// catalogue. This seeds the `bw` flag on a fresh config so a push-up never asks for a weight
// nobody was going to enter. It is only the default: the flag lives on the config, so a dip
// done with a belt can turn it off and a custom exercise can turn it on.
export const isBodyweightEq = idOrEx =>
  (typeof idOrEx === 'string' ? EXIDX[idOrEx] : idOrEx)?.eq === 'body weight'

// An id that resolves to nothing — a plan file built against a different exercise dataset,
// a custom exercise deleted on another device before the sync arrived — still has to
// render. A placeholder keeps it visible (and removable) instead of taking the whole view
// down on the first `ex.n`.
export const exOr = id => EXIDX[id] ||
  { id, n: t('Unknown exercise'), bp: '', tg: '', eq: '', sm: [], st: [], missing: true }
