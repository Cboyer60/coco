import { expect, it } from 'vitest'
import { compterMots, reparer } from '../src/mots.js'

const fois = (n, nom) => Array(n).fill(nom)
const dico = compterMots([...fois(300, 'Salade'), ...fois(900, 'Orange'), ...fois(5, 'Range'), ...fois(200, 'Raisin blanc'), ...fois(50, 'Oignon'), ...fois(40, 'Volaille'), ...fois(40, 'Chocolat')], ['SALADE TURLUTE'], ['Soignon'])

it.each([
  ['3ALADE 7URLUTE', 'SALADE TURLUTE'], // le second mot vient des produits déjà achetés
  ['ALADE', 'SALADE'],
  ['RANGE FILET 2 KG.', 'ORANGE FILET 2 KG.'],
  ['2A[5IN 3LAHC', 'RAISIN BLANC'],
])('répare %s', (lu, juste) => expect(reparer([lu], dico)).toBe(juste))

it.each(['SOIGNON 200G', 'VOLAI', 'CHOC485', 'ORANGE', 'DORUK', '2ET 0 004', "D'AVOINE"])('laisse %s', (lu) => expect(reparer([lu], dico)).toBe(null))

it('part de la lecture la moins abîmée', () => expect(reparer(['XZTRQ BLANC', '2AISIN BLANC'], dico)).toBe('RAISIN BLANC'))

it('ne préfère pas une lecture presque vide', () => expect(reparer(['RAISIN BLANC XZTR', 'ORANGE __'], dico)).toBe(null))
