import { expect, it, vi } from 'vitest'

// pdf.js demande un navigateur
vi.mock('../src/lecture/pdf.js', () => ({ creerOcr: () => {} }))
const { isolerChiffres, trouverGrosPrix, trouverPrix } = await import('../src/lecture/etiquette.js')
const mot = (t, x0, y0, l, h) => ({ t, x0, y0, x1: x0 + l, y1: y0 + h })

it('prend le gros prix, pas le prix au kilo', () => {
  expect(trouverPrix([mot('CAROTTES', 0, 0, 200, 20), mot('2,85', 0, 50, 200, 100), mot('€', 210, 50, 40, 100), mot('5,70', 0, 200, 60, 20), mot('€/kg', 65, 200, 40, 20)])).toEqual([285])
  expect(trouverPrix([mot('3,20', 0, 0, 90, 40), mot('Prix', 0, 90, 30, 20), mot('kg', 35, 90, 20, 20), mot('6,40', 60, 90, 50, 20)])).toEqual([320])
})

it('réunit des centimes écrits à part', () => {
  expect(trouverPrix([mot('2', 0, 0, 60, 100), mot('85', 65, 0, 50, 45)])).toEqual([285])
  expect(trouverPrix([mot('2€', 0, 0, 90, 100), mot('85', 92, 5, 90, 95)])).toEqual([285])
})

it('ne prend pas un poids ou une date pour un prix', () => {
  expect(trouverPrix([mot('265', 0, 0, 60, 20), mot('g', 65, 0, 10, 20), mot('6', 0, 40, 10, 20), mot('75', 20, 40, 20, 20), mot('27/12/2026', 0, 80, 100, 20)])).toEqual([])
})

it('isole les chiffres, clairs ou sombres, sans ce qui touche le bord', () => {
  for (const [fond, encre] of [[230, 20], [40, 240]]) {
    const g = new Uint8Array(100 * 60).fill(fond)
    const bloc = (x0, y0, l, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + l; x++) g[y * 100 + x] = encre }
    bloc(10, 10, 15, 40); bloc(30, 10, 10, 18); bloc(45, 10, 10, 18) // 2 grand, puis deux petits
    bloc(27, 46, 3, 4); bloc(70, 0, 20, 6) // virgule, ligne du dessus
    expect(isolerChiffres(g, 100, 60).chiffres.map((z) => z.x0)).toEqual([10, 30, 45])
  }
})

it('repère un gros prix à sa forme : un grand chiffre puis deux petits', () => {
  const z = (x0, y0, l, h) => ({ x0, y0, x1: x0 + l, y1: y0 + h })
  const [un, deux] = [z(758, 360, 38, 97), z(700, 360, 45, 97)]
  const euro = z(827, 363, 21, 29)
  const bas = [z(827, 402, 31, 55), z(862, 402, 29, 55)]
  const code = [0, 1, 2, 3, 4, 5].map((i) => z(320 + i * 16, 430, 12, 20)) // chiffres tous pareils
  expect(trouverGrosPrix([...bas, euro, un, ...code])).toEqual([[un, ...bas]])
  expect(trouverGrosPrix([un, deux, ...bas])[0]).toEqual([deux, un, ...bas])
  const haut = bas.map((b) => ({ ...b, y0: 362, y1: 417 }))
  expect(trouverGrosPrix([un, ...haut])).toEqual([[un, ...haut]])
  expect(trouverGrosPrix([un, bas[0], ...code])).toEqual([])
})
