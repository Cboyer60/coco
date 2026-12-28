import { controler } from '../controle.js'

const MAX = 16 // combinaisons essayées : au-delà, l'une d'elles peut tomber juste par hasard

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

// Valeurs lues, de la plus fréquente à la moins fréquente : [[valeur, voix]].
function voter(valeurs) {
  const voix = new Map()
  for (const v of valeurs) voix.set(v, (voix.get(v) ?? 0) + 1)
  return [...voix].sort((a, b) => b[1] - a[1])
}

// Groupe les lectures qui ont le même nombre de lignes : une ligne par article, avec toutes ses valeurs lues.
function rassembler(lectures) {
  const entete = Object.fromEntries(['enseigne', 'magasin', 'date', 'heure', 'caisse'].map((c) => [c, plusSur(lectures.map((t) => t[c]).filter(Boolean)) ?? '']))
  const [[total, voix] = [null], [, suivante] = []] = voter(lectures.flatMap((t) => [t.total, t.paye]).filter(Number.isInteger))
  return voter(lectures.map((t) => t.lignes.length)).map(([n]) => {
    const semblables = lectures.filter((t) => t.lignes.length === n)
    const [[nbArticles] = [null]] = voter([...semblables, ...lectures].map((t) => t.nbArticles).filter(Number.isInteger))
    const lignes = semblables[0].lignes.map((l, i) => {
      const lues = semblables.map((t) => t.lignes[i])
      // Sur « 2 X 1.50 = 3.00 », le prix est lu deux fois : deux voix.
      const valeurs = voter(lues.flatMap((x) => [x.prix, ...(x.quantite > 1 ? [x.unitaire ?? x.prix] : [])].map((p) => `${x.quantite}|${p}`)))
        .map(([v, voix]) => ({ quantite: +v.split('|')[0], prix: +v.split('|')[1], voix }))
      return { ligne: { ...l, unitaire: undefined, texte: plusSur(lues.map((x) => x.texte)) }, valeurs }
    })
    return { base: { ...entete, total, nbArticles, exact: false }, lignes, totalSur: voix !== suivante }
  })
}
const composer = ({ base, lignes }, choix) => ({
  ...base,
  lignes: lignes.map(({ ligne, valeurs }, i) => {
    const { quantite, prix } = valeurs[choix[i]]
    return { ...ligne, quantite, prix, ...(valeurs.length > 1 && { doute: true }) } // l'écran la montre à vérifier
  }),
})

// Aucune lecture ne tombe juste, mais l'OCR ne se trompe pas au même endroit à chaque fois.
// Prend sur chaque ligne la valeur la plus lue ; à égalité, celles qui retrouvent le total, s'il n'y a qu'une solution. Sinon null.
// Le total est lui aussi décidé par vote : sans cela, un total mal lu finit par être retrouvé par hasard.
export function recouper(lectures) {
  for (const r of rassembler(lectures)) {
    if (!r.totalSur) continue
    const choix = r.lignes.map(({ valeurs }) => valeurs.flatMap((v, i) => (v.voix === valeurs[0].voix ? [i] : [])))
    if (choix.reduce((n, c) => n * c.length, 1) > MAX) continue
    let solutions = [[]]
    for (const c of choix) solutions = solutions.flatMap((debut) => c.map((i) => [...debut, i]))
    const justes = solutions.map((s) => composer(r, s)).filter((t) => controler(t).ok)
    if (justes.length === 1) return justes[0]
  }
  return null
}

// À défaut, le ticket le plus probable, à corriger à la main.
export const plusProbable = (lectures) => {
  const r = rassembler(lectures).find((x) => x.lignes.length)
  return r ? composer(r, r.lignes.map(() => 0)) : lectures[0]
}
