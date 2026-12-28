import { expect, it, vi } from 'vitest'
import { enteteSur, lireEntetes, plusProbable, recouper } from '../src/lecture/recouper.js'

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

it('ne valide pas un total mal lu retrouvé par hasard', () => {
  // Payé 8,00 en réalité ; « Total » lu 7,40 et l'article lu 3,40 au lieu de 4,00 : 3,40 + 4,00 tombe juste, à tort.
  const x = { ...t(740, 340, 400), paye: 800 }
  const y = { ...t(740, 360, 400), paye: 800 }
  expect(recouper([x, y])).toBeNull()
  expect(recouper([x, y, { ...t(800, 340, 400), paye: 800 }])).toBeNull()
})
it('à défaut, garde les valeurs les plus lues et signale les autres', () => {
  const r = plusProbable([t(900, 300, 500), t(900, 380, 500), t(900, 380, 500)])
  expect(r.lignes.map((l) => [l.prix, !!l.doute])).toEqual([[380, true], [500, false]])
  expect(plusProbable([t(null)]).lignes).toEqual([])
})

it("ne choisit pas entre deux dates à égalité, et préfère un magasin avec sa ville", () => {
  const lire = (date, magasin) => ({ ...t(300, 300), date, enseigne: 'Auchan', magasin })
  const lectures = [lire('2025-01-08', 'Auchan'), lire('2025-01-05', 'Auchan')]
  expect(recouper(lectures)).toBeNull()
  expect(enteteSur(plusProbable(lectures))).toBe(false)
  vi.setSystemTime(new Date('2025-01-10'))
  const r = recouper([...lectures, lire('2025-01-05', 'Auchan Ville')])
  expect([r.date, r.magasin, enteteSur(r)]).toEqual(['2025-01-05', 'Auchan Ville', true])
  vi.useRealTimers()
})
it('préfère le prix moins lu quand lui seul retrouve le total', () => {
  expect(prix(recouper([t(700, 340, 400), t(700, 340, 400), t(700, 300, 400)]))).toEqual([300, 400])
})
it("à défaut, préfère la lecture qui a le nombre d'articles annoncé", () => {
  const court = { ...t(900, 500), nbArticles: 2 }
  expect(plusProbable([court, court, t(900, 380, 500)]).lignes).toHaveLength(2)
})

it('garde le poids et le prix au kilo de la lecture où ils sont justes', () => {
  const lire = (kilo, autre) => ({ ...t(300, 100, autre), lignes: [{ texte: 'NAVET', quantite: 1, prix: 100, poids: 500, kilo }, { texte: 'PAIN', quantite: 1, prix: autre }] })
  expect(recouper([lire(290, 200), lire(200, 260)]).lignes[0]).toMatchObject({ poids: 500, kilo: 200 })
})

it("n'accepte pas une date lue une seule fois, et prend la ville d'une autre lecture", () => {
  const lire = (date, enseigne, ville) => ({ enseigne, magasin: enseigne, ville, date, heure: '', caisse: '' })
  const lues = [lire('2026-01-03', 'Marché Frais'), lire('', ''), lire('2026-01-02', '', 'Ville')]
  expect(lireEntetes(lues)).toMatchObject({ magasin: 'Marché Frais Ville', date: '' })
  expect(lireEntetes([...lues, lire('2026-01-02', '')]).date).toBe('2026-01-02')
})

it("prend l'année la plus récente quand les lectures se contredisent, et demande de vérifier", () => {
  const lire = (date) => ({ enseigne: 'A', magasin: 'A Ville', date, heure: '', caisse: '' })
  expect(lireEntetes(['2025-01-02', '2025-01-02', '2026-01-02'].map(lire))).toMatchObject({ date: '2026-01-02', dateDoute: true })
  expect(lireEntetes(['2025-01-02', '2025-01-02'].map(lire))).toMatchObject({ date: '2025-01-02', dateDoute: true })
  const hier = new Date(Date.now() - 864e5).toISOString().slice(0, 10)
  expect(lireEntetes([hier, hier].map(lire))).toMatchObject({ date: hier, dateDoute: false })
})
it('ne mélange pas une lecture où une remise est sautée', () => {
  const bonne = t(900, 500, -100, 300, 200)
  const decalee = t(900, 500, 300, 200, -100) // autant de lignes, pas aux mêmes places
  expect(prix(plusProbable([bonne, bonne, decalee]))).toEqual([500, -100, 300, 200])
  expect(plusProbable([bonne, bonne, decalee]).lignes.some((l) => l.doute)).toBe(false)
})
