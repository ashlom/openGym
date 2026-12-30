import { afterEach, describe, expect, it } from 'vitest'
import { EXDB, EXIDX, allExercises, filterExercises, registerCustom, registerLibrary, usedDefinitions, videoVariants } from './exercises.js'
import { defaultConfig, modeOf } from './history.js'
import { setLang } from './i18n.js'
import { movementOf } from './swaps.js'

const existing = EXDB.find(e => e.n === 'barbell bench press')
const items = [
  { id: 'extra-hold', name: 'Static hold', names: { es: 'Posición estática' }, bp: 'waist', tg: 'abs', eq: 'body weight', mode: 'time' },
  { id: existing.id, name: 'Flat press', names: { es: 'Press de banca' }, keywords: 'pecho', video: 'sample.mp4', poster: 'sample.jpg' },
  { id: 'extra-cardio', name: 'Endurance test', bp: 'cardio', tg: 'cardiovascular system', eq: 'body weight' }
]
const data = { version: 1, label: 'Examples', exercises: items }

afterEach(async () => {
  registerCustom([])
  registerLibrary(null)
  await setLang('en')
})

describe('installation exercise collection', () => {
  it('merges by id without touching the built-in data, old configs or custom exercises', () => {
    const mine = [{ id: 'own', n: 'My exercise', custom: true }]
    const previous = defaultConfig(existing.id)
    registerCustom(mine)
    registerLibrary(data)
    registerLibrary(data)
    const list = allExercises({ customEx: mine })
    expect(list).toHaveLength(EXDB.length + 3)
    expect(new Set(list.map(e => e.id)).size).toBe(list.length)
    expect(list[0]).toBe(mine[0])
    expect(EXIDX[existing.id].gif).toBe(existing.gif)
    expect(EXIDX[existing.id].library.video).toBe('sample.mp4')
    expect(existing.library).toBeUndefined()
    expect(defaultConfig(existing.id)).toEqual(previous)
    registerLibrary(null)
    expect(EXIDX[existing.id]).toBe(existing)
    expect(EXIDX['extra-hold']).toBeUndefined()
    expect(EXIDX.own).toBe(mine[0])
  })

  it('keeps the catalog order, supports bilingual accent-free search and limits results to actual videos', async () => {
    registerLibrary(data)
    const list = allExercises({})
    await setLang('es')
    expect(filterExercises(list, '', 'collection').map(e => e.id)).toEqual(items.map(e => e.id))
    expect(filterExercises(list, '', 'video').map(e => e.id)).toEqual([existing.id])
    expect(filterExercises(list, 'posicion estatica', 'collection')[0].id).toBe('extra-hold')
    expect(filterExercises(list, 'pecho banca', '')[0].id).toBe(existing.id)
    expect(filterExercises(list, 'flat press', 'collection')[0].id).toBe(existing.id)
    expect(filterExercises(list, 'barbell bench press', 'collection')[0].id).toBe(existing.id)
    expect(EXIDX[existing.id].n).toBe('Press de banca')
    expect(movementOf(EXIDX[existing.id])).toEqual(movementOf(existing))
    await setLang('en')
    expect(EXIDX[existing.id].n).toBe(existing.n)
  })

  it('offers related video previews without replacing the saved exercise or its animation', () => {
    const original = EXDB.find(e => e.id !== existing.id && e.gif)
    registerLibrary({ ...data, exercises: [{ ...items[1], relatedTo: [original.id, original.id] }] })
    expect(videoVariants(original.id).map(e => e.id)).toEqual([existing.id])
    expect(EXIDX[original.id]).toBe(original)
    expect(EXIDX[original.id].library).toBeUndefined()
    expect(filterExercises(allExercises({}), '', 'video')).toHaveLength(1)
    registerLibrary(null)
    expect(videoVariants(original.id)).toEqual([])
  })

  it('uses appropriate initial logging modes but respects a mode selected later', () => {
    registerLibrary(data)
    expect(defaultConfig('extra-hold')).toMatchObject({ mode: 'time', bodyweight: true })
    expect(defaultConfig('extra-hold', 'reps').mode).toBe('reps')
    expect(modeOf({ id: 'extra-cardio' })).toBe('cardio')
    expect(defaultConfig('extra-cardio')).toMatchObject({ min: 20 })
  })

  it('restores underlying definitions after a custom id collision', () => {
    const mine = [{ id: 'extra-hold', n: 'Local', custom: true }]
    registerCustom(mine)
    registerLibrary(data)
    expect(EXIDX['extra-hold']).toBe(mine[0])
    expect(allExercises({ customEx: mine }).filter(e => e.id === 'extra-hold')).toEqual(mine)
    registerCustom([])
    expect(EXIDX['extra-hold'].n).toBe('Static hold')
  })

  it('only preserves the needed offline definitions with no media or catalog data', () => {
    registerLibrary({ ...data, exercises: [...items, { ...items[0], id: 'used', video: 'sample.mp4', poster: 'sample.jpg' }] })
    const exercises = usedDefinitions({
      routines: [{ ex: [{ id: existing.id }, { id: 'used' }] }],
      active: { entries: [{ id: 'used' }] }, workouts: [{ entries: [{ id: 'extra-cardio' }] }]
    })
    expect(exercises.map(e => e.id)).toEqual(['used', 'extra-cardio'])
    expect(JSON.stringify(exercises)).not.toMatch(/sample|Examples|keywords/)
    registerLibrary({ version: 1, exercises })
    expect(EXIDX.used.n).toBe('Static hold')
    expect(modeOf({ id: 'extra-cardio' })).toBe('cardio')
    expect(filterExercises(allExercises({}), '', 'collection')).toEqual([])
  })
})
