// Vrais tickets, gardés en local dans tests/prive (jamais publiés). Ignoré s'ils sont absents.
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { lireTicket } from '../src/lecture/regles.js'
import { controler } from '../src/controle.js'

const f = new URL('./prive/tickets.json', import.meta.url)
const cas = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []
it.skipIf(!cas.length)('lit les tickets réels', () => {
  const ecarts = []
  let valides = 0
  for (const { nom, pages, date, total, nbArticles, prix } of cas) {
    const t = lireTicket(pages)
    if (controler(t).ok) valides++
    if (t.date !== date || t.total !== total || t.nbArticles !== nbArticles) ecarts.push([nom, t.date, t.total, t.nbArticles])
    const lus = t.lignes.map((l) => [l.quantite, l.prix])
    lus.forEach((l, i) => JSON.stringify(l) !== JSON.stringify(prix[i]) && ecarts.push([nom, t.lignes[i].texte, l, prix[i]]))
    if (lus.length !== prix.length) ecarts.push([nom, 'lignes', lus.length, prix.length])
  }
  expect(valides).toBe(cas.length)
  expect(ecarts).toEqual([])
})
