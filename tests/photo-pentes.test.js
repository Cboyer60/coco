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

it('reconnaît une photo couchée', async () => {
  const { estCouchee } = await import('../src/lecture/photo.js')
  const points = []
  for (let y = 10; y < 390; y += 20) for (let x = 0; x < 300; x += 3) for (let k = 0; k < 6; k++) points.push([x, y + k])
  expect(estCouchee(points, 300, 400)).toBe(false)
  expect(estCouchee(points.map(([x, y]) => [y, x]), 400, 300)).toBe(true)
})
