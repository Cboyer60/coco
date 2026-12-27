import { expect, it } from 'vitest'
import { suggerer, trouverFiche } from '../src/suggestions.js'

const base = '111\tCarottes\tNotre Jardin\t265 g\n222\tEau minérale\tHépar\t1 l\n2223\tLait\t\t'
const produits = ['CAROTTES EF 1/2 NOTRE JARDIN', 'CAROTTES 3X130G PNE', 'LENTILLES 1/2 NOTRE JARDIN', 'HEPAR PET 6X1L', 'LARDONS VOLAIL.FUMES 2X75G', 'BEURRE DOUX 250G', 'BEURRE DOUX 500G'].map((nom) => ({ nom }))
const noms = (f) => suggerer({ nom: '', marque: '', quantite: '', ...f }, produits).map((p) => p.nom)

it('trouve la fiche par le code exact', () => {
  expect(trouverFiche(base, '111')).toEqual({ code: '111', nom: 'Carottes', marque: 'Notre Jardin', quantite: '265 g' })
  expect(trouverFiche(base, '222').marque).toBe('Hépar')
  expect(trouverFiche(base, '2223').nom).toBe('Lait')
  expect(trouverFiche(base, '22')).toBeNull()
})

it('propose les produits les plus proches', () => {
  expect(noms({ nom: 'Carottes', marque: 'Notre Jardin' })[0]).toBe('CAROTTES EF 1/2 NOTRE JARDIN')
  expect(noms({ nom: 'Eau minérale', marque: 'Hépar' })).toEqual(['HEPAR PET 6X1L'])
  expect(noms({ nom: 'Allumettes de volaille fumées' })).toEqual(['LARDONS VOLAIL.FUMES 2X75G']) // mot abrégé
  expect(noms({ nom: 'Beurre doux', quantite: '500 g' })[0]).toBe('BEURRE DOUX 500G') // départagé par la taille
})

it('ne propose rien au hasard', () => {
  expect(noms({ nom: 'Dentifrice menthe', marque: 'Signal' })).toEqual([])
})
