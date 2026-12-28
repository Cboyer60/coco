// Lit le prix d'une étiquette de rayon photographiée.
import { creerOcr } from './pdf.js'
import { gris, liberer, moyenne, otsu, zones } from './photo.js'

// Deux tailles : l'OCR lit mal les très gros chiffres sur la grande image, et les petits sur l'autre.
const COTES = [1400, 600]

const memeLigne = (a, b) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.4 * Math.min(a.y1 - a.y0, b.y1 - b.y0)
const UNITE = /^(€|eur)?(\/|le|l[ae]s|au)?(\/|100)?(kg|kilo|l|litre|100g|100ml|pi[eè]ce|unit[eé])\b|^(€|eur)?\/|^(le|au|les)$/i

// mots : [{ t, x0, y0, x1, y1 }]. Renvoie les prix possibles en centimes, du plus gros caractère au plus petit.
export function trouverPrix(mots) {
  const trouves = []
  const ajouter = (e, c, premier, dernier) => {
    const h = premier.y1 - premier.y0
    const prix = Number(e) * 100 + Number(c)
    const voisins = mots.filter((m) => m !== premier && m !== dernier && memeLigne(premier, m))
    const suivant = voisins.filter((m) => m.x0 >= dernier.x1 - 0.2 * h && m.x0 < dernier.x1 + 2 * h && !/^€$/.test(m.t)).sort((a, b) => a.x0 - b.x0)[0]
    const auKilo = (suivant && UNITE.test(suivant.t)) || /\/|kg/i.test(dernier.t)
      || voisins.some((m) => m.x1 <= premier.x0 + 0.2 * h && m.y1 - m.y0 > 0.5 * h && /kg|kilo|litre|\/l/i.test(m.t))
    if (prix > 0 && !auKilo) trouves.push({ prix, h })
  }
  for (const m of mots) {
    const h = m.y1 - m.y0
    const entier = m.t.match(/^(\d{1,3})[.,€](\d{2})(€.*)?$/)
    if (entier) ajouter(entier[1], entier[2], m, m)
    // Centimes à part, souvent plus petits : 2 85, 2€ 85, 2, 85
    const euros = m.t.match(/^(\d{1,3})([.,€]?)$/)
    if (!euros) continue
    for (const c of mots) {
      const cents = c.t.match(/^([.,€]?)(\d{2})(€.*)?$/)
      if (!cents || c === m || c.x0 < m.x1 - 0.3 * h || c.x0 > m.x1 + 0.7 * h || c.y0 < m.y0 - 0.3 * h || c.y1 > m.y1 + 0.3 * h) continue
      if (euros[2] || cents[1] || cents[3] || c.y1 - c.y0 < 0.8 * h) ajouter(euros[1], cents[2], m, c)
    }
  }
  return [...new Set(trouves.sort((a, b) => b.h - a.h).map((x) => x.prix))]
}

// Chiffres d'un gros prix, de gauche à droite. Le texte est la couleur la plus rare : noir sur blanc ou blanc sur rouge.
export function isolerChiffres(g, l, h) {
  const { seuil } = otsu(g)
  const clairs = g.reduce((n, v) => n + (v > seuil), 0)
  const encre = clairs > g.length / 2 ? (i) => g[i] <= seuil : (i) => g[i] > seuil
  // Ce qui touche le bord vient d'une ligne voisine ou du fond.
  const lettres = zones(encre, l, h).filter((z) => z.x0 > 0 && z.y0 > 0 && z.x1 < l && z.y1 < h)
  const haut = Math.max(0, ...lettres.map((z) => z.y1 - z.y0))
  return { encre, chiffres: lettres.filter((z) => z.y1 - z.y0 > 0.4 * haut).sort((a, b) => a.x0 - b.x0) }
}

// Prix en gros caractères : un ou plusieurs grands chiffres, puis deux centimes plus petits alignés en bas ou en haut.
// lettres : zones de même couleur. Renvoie les groupes [euros…, centime, centime], du plus grand au plus petit.
export function trouverGrosPrix(lettres) {
  const haut = (z) => z.y1 - z.y0
  const chiffres = lettres.filter((z) => haut(z) > z.x1 - z.x0 && haut(z) < 8 * (z.x1 - z.x0)).sort((a, b) => a.x0 - b.x0)
  const suit = (a, b, ecart) => b.x0 >= a.x1 - 0.1 * haut(a) && b.x0 - a.x1 < ecart
  const pareil = (a, b) => Math.abs(haut(a) - haut(b)) < 0.15 * haut(a) && Math.abs(a.y1 - b.y1) < 0.15 * haut(a)
  const groupes = []
  for (const e of chiffres) {
    const h = haut(e)
    const petits = chiffres.filter((c) => suit(e, c, 0.9 * h * 1.5) && haut(c) > 0.3 * h && haut(c) < 0.85 * h
      && (Math.abs(c.y1 - e.y1) < 0.15 * h || Math.abs(c.y0 - e.y0) < 0.15 * h))
    const c1 = petits.find((c) => suit(e, c, 0.8 * h) && petits.some((d) => d !== c && suit(c, d, 0.5 * haut(c)) && pareil(c, d)))
    if (!c1) continue
    const c2 = petits.find((d) => d !== c1 && suit(c1, d, 0.5 * haut(c1)) && pareil(c1, d))
    const euros = [e]
    for (let g; euros.length < 3 && (g = chiffres.findLast((x) => x !== euros[0] && suit(x, euros[0], 0.4 * h) && pareil(e, x)));) euros.unshift(g)
    groupes.push([...euros, c1, c2])
  }
  return groupes.sort((a, b) => haut(b.at(-3)) - haut(a.at(-3)))
}

