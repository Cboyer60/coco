import { expect, it, vi } from 'vitest'

// pdf.js demande un navigateur
vi.mock('../src/lecture/pdf.js', () => ({ reconnaitre: () => {} }));
const { garderTicket, inclinaison, trouverPapier } = await import('../src/lecture/photo.js')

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

const mot = (text, confidence, x0, x1) => ({ text, confidence, bbox: { x0, x1 } })

it('jette le décor lu autour du ticket et garde les prix peu sûrs', () => {
  const lignes = [
    [mot('nappe', 95, 20, 90), mot('CURLY', 92, 500, 580), mot('DONUTS,,1006', 70, 600, 870), mot('|', 33, 1050, 1070), mot('1.50', 60, 1110, 1170), mot('1', 40, 1227, 1235)],
    [mot('15', 49, 163, 197), mot('EPEAUTRE', 92, 501, 633), mot('2X1756', 91, 806, 903), mot('2.50', 71, 1109, 1172), mot('1', 74, 1229, 1237), mot('$', 0, 1477, 1521)],
    [mot('CREPES', 92, 498, 598), mot('CHOC485', 90, 908, 1023), mot('3.50', 88, 1112, 1176), mot('+94', 17, 1451, 1584)],
    [mot('=', 2, 0, 40), mot('ç', 10, 1600, 1700)],
  ]
  expect(garderTicket(lignes, 1786)).toBe('CURLY DONUTS,,100G 1.50 1\nEPEAUTRE 2X175G 2.50 1\nCREPES CHOC485 3.50')
})

it('garde les mots courts collés au bord gauche du texte, pas le décor plus loin', () => {
  const article = (nom) => [mot('clavier', 60, 10, 90), mot('D', 50, 300, 320), mot('2X', 60, 340, 380), mot(nom, 92, 500, 700), mot('1,20', 90, 800, 860)]
  const lignes = [article('SALADE'), article('TOMATE'), article('NAVET')]
  lignes[0][2].bbox.x1 = lignes[1][2].bbox.x1 = lignes[2][2].bbox.x1 = 460
  expect(garderTicket(lignes, 1000)).toBe('D 2X SALADE 1,20\nD 2X TOMATE 1,20\nD 2X NAVET 1,20')
})

it('ne prend pas un prix, une date ou un code pour un poids', () => {
  const une = (texte) => garderTicket([texte.split(' ').map((t) => mot(t, 90, 0, 10))], 1000)
  for (const t of ['Caisse 003-1006 2026', 'CB 12.806', 'REF 3202443006', 'VIS 1236 1006.50']) expect(une(t)).toBe(t)
  expect(une('CHOCOLATS.5406G PAVES 3006 PECHE NAT.X12,3156')).toBe('CHOCOLATS.540G PAVES 300G PECHE NAT.X12,315G')
})
