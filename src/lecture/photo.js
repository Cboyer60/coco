import { reconnaitre } from './pdf.js'

// Un essai par réglage, comme pour les PDF. Lisser enlève le grain mais mange les traits fins : on alterne, pour que les erreurs diffèrent.
// Le recadrage peut se tromper de papier : un essai s'en passe.
export const REGLAGES = [{ largeur: 1786, recadrer: true, lisser: true }, { largeur: 1637, recadrer: true }, { largeur: 1488, recadrer: true, lisser: true }, { largeur: 1786 }]
// Remis à plat, l'en-tête d'un ticket de travers se lit bien mieux, mais les prix un peu moins : seulement si l'en-tête est incertain.
// Les deux derniers suivent un papier plié ou qui se relève, et une encre usée : seulement si les deux premiers n'ont pas suffi.
export const SECOURS = [
  { largeur: 1786, recadrer: true, lisser: true, aplati: true }, { largeur: 1786, aplati: true },
  { largeur: 1786, recadrer: true, aplati: 'courbe', pale: true }, { largeur: 1488, recadrer: true, lisser: true, aplati: 'courbe', pale: true },
]
const HAUTEUR_MAX = 6000 // un canvas de plus de 16 Mpx échoue sur iPhone

function dessiner(source, zone, largeur, hauteur, angle = 0) {
  const canvas = document.createElement('canvas')
  canvas.width = largeur
  canvas.height = hauteur
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.fillStyle = '#fff'
  c.fillRect(0, 0, largeur, hauteur)
  c.imageSmoothingQuality = 'high'
  c.translate(largeur / 2, hauteur / 2)
  c.rotate(angle)
  c.drawImage(source, zone.x, zone.y, zone.l, zone.h, -largeur / 2, -hauteur / 2, largeur, hauteur)
  return canvas
}

export const liberer = (canvas) => { canvas.width = canvas.height = 0 } // Safari libère mal la mémoire des canvas

export function gris(canvas) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  const g = new Uint8Array(data.length / 4)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8
  return g
}

// Seuil d'Otsu : sépare au mieux le clair du sombre.
export function otsu(g) {
  const histo = new Array(256).fill(0)
  for (const v of g) histo[v]++
  const somme = histo.reduce((s, n, v) => s + n * v, 0)
  let seuil = 0
  let meilleur = 0
  let contraste = 0
  for (let v = 0, n = 0, s = 0; v < 255; v++) {
    n += histo[v]
    s += v * histo[v]
    if (!n || n === g.length) continue
    const ecart = (somme - s) / (g.length - n) - s / n
    const note = n * (g.length - n) * ecart ** 2
    if (note > meilleur) [meilleur, seuil, contraste] = [note, v, ecart]
  }
  return { seuil, contraste }
}

// Zones d'un seul tenant où dedans(i) est vrai : { x0, x1, y0, y1, n }.
export function zones(dedans, l, h) {
  const vu = new Uint8Array(l * h)
  const trouvees = []
  for (let d = 0; d < vu.length; d++) {
    if (vu[d] || !dedans(d)) continue
    const z = { x0: l, x1: 0, y0: h, y1: 0, n: 0 }
    const pile = [d]
    vu[d] = 1
    while (pile.length) {
      const i = pile.pop()
      const x = i % l
      const y = (i - x) / l
      z.n++
      z.x0 = Math.min(z.x0, x); z.x1 = Math.max(z.x1, x + 1)
      z.y0 = Math.min(z.y0, y); z.y1 = Math.max(z.y1, y + 1)
      for (const [ok, k] of [[x > 0, i - 1], [x < l - 1, i + 1], [y > 0, i - l], [y < h - 1, i + l]]) {
        if (ok && !vu[k] && dedans(k)) { vu[k] = 1; pile.push(k) }
      }
    }
    trouvees.push(z)
  }
  return trouvees
}

// Plus grande zone claire de l'image, en fractions de l'image. null si rien ne ressort.
export function trouverPapier(g, l, h) {
  const { seuil, contraste } = otsu(g)
  if (contraste < 50) return null
  const zone = zones((i) => g[i] > seuil, l, h).reduce((a, b) => (b.n > (a?.n ?? 0) ? b : a), null)
  if (!zone || zone.n < g.length * 0.08) return null
  return { x: zone.x0 / l, y: zone.y0 / h, l: (zone.x1 - zone.x0) / l, h: (zone.y1 - zone.y0) / h }
}

