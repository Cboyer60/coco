import { expect, it } from 'vitest'
import { controler } from '../src/controle.js'
import { lireTicket } from '../src/lecture/regles.js'
import { mettreEnLignes } from '../src/lecture/texte.js'

// [x, texte, fin de ligne] ; un caractère fait 5 points de large, les montants finissent à 165.
const items = (...lignes) => lignes.flatMap(([x, texte, montant], i) => [
  { str: texte, transform: [1, 0, 0, 1, x, -10 * i], width: texte.length * 5, hasEOL: !montant },
  ...(montant ? [{ str: montant, transform: [1, 0, 0, 1, 165 - montant.length * 5, -10 * i], width: montant.length * 5, hasEOL: true }] : []),
])

it('regroupe les noms coupés sur plusieurs lignes', () => {
  const texte = mettreEnLignes(items(
    [17, "E.Leclerc L'AUTRE TEST"], [16, 'Caisse Drive 100-1000 - 6'], [62, 'déc. 2025'], [54, '1 A00A 0AA00'],
    [7, 'SAUCE DE'], [7, 'TEST,300G'], [7, '3 x 0.60', '1.80'],
    [7, 'PATES'], [7, 'COURTES,500G'], [7, '', '1.20'],
    [7, 'JUS 1.25'], [7, '', '2.00'], // 1.25 est dans le nom, pas dans la colonne des montants
    [130, '--------'], [7, 'Total 5'], [7, 'articles', '5.00'], [7, 'CB Web Drive', '5.00'],
  ))
  const t = lireTicket([texte])
  expect(t).toMatchObject({ magasin: "Leclerc L'Autre Test Drive", date: '2025-12-06', caisse: '100-1000', total: 500, nbArticles: 5 })
  expect(t.lignes).toEqual([
    { texte: 'SAUCE DE TEST,300G', quantite: 3, prix: 60 },
    { texte: 'PATES COURTES,500G', quantite: 1, prix: 120 },
    { texte: 'JUS 1.25', quantite: 1, prix: 200 },
  ])
  expect(controler(t).ok).toBe(true)
})

it.each([['TTC TVA', ' 1'], ['TTC', '']])('lit la mise en page large, titre « %s », sans fins de ligne', (titre, tva) => {
  const lignes = [[60, 'CENTRE E.LECLERC'], [74, '95000 VILLE-TEST'], [36, 'Caisse 001-0001 5 janvier 2025 09:15'],
    [36, 'Ticket 05/01/25 0 00AA 00B00'], [159, titre], [36, '>> BOUCHERIE LS'], [36, `VIANDE COLIS *** 12.30${tva}`],
    [36, 'SAUCE 30G'], [68, `3 X 0.60€ 1.80${tva}`], [29, `* JUS 1.25L 1.47${tva}`], [120, '----------'],
    [36, 'Total 5 articles 15.57'], [36, "Bon d'achat 5.00"], [36, 'CB 10.57']]
  const mots = lignes.flatMap(([x, texte], i) => texte.split(/( )/).map((str, j) =>
    ({ str, transform: [1, 0, 0, 1, x + j * 20, 800 - 6 * i], width: str.length * 4, hasEOL: false })))
  const t = lireTicket([mettreEnLignes(mots)])
  expect(t).toMatchObject({ magasin: 'Leclerc Ville-Test', date: '2025-01-05', heure: '09:15', total: 1557, nbArticles: 5 })
  expect(t.lignes).toMatchObject([
    { texte: 'VIANDE COLIS ***', quantite: 1, prix: 1230 },
    { texte: 'SAUCE 30G', quantite: 3, prix: 60 },
    { texte: 'JUS 1.25L', quantite: 1, prix: 147 },
  ])
  expect(controler(t).ok).toBe(true)
})

it('laisse à l’OCR une page sans prix en texte', () => {
  expect(mettreEnLignes([])).toBe('')
  expect(mettreEnLignes(items([7, 'Page 1']))).toBe('')
})
