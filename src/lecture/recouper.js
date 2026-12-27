import { controler } from '../controle.js'

const MAX = 20_000 // combinaisons essayées, pour ne pas bloquer le téléphone

// Aucune lecture ne tombe juste, mais l'OCR ne se trompe pas au même endroit à chaque fois.
// Prend sur chaque ligne l'une des valeurs lues, si une seule combinaison retrouve le total. Sinon null.
export function recouper(lectures) {
  for (const base of lectures) {
    if (!Number.isInteger(base.total) || !Number.isInteger(base.nbArticles)) continue
    const semblables = lectures.filter((t) => t.lignes.length === base.lignes.length)
    const choix = base.lignes.map((l, i) => {
      const vus = new Map([l, ...semblables.map((t) => t.lignes[i])].map((x) => [`${x.quantite}|${x.prix}`, x]))
      return [...vus.values()].map(({ quantite, prix }) => ({ ...l, quantite, prix }))
    })
    if (choix.reduce((n, c) => n * c.length, 1) > MAX) continue
    let solutions = [[]]
    for (const c of choix) solutions = solutions.flatMap((debut) => c.map((l) => [...debut, l]))
    const justes = solutions.map((lignes) => ({ ...base, lignes })).filter((t) => controler(t).ok)
    if (justes.length === 1) return justes[0]
  }
  return null
}