// Moyenne autour de chaque pixel, dans un carré de rayon r.
export function moyenne(g, l, h, r) {
  const s = new Uint32Array((l + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    for (let x = 0, rang = 0; x < l; x++) {
      rang += g[y * l + x]
      s[(y + 1) * (l + 1) + x + 1] = s[y * (l + 1) + x + 1] + rang
    }
  }
  const m = new Float32Array(g.length)
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - r) * (l + 1)
    const b = Math.min(h, y + r + 1) * (l + 1)
    const haut = (b - a) / (l + 1)
    for (let x = 0; x < l; x++) {
      const c = Math.max(0, x - r)
      const d = Math.min(l, x + r + 1)
      m[y * l + x] = (s[b + d] - s[a + d] - s[b + c] + s[a + c]) / (haut * (d - c))
    }
  }
  return m
}

// Inclinaison des lignes de texte, en radians : c'est l'angle où l'encre se regroupe le mieux en lignes.
export function inclinaison(points, h) {
  let angle = 0
  let meilleur = -1
  for (let d = -8; d <= 8; d += 0.25) {
    const pente = Math.tan((d * Math.PI) / 180)
    const rangs = new Uint32Array(h * 2)
    for (const [x, y] of points) {
      const j = Math.round(y - x * pente + h / 2)
      if (j >= 0 && j < rangs.length) rangs[j]++
    }
    const note = rangs.reduce((s, n) => s + n * n, 0)
    if (note > meilleur) [meilleur, angle] = [note, (d * Math.PI) / 180]
  }
  return angle
}

// Un ticket gondolé ou photographié de biais penche en haut et pas en bas : pente qui reste à chaque hauteur.
const BANDES = 12
export function pentes(points, h) {
  const pas = h / BANDES
  const bandes = Array.from({ length: BANDES }, () => [])
  for (const p of points) bandes[Math.floor(p[1] / pas)]?.push(p)
  const lues = bandes.map((_, i) => {
    const voisins = bandes.slice(Math.max(0, i - 1), i + 2).flat()
    return voisins.length < 200 ? 0 : Math.tan(inclinaison(voisins, h))
  })
  // Médiane de trois : une bande de décor ne compte pas.
  const sures = lues.map((v, i) => [lues[i - 1] ?? v, v, lues[i + 1] ?? v].sort((a, b) => a - b)[1])
  return (y) => {
    const t = Math.min(BANDES - 1, Math.max(0, y / pas - 0.5))
    const i = Math.floor(t)
    return sures[i] + (t - i) * ((sures[i + 1] ?? sures[i]) - sures[i])
  }
}

// Un pli ou un bord qui se relève : la pente change aussi dans la largeur. Rend le décalage des lignes en (x, y), nul au milieu.
// À chaque hauteur, on déplace les côtés par petits pas tant que l'encre se regroupe mieux en lignes.
const NOEUDS = 8
export function courbes(points, l, h) {
  const pente = pentes(points, h)
  const pas = h / BANDES
  const large = l / NOEUDS
  const bandes = Array.from({ length: BANDES }, () => [])
  for (const p of points) bandes[Math.floor(p[1] / pas)]?.push(p)
  const grille = bandes.map((_, i) => {
    const voisins = bandes.slice(Math.max(0, i - 1), i + 2).flat()
    let d = Array.from({ length: NOEUDS + 1 }, (_, k) => pente((i + 0.5) * pas) * (k - NOEUDS / 2) * large)
    if (voisins.length < 200) return d
    const rangs = new Uint32Array(h * 2)
    const noter = (essai) => {
      rangs.fill(0)
      for (const [x, y] of voisins) {
        const k = Math.min(NOEUDS - 1, Math.max(0, Math.floor(x / large)))
        const j = Math.round(y - essai[k] - (x / large - k) * (essai[k + 1] - essai[k]) + h / 2)
        if (j >= 0 && j < rangs.length) rangs[j]++
      }
      return rangs.reduce((s, n) => s + n * n, 0)
    }
    let note = noter(d)
    for (const saut of [0.006, 0.003, 0.0015].map((x) => x * l)) {
      for (let mieux = true, tour = 0; mieux && tour < 6; tour++) {
        mieux = false
        for (let k = 0; k <= NOEUDS; k++) {
          if (k === NOEUDS / 2) continue
          for (const s of [-saut, saut]) {
            const essai = d.map((v, n) => ((k < NOEUDS / 2 ? n <= k : n >= k) ? v + s : v)) // tout le côté suit
            if (essai.some((v, n) => n && Math.abs(v - essai[n - 1]) > large * 0.25)) continue
            const n = noter(essai)
            if (n > note) [note, d, mieux] = [n, essai, true]
          }
        }
      }
    }
    return d
  })
  return (x, y) => {
    const t = Math.min(BANDES - 1, Math.max(0, y / pas - 0.5))
    const i = Math.floor(t)
    const k = Math.min(NOEUDS - 1, Math.floor(x / large))
    const en = (d) => d[k] + (x / large - k) * (d[k + 1] - d[k])
    return en(grille[i]) + (t - i) * (en(grille[i + 1] ?? grille[i]) - en(grille[i]))
  }
}

