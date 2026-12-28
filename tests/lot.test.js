import { expect, it } from 'vitest'
import { lotDe } from '../src/controle.js'

it.each([['EAU PET (6X75CL)', 6], ['SODA, ,4X1.5L', 4], ['EAU 6X1L5', 6], ['EAU 6X1LT', 6], ['OEUFS X12', 12], ['PH BLANC X 12 - 3,PLIS', 12], ['CREPES,NAT.X12,315G', 12], ['Eau 6 x 1,5 l', 6],
  ['LAIT 1L', 1], ['COLA 1,5L', 1], ['MOUCHOIRS X110', 1], ['CHAMP. 1ER CHOIX 1/2', 1], ['TEX MEX 200G', 1]])('%s : %i', (nom, n) => expect(lotDe(nom)).toBe(n))
