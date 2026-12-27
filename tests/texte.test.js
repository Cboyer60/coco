import { expect, it } from 'vitest'
import { controler } from '../src/controle.js'
import { lireTicket } from '../src/lecture/regles.js'
import { mettreEnLignes } from '../src/lecture/texte.js'

// [x, texte, fin de ligne] ; un caractère fait 5 points de large, les montants finissent à 165.
const items = (...lignes) => lignes.flatMap(([x, texte, montant]) => [
  { str: texte, transform: [1, 0, 0, 1, x, 0], width: texte.length * 5, hasEOL: !montant },
  ...(montant ? [{ str: montant, transform: [1, 0, 0, 1, 165 - montant.length * 5, 0], width: montant.length * 5, hasEOL: true }] : []),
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

it('laisse à l’OCR une page sans prix en texte', () => {
  expect(mettreEnLignes([])).toBe('')
  expect(mettreEnLignes(items([7, 'Page 1']))).toBe('')
})