// Décale chaque colonne pour remettre les lignes à plat.
function aplatir(canvas, decalage) {
  const { width: l, height: h } = canvas
  const c = canvas.getContext('2d')
  const avant = c.getImageData(0, 0, l, h).data
  const sortie = c.createImageData(l, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      const s = Math.min(h - 1, Math.max(0, y + decalage(x, y)))
      const a = Math.floor(s)
      const haut = avant[(a * l + x) * 4]
      const bas = avant[(Math.min(h - 1, a + 1) * l + x) * 4]
      const j = (y * l + x) * 4
      sortie.data[j] = sortie.data[j + 1] = sortie.data[j + 2] = haut + (s - a) * (bas - haut)
      sortie.data[j + 3] = 255
    }
  }
  c.putImageData(sortie, 0, 0)
}

// Fait tourner l'image d'un nombre de quarts de tour.
function tourner(image, quarts) {
  const canvas = document.createElement('canvas')
  const couche = quarts % 2
  canvas.width = couche ? image.height : image.width
  canvas.height = couche ? image.width : image.height
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.translate(canvas.width / 2, canvas.height / 2)
  c.rotate((quarts * Math.PI) / 2)
  c.drawImage(image, -image.width / 2, -image.height / 2)
  return canvas
}

// Une photo couchée a ses lignes de texte à la verticale : l'encre s'y regroupe mieux dans ce sens.
export function estCouchee(points, l, h) {
  const force = (p, hauteur) => {
    const rangs = new Uint32Array(hauteur * 2)
    const pente = Math.tan(inclinaison(p, hauteur))
    for (const [x, y] of p) rangs[Math.max(0, Math.round(y - x * pente + hauteur / 2))]++
    return rangs.reduce((s, n) => s + n * n, 0) * hauteur
  }
  return force(points.map(([x, y]) => [y, x]), l) > force(points, h)
}
function couchee(image) {
  const l = 700
  const h = Math.round((l * image.height) / image.width)
  const petit = dessiner(image, { x: 0, y: 0, l: image.width, h: image.height }, l, h)
  const g = gris(petit)
  liberer(petit)
  const fond = moyenne(g, l, h, 10)
  const p = trouverPapier(g, l, h) ?? { x: 0, y: 0, l: 1, h: 1 }
  const points = []
  for (let i = 0; i < g.length; i++) {
    const [x, y] = [i % l, Math.floor(i / l)]
    if (g[i] < fond[i] * 0.85 && x > p.x * l && x < (p.x + p.l) * l && y > p.y * h && y < (p.y + p.h) * h) points.push([x, y])
  }
  return estCouchee(points, l, h)
}

function preparer(image, { largeur, recadrer, lisser, aplati, pale }) {
  const zone = { x: 0, y: 0, l: image.width, h: image.height }
  if (recadrer) {
    const l = 300
    const h = Math.round((l * image.height) / image.width)
    const petit = dessiner(image, zone, l, h)
    const p = trouverPapier(gris(petit), l, h)
    liberer(petit)
    if (p) Object.assign(zone, { x: p.x * image.width, y: p.y * image.height, l: p.l * image.width, h: p.h * image.height })
  }
  const l = Math.round(Math.min(largeur, (HAUTEUR_MAX * zone.l) / zone.h))
  const h = Math.round((l * zone.h) / zone.l)
  const canvas = dessiner(image, zone, l, h)
  const g = gris(canvas)
  const net = lisser ? moyenne(g, l, h, 1) : g
  const fond = moyenne(g, l, h, 25)
  const c = canvas.getContext('2d')
  const sortie = c.createImageData(l, h)
  const blanc = pale ? 0.98 : 0.9 // encre usée : on garde les traits à peine plus foncés que le papier
  const encre = []
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    const v = net[i] / (fond[i] || 1) // efface les ombres : seul compte l'écart avec le papier voisin
    sortie.data[j] = sortie.data[j + 1] = sortie.data[j + 2] = ((v - 0.6) / (blanc - 0.6)) * 255
    sortie.data[j + 3] = 255
    if (v < 0.8 && i % 7 === 0) encre.push([i % l, Math.floor(i / l)])
  }
  c.putImageData(sortie, 0, 0)
  const angle = -inclinaison(encre, h)
  const droit = dessiner(canvas, { x: 0, y: 0, l, h }, l, h, angle)
  liberer(canvas)
  if (!aplati) return droit
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const tourner = ([x, y]) => [(x - l / 2) * cos - (y - h / 2) * sin + l / 2, (x - l / 2) * sin + (y - h / 2) * cos + h / 2]
  const points = encre.map(tourner)
  if (aplati === 'courbe') aplatir(droit, courbes(points, l, h))
  else {
    const pente = pentes(points, h)
    aplatir(droit, (x, y) => (x - l / 2) * pente(y))
  }
  return droit
}

