import { expect, it } from 'vitest'
import { fichesProches, indexer, nomLisible, suggerer, trouverFiche } from '../src/suggestions.js'

const base = '111\tCarottes\tNotre Jardin\t265 g\tA\t24\t0.3\t\t3.4\t3.2\t2.6\t0.5\t0.55\n222\tEau minérale\tHépar\t1 l\n2223\tLait\t\t'
const produits = ['CAROTTES EF 1/2 NOTRE JARDIN', 'CAROTTES 3X130G PNE', 'LENTILLES 1/2 NOTRE JARDIN', 'HEPAR PET 6X1L', 'LARDONS VOLAIL.FUMES 2X75G', 'BEURRE DOUX 250G', 'BEURRE DOUX 500G', 'EAU SOURCE CRISTALINE 6X1L5', 'EAU MINER NATUR GAZ,DIE,1.25L'].map((nom) => ({ nom }))
const noms = (f) => suggerer({ nom: '', marque: '', quantite: '', ...f }, produits).map((p) => p.nom)

it('trouve la fiche par le code exact', () => {
  expect(trouverFiche(base, '111')).toEqual({ code: '111', nom: 'Carottes', marque: 'Notre Jardin', quantite: '265 g', nutriscore: 'A', valeurs: ['24', '0.3', '', '3.4', '3.2', '2.6', '0.5', '0.55'] })
  expect(trouverFiche(base, '222').marque).toBe('Hépar')
  expect(trouverFiche(base, '2223').nom).toBe('Lait')
  expect(trouverFiche(base, '22')).toBeNull()
})

it('propose les produits les plus proches', () => {
  expect(noms({ nom: 'Carottes', marque: 'Notre Jardin' })[0]).toBe('CAROTTES EF 1/2 NOTRE JARDIN')
  expect(noms({ nom: 'Eau minérale', marque: 'Hépar' })[0]).toBe('HEPAR PET 6X1L')
  expect(noms({ nom: 'Cristaline', marque: 'Cristaline', quantite: '1500 ml' })).toEqual(['EAU SOURCE CRISTALINE 6X1L5']) // fiche plus courte que le ticket
  expect(noms({ nom: 'Allumettes de volaille fumées' })).toEqual(['LARDONS VOLAIL.FUMES 2X75G']) // mot abrégé
  expect(noms({ nom: 'Beurre doux', quantite: '500 g' })[0]).toBe('BEURRE DOUX 500G') // départagé par la taille
})

it('ne propose rien au hasard', () => {
  expect(noms({ nom: 'Dentifrice menthe', marque: 'Signal' })).toEqual([])
})

it('compose un nom lisible, sans répéter la marque ni la taille', () => {
  expect(nomLisible({ nom: 'Carottes', marque: 'Marque Repère, Notre Jardin', quantite: '265 g (400 g' })).toBe('Carottes Notre Jardin 265 g')
  expect(nomLisible({ nom: 'Nutella 630 g', marque: 'Nutella, Ferrero', quantite: '630 g' })).toBe('Nutella 630 g')
  expect(nomLisible({ nom: 'Lait', marque: '', quantite: '' })).toBe('Lait')
})

const index = indexer([
  ['1', 'Mozzarella râpée', 'Carrefour', '150 g', 'D'],
  ['2', 'Mozzarella râpée', 'Marque Repère, Les Croisés', '150g', 'D'],
  ['3', 'Mozzarella râpée', 'Marque Repère, Les Croisés', '1 kg', 'D'],
  ['4', 'Mozzarella râpée', 'Marque Repère, Les Croisés', '150g', 'D'], // même produit, autre code
  ['5', 'Mozzarella boule', 'Galbani', '125 g', ''], // sans Nutri-Score
  ['6', 'Emmental râpé', 'Président', '150 g', 'C'],
  ...Array.from({ length: 50 }, (_, i) => [`9${i}`, `Produit${'abcdefghij'[i % 10]} divers`, '', '', 'A']),
].map((l) => l.join('\t')).join('\n'))
const codes = (nom, magasin, ticket) => fichesProches(index, { nom, ticket, achats: [{ magasin }] }).map((f) => f.code)

it('cherche les fiches par le nom, sans les marques des autres enseignes', () => {
  expect(codes('Mozzarella râpée 150 g', 'Leclerc Persan')).toEqual(['2', '3'])
  expect(codes('Mozzarella râpée 150 g', 'Carrefour Market')).toEqual(['1'])
  expect(codes('Mozzarella râpée 150 g', 'Leclerc Persan', 'MOZZA.RAP.LC 22%MG')[0]).toBe('2') // les abréviations du ticket ne gênent pas
  expect(codes('Doudoune femme', 'Leclerc Persan')).toEqual([])
})
