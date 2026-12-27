import { expect, it } from 'vitest'
import { recouper } from '../src/lecture/recouper.js'

const t = (total, ...prix) => ({
  magasin: 'A', date: '2025-01-05', total, nbArticles: prix.length,
  lignes: prix.map((p, i) => ({ texte: `L${i}`, quantite: 1, prix: p })),
})
const prix = (x) => x?.lignes.map((l) => l.prix)

it('prend le bon chiffre dans chaque lecture', () => {
  expect(prix(recouper([t(3000, 1286, 1000, 720), t(3000, 1280, 1006, 720)]))).toEqual([1280, 1000, 720])
})
it('ne choisit pas entre deux solutions', () => {
  expect(recouper([t(2006, 1006, 1006), t(2006, 1000, 1000)])).toBeNull()
})
it('ne devine rien si aucune combinaison ne tombe juste ou si le total manque', () => {
  expect(recouper([t(3000, 1286, 1000), t(3000, 1286, 1006)])).toBeNull()
  expect(recouper([t(null, 1280, 1000)])).toBeNull()
  expect(recouper([t(100, 100, 5), t(100, 100)])?.lignes).toHaveLength(1)
})