const MONTANT = /^-?\d+[.,]\d{2}$/
// L'OCR confond G et 6 à la fin d'un poids : « 1006 » pour 100G. Un poids est un multiple de 5.
const POIDS = /(^|[^\d.,-]|[^\d][.,]|,(?=\d{4}))([1-9]\d?[05])6G?(?![\d.,:])/g

// Le décor autour du ticket est lu comme du texte. Les mots sûrs donnent la colonne du ticket : on jette ce qui en sort.
// lignes : pour chaque ligne lue, ses mots { text, confidence, bbox: { x0, x1 } }. largeur : celle de l'image.
const estSur = (m) => MONTANT.test(m.text) || (m.confidence >= 80 && /[\p{L}\d]{3}/u.test(m.text))
export function garderTicket(lignes, largeur) {
  const surs = lignes.flat().filter(estSur)
  const marge = largeur * 0.05
  // Un bord compte si trois mots sûrs s'y alignent : un mot isolé du décor ne l'élargit pas.
  const bord = (valeurs) => valeurs.find((v, i) => Math.abs(valeurs[i + 2] - v) <= marge)
  const gauche = bord(surs.map((m) => m.bbox.x0).sort((a, b) => a - b)) ?? 0
  const droite = bord(surs.map((m) => m.bbox.x1).sort((a, b) => b - a)) ?? largeur
  const dedans = ({ text, bbox }) => {
    const milieu = (bbox.x0 + bbox.x1) / 2
    return text !== '|' && milieu > gauche - marge && milieu < droite + marge
  }
  // Les mots courts du bord (« D 2X », « CB ») ne sont pas sûrs, donc pas dans la colonne : on garde ceux qui touchent le texte gardé.
  const garder = (l) => {
    const premier = l.findIndex(dedans)
    let i = premier
    while (i > 0 && /[\p{L}\d]/u.test(l[i - 1].text) && l[i].bbox.x0 - l[i - 1].bbox.x1 <= marge) i--
    return premier < 0 ? [] : [...l.slice(i, premier), ...l.filter(dedans)]
  }
  return lignes.map((l) => garder(l).map((m) => m.text).join(' ').replace(POIDS, '$1$2G')).filter(Boolean).join('\n')
}

const SENS = new WeakMap() // photo → quarts de tour qui la remettent à l'endroit, trouvés à la première lecture

// Même contrat que lirePdf : une photo par morceau du ticket, de haut en bas.
export async function lirePhotos(fichiers, reglage, progression = () => {}) {
  const textes = []
  for (const [i, f] of fichiers.entries()) {
    progression(i + 1, fichiers.length, 0)
    const image = await createImageBitmap(f)
    const sens = SENS.has(f) ? [SENS.get(f)] : couchee(image) ? [3, 1, 0, 2] : [0, 2, 3, 1]
    let meilleur
    for (const quarts of sens) {
      const droite = quarts ? tourner(image, quarts) : image
      const canvas = preparer(droite, reglage)
      if (quarts) liberer(droite)
      const { blocks } = await reconnaitre(canvas, (part) => progression(i + 1, fichiers.length, part), { blocks: true })
      const lignes = (blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words)))
      const surs = lignes.flat().filter(estSur).length
      if (!meilleur || surs > meilleur.surs) meilleur = { quarts, surs, texte: garderTicket(lignes, canvas.width) }
      liberer(canvas)
      if (surs >= 10) break // à l'endroit, un ticket a bien plus de mots sûrs ; à l'envers, presque aucun
    }
    image.close()
    SENS.set(f, meilleur.quarts)
    textes.push(meilleur.texte)
  }
  return { textes, exact: false }
}
