import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { fichiersPartages } from '../src/partage.js'

const scope = 'https://exemple.test/coco/'
const boites = new Map()
const caches = {
  has: async (n) => boites.has(n),
  delete: async (n) => boites.delete(n),
  open: async (n) => {
    if (!boites.has(n)) boites.set(n, new Map())
    const b = boites.get(n)
    return { put: async (u, r) => void b.set(u, r), keys: async () => [...b.keys()].map((url) => ({ url })), match: async ({ url }) => b.get(url) }
  },
}
vi.stubGlobal('caches', caches)
let ecouteur
new Function('self', readFileSync(new URL('../public/partage.js', import.meta.url), 'utf8'))({
  registration: { scope }, addEventListener: (_, f) => (ecouteur = f),
})
const envoyer = (requete) => {
  let reponse
  ecouteur({ request: requete, respondWith: (r) => (reponse = r) })
  return reponse
}

it('rend à l’appli les fichiers partagés, une seule fois et dans l’ordre', async () => {
  const body = new FormData()
  body.append('tickets', new File(['a'], 'reçu n°1.pdf', { type: 'application/pdf' }))
  body.append('tickets', new File(['b'], 'b.jpg', { type: 'image/jpeg' }))
  const r = await envoyer(new Request(`${scope}partager`, { method: 'POST', body }))
  expect([r.status, r.headers.get('location')]).toEqual([303, `${scope}?partage`])
  const recus = await fichiersPartages()
  expect(recus.map((f) => [f.name, f.type])).toEqual([['reçu n°1.pdf', 'application/pdf'], ['b.jpg', 'image/jpeg']])
  expect(await recus[0].text()).toBe('a')
  expect(await fichiersPartages()).toEqual([])
})

it('laisse passer les autres requêtes', () => {
  expect(envoyer(new Request(scope))).toBeUndefined()
  expect(envoyer(new Request(`${scope}autre`, { method: 'POST' }))).toBeUndefined()
})
