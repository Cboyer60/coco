import { controler } from '../controle.js'

const MAX = 20_000 // combinaisons essayées, pour ne pas bloquer le téléphone

// Nombre de lettres à changer pour passer de a à b.
function distance(a, b) {
  let avant = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const rang = [i]
    for (let j = 1; j <= b.length; j++) rang[j] = Math.min(avant[j] + 1, rang[j - 1] + 1, avant[j - 1] + (a[i - 1] !== b[j - 1]))
    avant = rang
  }
  return avant[b.length]
}
// Le texte le plus proche de toutes les lectures : une lecture abîmée est seule dans son coin.
function plusSur(textes) {
  const notes = textes.map((t) => textes.reduce((s, x) => s + distance(t, x), 0))
  return textes[notes.indexOf(Math.min(...notes))]
}

// Aucune lecture ne tombe juste, mais l'OCR ne se trompe pas au même endroit à chaque fois.
// Prend sur chaque ligne l'une des valeurs lues, si une seule combinaison retrouve le total. Sinon null.
export function recouper(lectures) {
  const lus = (champ) => lectures.map((t) => t[champ]).filter(Boolean)
  // L'en-tête peut manquer à la lecture retenue.
  const entete = Object.fromEntries(['enseigne', 'magasin', 'date', 'heure', 'caisse'].map((c) => [c, plusSur(lus(c)) ?? '']))
  for (const lue of lectures) {
    const base = { ...lue, ...entete }
    if (!Number.isInteger(base.total) || !Number.isInteger(base.nbArticles)) continue
    const semblables = [lue, ...lectures.filter((t) => t !== lue && t.lignes.length === base.lignes.length)]
    const choix = base.lignes.map((l, i) => {
      const vus = new Map()
      for (const { quantite, prix, unitaire } of semblables.map((t) => t.lignes[i])) {
        for (const p of [prix, unitaire ?? prix]) vus.set(`${quantite}|${p}`, { ...l, quantite, prix: p })
      }
      return [...vus.values()]
    })
    if (choix.reduce((n, c) => n * c.length, 1) > MAX) continue
    let solutions = [[]]
    for (const c of choix) solutions = solutions.flatMap((debut) => c.map((l) => [...debut, l]))
    const justes = solutions.map((lignes) => ({ ...base, lignes })).filter((t) => controler(t).ok)
    if (justes.length !== 1) continue
    const [juste] = justes
    return { ...juste, lignes: juste.lignes.map((l, i) => ({ ...l, texte: plusSur(semblables.map((t) => t.lignes[i].texte)) })) }
  }
  return null
}
