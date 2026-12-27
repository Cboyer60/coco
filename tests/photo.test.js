import { expect, it, vi } from 'vitest'

// pdf.js demande un navigateur
vi.mock('../src/lecture/pdf.js', () => ({ reconnaitre: () => {} }));
const { inclinaison, trouverPapier } = await import('../src/lecture/photo.js')

it('trouve le papier clair sur une table sombre, sans se laisser prendre par un reflet', () => {
  const g = new Uint8Array(100 * 100).fill(40)
  for (let y = 10; y < 90; y++) for (let x = 30; x < 70; x++) g[y * 100 + x] = y % 5 ? 220 : 60 + (x % 2) * 160
  g[5 * 100 + 5] = 255
  expect(trouverPapier(g, 100, 100)).toEqual({ x: 0.3, y: expect.closeTo(0.1, 1), l: 0.4, h: expect.closeTo(0.8, 1) })
})

it('ne recadre pas une image sans fond sombre', () => {
  expect(trouverPapier(new Uint8Array(2500).map((_, i) => 200 + (i % 20)), 50, 50)).toBeNull()
})

it('mesure l’inclinaison des lignes', () => {
  const pente = Math.tan((3 * Math.PI) / 180)
  const points = []
  for (let y = 50; y < 400; y += 30) for (let x = 0; x < 300; x += 3) points.push([x, y + x * pente])
  expect(inclinaison(points, 500)).toBeCloseTo((3 * Math.PI) / 180, 2)
})
