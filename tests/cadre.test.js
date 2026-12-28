import { expect, it } from 'vitest'
import { zoneDuCadre } from '../src/cadre.js'

it('retrouve le cadre dans une image coupée sur les côtés', () => {
  // 2000 de haut affichés sur 1000 : échelle 0,5 ; 1600 de large débordent d'une vue de 400.
  expect(zoneDuCadre({ l: 1600, h: 2000 }, { l: 400, h: 1000 }, { x: 100, y: 100, l: 200, h: 800 }))
    .toEqual({ x: 588, y: 152, l: 424, h: 1696 })
})

it('ne sort pas de l’image', () => {
  expect(zoneDuCadre({ l: 400, h: 1000 }, { l: 400, h: 1000 }, { x: 0, y: 0, l: 400, h: 1000 })).toEqual({ x: 0, y: 0, l: 400, h: 1000 })
})
