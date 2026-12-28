import { expect, it, vi } from 'vitest'

vi.mock('../src/lecture/pdf.js', () => ({}))
const { pentes } = await import('../src/lecture/photo.js')

it('mesure la pente à chaque hauteur : un ticket penché en haut, droit en bas', () => {
  const points = []
  for (let ligne = 20; ligne < 1180; ligne += 25)
    for (let x = 0; x < 600; x += 4) points.push([x, ligne + (ligne < 500 ? (x - 300) * 0.1 : 0)])
  const pente = pentes(points, 1200)
  expect(pente(150)).toBeCloseTo(0.1, 1)
  expect(pente(1000)).toBeCloseTo(0, 2)
})
