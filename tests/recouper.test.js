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

it('reprend la date, le magasin et les noms là où ils sont lus', () => {
  const lire = (date, nom, p) => ({ ...t(500, p, 300), date, enseigne: date && 'Leclerc', lignes: [{ texte: nom, quantite: 1, prix: p }, { texte: 'LAIT', quantite: 1, prix: 300 }] })
  const r = recouper([lire('', 'B6BE CHOC', 900), lire('2025-01-05', 'CARRE CHOC', 700), lire('2025-01-05', 'CARRE CHOC', 200)])
  expect([r.enseigne, r.date, r.lignes[0].texte, r.lignes[0].prix]).toEqual(['Leclerc', '2025-01-05', 'CARRE CHOC', 200])
})
it('choisit entre le prix unitaire et le montant de la ligne', () => {
  const x = { ...t(700, 50), nbArticles: 2, lignes: [{ texte: 'CHOC', quantite: 2, prix: 50, unitaire: 350 }] }
  expect(recouper([x]).lignes[0].prix).toBe(350)
})
