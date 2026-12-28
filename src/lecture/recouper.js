import { controler, pesee } from '../controle.js'
import { compterArticles } from './regles.js'

const MAX = 16 // combinaisons essayées : au-delà, l'une d'elles peut tomber juste par hasard

// Nombre de lettres à changer pour passer de a à b.
export function distance(a, b) {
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

// Une date fausse d'un chiffre reste plausible : jour et mois à égalité de voix, ou lus une seule fois, on n'en choisit aucun.
// Les années se confondent (2025, 2026) : on prend la plus récente, un ticket est rarement vieux, et l'écran demande de vérifier.
const vieille = (date) => Date.now() - Date.parse(date) > 360 * 864e5 // une année mal lue vieillit le ticket d'au moins un an
function lireDates(dates, essais) {
  const [[jour, voix] = [''], [, suivante] = []] = voter(dates.map((d) => d.slice(4)))
  if (!jour || voix === suivante || (voix < 2 && essais > 1)) return { date: '' }
  const annees = [...new Set(dates.filter((d) => d.endsWith(jour)))].sort()
  return { date: annees.at(-1), dateDoute: annees.length > 1 || vieille(annees.at(-1)) }
}
export function lireEntetes(lectures) {
  const lus = (champ) => lectures.map((t) => t[champ]).filter(Boolean)
  const enseigne = plusSur(lus('enseigne')) ?? ''
  const magasin = plusSur(lus('magasin').filter((m) => m !== enseigne)) ?? [enseigne, enseigne && plusSur(lus('ville'))].filter(Boolean).join(' ') // de préférence avec la ville
  return { enseigne, magasin, ...lireDates(lus('date'), lectures.length), heure: plusSur(lus('heure')) ?? '', caisse: plusSur(lus('caisse')) ?? '' }
}
export const enteteSur = (t) => !!t.date && !t.dateDoute && !vieille(t.date) && !!t.magasin && t.magasin !== t.enseigne

// Groupe les lectures qui ont le même nombre de lignes, remises aux mêmes places : une remise sautée décale tout le reste.
// Rend une ligne par article, avec toutes ses valeurs lues.
const forme = (t) => t.lignes.map((l) => (l.prix < 0 ? '-' : '+')).join('')
function rassembler(lectures) {
  const entete = lireEntetes(lectures)
  const [[nbLignes] = [null]] = voter(lectures.map((t) => t.nbLignes).filter(Boolean))
  const [[total, voix] = [null], [, suivante] = []] = voter(lectures.flatMap((t) => [t.total, t.paye]).filter(Number.isInteger))
  return voter(lectures.map(forme)).map(([f]) => {
    const semblables = lectures.filter((t) => forme(t) === f)
    const [[nbArticles] = [null]] = voter([...semblables, ...lectures].map((t) => t.nbArticles).filter(Number.isInteger))
    const lignes = semblables[0].lignes.map((l, i) => {
      const lues = semblables.map((t) => t.lignes[i])
      // Sur « 2 X 1.50 = 3.00 », le prix est lu deux fois : deux voix. sur : prix × quantité redonne le montant imprimé.
      const valeurs = voter(lues.flatMap((x) => [x.prix, ...(x.quantite > 1 ? [x.unitaire ?? x.prix] : []), ...(x.sur ? [x.prix, x.prix] : [])].map((p) => `${x.quantite}|${p}`)))
        .map(([v, voix]) => ({ quantite: +v.split('|')[0], prix: +v.split('|')[1], voix }))
      return { ligne: { ...l, unitaire: undefined, sur: undefined, poids: undefined, kilo: undefined, texte: plusSur(lues.map((x) => x.texte)), variantes: [...new Set(lues.map((x) => x.texte))] }, valeurs, lues }
    })
    return { base: { ...entete, total, nbArticles, nbLignes, exact: false }, lignes, totalSur: voix !== suivante }
  })
}
const composer = ({ base: { nbLignes, ...base }, lignes }, choix) => {
  const choisies = lignes.map(({ ligne, valeurs, lues }, i) => {
    const { quantite, prix } = valeurs[choix[i]]
    const pesees = lues.map((x) => pesee({ ...x, prix }))
    return { ...ligne, quantite, prix, ...pesees.find((x) => x.kilo), ...(valeurs.length > 1 && { doute: true }) } // l'écran la montre à vérifier
  })
  return { ...base, ...(nbLignes && { nbLignes, nbArticles: compterArticles(choisies, nbLignes) }), lignes: choisies }
}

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
    if (justes.length) continue
    // Une erreur peut être lue plus souvent que le bon prix : on change une seule ligne, si une seule valeur lue convient.
    const corriges = r.lignes.flatMap(({ valeurs }, i) => valeurs.slice(1).map((_, v) => composer(r, r.lignes.map((_, j) => (j === i ? v + 1 : 0))))).filter((t) => controler(t).ok)
    if (corriges.length === 1) return corriges[0]
  }
  return null
}

// À défaut, le ticket le plus probable, à corriger à la main.
export const plusProbable = (lectures) => {
  const tickets = rassembler(lectures).filter((r) => r.lignes.length).map((r) => composer(r, r.lignes.map(() => 0)))
  return tickets.find((t) => controler(t).articles === t.nbArticles) ?? tickets[0] ?? lectures[0]
}
