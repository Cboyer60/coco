import { expect, it } from 'vitest'
import { parRayon, rayonDe } from '../src/rayons.js'

it('prend le rayon choisi, puis celui du ticket, puis le devine', () => {
  expect(rayonDe('PAIN DE MIE', 'EPICERIE SUCREE', 'Boulangerie')).toEqual({ rayon: 'Boulangerie', devine: false })
  expect(rayonDe('PAIN DE MIE', 'EPICERIE SUCREE')).toEqual({ rayon: 'Épicerie sucrée', devine: false })
  expect(rayonDe('PAIN DE MIE', '', 'inconnu')).toEqual({ rayon: 'Boulangerie', devine: true })
  expect(rayonDe('XYZ 12')).toEqual({ rayon: 'À classer', devine: true })
})

it.each([
  ['SCE POULET CURRY', 'Épicerie salée'],
  ['VIANDE HACHEE SURG. 400G', 'Surgelés'],
  ['BOULETTES DE BOEUF 30X30G', 'Surgelés'],
  ['PAP TOIL.HUMIDE 38P', 'Hygiène et beauté'],
  ['VINAIGRETTE', 'Épicerie salée'],
  ['PATE A TARTINER', 'Épicerie sucrée'],
  ['PATE BRISEE FRAICHE T.BLC', 'Crèmerie et frais'],
  ['PATE BRISEE PUR BEURRE', 'Crèmerie et frais'],
  ['CRÈME DOUCHE', 'Hygiène et beauté'],
])('devine le rayon de %s', (nom, rayon) => expect(rayonDe(nom).rayon).toBe(rayon))

it('groupe dans l’ordre des rayons, sans rayon vide', () => {
  const p = (rayon) => ({ rayon })
  expect(parRayon([p('Boissons'), p('Surgelés'), p('Boissons')]).map(([r, l]) => [r, l.length])).toEqual([['Surgelés', 1], ['Boissons', 2]])
})

it.each(['Œufs', 'Pâtes'])('connaît le rayon de %s', (nom) => expect(rayonDe(nom).rayon).not.toBe('À classer'))