function decouper(image, z, largeur) {
  const canvas = document.createElement('canvas')
  canvas.width = largeur
  canvas.height = Math.round((largeur * (z.y1 - z.y0)) / (z.x1 - z.x0))
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.imageSmoothingQuality = 'high'
  c.drawImage(image, z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0, 0, 0, canvas.width, canvas.height)
  return canvas
}

// Les petits centimes en hauteur (2€85) trompent l'OCR : on remet tous les chiffres à la même taille, sur une ligne.
function aligner(image, mot) {
  const h = mot.y1 - mot.y0
  const zone = {
    x0: Math.max(0, mot.x0 - 0.15 * h), y0: Math.max(0, mot.y0 - 0.12 * h),
    x1: Math.min(image.width, mot.x1 + 1.2 * h), y1: Math.min(image.height, mot.y1 + 0.12 * h),
  }
  const source = decouper(image, zone, 500)
  const { encre, chiffres } = isolerChiffres(gris(source), source.width, source.height)
  const ligne = mettreEnLigne(source, encre, chiffres)
  liberer(source)
  return ligne
}

// Dessine les chiffres en noir sur blanc, à la même hauteur, côte à côte.
function mettreEnLigne(source, encre, chiffres) {
  const c = source.getContext('2d')
  const net = c.createImageData(source.width, source.height)
  for (let i = 0; i < net.data.length / 4; i++) net.data.set(encre(i) ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4)
  c.putImageData(net, 0, 0)
  const H = 60
  const larges = chiffres.map((z) => ((z.x1 - z.x0) * H) / (z.y1 - z.y0))
  const ligne = document.createElement('canvas')
  ligne.width = larges.reduce((s, x) => s + x + 12, 60)
  ligne.height = H + 60
  const d = ligne.getContext('2d')
  d.fillStyle = '#fff'
  d.fillRect(0, 0, ligne.width, ligne.height)
  d.imageSmoothingQuality = 'high'
  let x = 30
  for (const [i, z] of chiffres.entries()) {
    d.drawImage(source, z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0, x, 30, larges[i], H)
    x += larges[i] + 12
  }
  return ligne
}

// Gros prix trouvés, écrits en clair ou en foncé. Le petit rayon suit les bords, le grand remplit les chiffres vus de près.
function grosPrix(image) {
  const k = Math.min(1, COTES[0] / Math.max(image.width, image.height))
  const source = decouper(image, { x0: 0, y0: 0, x1: image.width, y1: image.height }, Math.round(image.width * k))
  const { width: l, height: h } = source
  const g = gris(source)
  const trouves = []
  for (const rayon of [15, 45]) {
    const fond = moyenne(g, l, h, rayon)
    for (const encre of [(i) => g[i] < fond[i] * 0.9, (i) => g[i] > fond[i] * 1.1]) {
      const lettres = zones(encre, l, h).filter((z) => z.y1 - z.y0 > 12 && z.y1 - z.y0 < h * 0.8)
      for (const groupe of trouverGrosPrix(lettres).slice(0, 2)) trouves.push({ groupe, encre, h: groupe.at(-3).y1 - groupe.at(-3).y0 })
    }
  }
  return { source, trouves: trouves.sort((a, b) => b.h - a.h).slice(0, 4) }
}

export async function lireEtiquette(fichier) {
  const [image, ocr] = await Promise.all([createImageBitmap(fichier), creerOcr({ tessedit_pageseg_mode: '11' })])
  try {
    const mots = []
    for (const cote of COTES) {
      const k = Math.min(1, cote / Math.max(image.width, image.height))
      const canvas = decouper(image, { x0: 0, y0: 0, x1: image.width, y1: image.height }, Math.round(image.width * k))
      const { data } = await ocr.recognize(canvas, {}, { blocks: true })
      const lus = (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words)
      mots.push(lus.map(({ text, bbox }) => ({ t: text.trim(), x0: bbox.x0 / k, y0: bbox.y0 / k, x1: bbox.x1 / k, y1: bbox.y1 / k })))
      liberer(canvas)
    }
    const [a, b] = mots.map(trouverPrix)
    const gros = mots[0].filter((m) => !/[a-z]{3}/i.test(m.t)).sort((m, n) => n.y1 - n.y0 - m.y1 + m.y0)[0]
    const lireLigne = async (ligne) => {
      const [, e, c] = (await ocr.recognize(ligne)).data.text.replace(/\s/g, '').match(/^(\d{1,3})€?(\d{2})€?$/) ?? []
      liberer(ligne)
      return Number(e + c) || null
    }
    await ocr.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789€' })
    const { source, trouves } = grosPrix(image)
    const formes = []
    for (const { groupe, encre } of trouves) formes.push(await lireLigne(mettreEnLigne(source, encre, groupe)))
    liberer(source)
    const isole = gros ? [await lireLigne(aligner(image, gros))] : []
    // La forme d'un prix est la plus sûre ; ensuite, un prix lu de deux façons passe devant.
    return [...new Set([...formes, ...a.filter((p) => b.includes(p) || isole.includes(p)), ...isole, ...b, ...a])].filter(Boolean)
  } finally {
    image.close()
    await ocr.terminate()
  }
}
