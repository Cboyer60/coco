// Rapproche un code-barres d'un produit des tickets, grâce à l'extrait d'Open Food Facts embarqué dans l'appli.

import { normaliser } from './db.js'

let texte // chargé au premier code inconnu, puis gardé
async function charger() {
  const r = await fetch('./produits.bin')
  if (!r.ok) throw new Error(`produits.bin : ${r.status}`)
  const brut = new Uint8Array(await r.arrayBuffer())
  const compresse = brut[0] === 0x1f && brut[1] === 0x8b // certains serveurs décompressent eux-mêmes
  texte = compresse
    ? await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    : new TextDecoder().decode(brut)
}

// Dans l'ordre des colonnes de produits.bin, pour 100 g ou 100 ml.
export const NUTRIMENTS = [['Énergie', 'kcal'], ['Matières grasses', 'g'], ['dont acides gras saturés', 'g'], ['Glucides', 'g'], ['dont sucres', 'g'], ['Fibres', 'g'], ['Protéines', 'g'], ['Sel', 'g']]

// Fiche { code, nom, marque, quantite, nutriscore, valeurs } du produit, ou null. Une valeur inconnue est vide.
export function trouverFiche(base, code) {
  const debut = base.startsWith(`${code}\t`) ? 0 : base.indexOf(`\n${code}\t`) + 1
  if (!debut && !base.startsWith(`${code}\t`)) return null
  const fin = base.indexOf('\n', debut)
  const [, nom, marque, quantite, nutriscore = '', ...valeurs] = base.slice(debut, fin < 0 ? undefined : fin).split('\t')
  return { code, nom, marque, quantite, nutriscore, valeurs }
}
export async function fiche(code) {
  if (!texte) await charger()
  return trouverFiche(texte, code)
}

// Noms et marques de toutes les fiches, pour réparer les mots mal lus.
export async function lexique() {
  if (!texte) await charger()
  const colonnes = texte.split('\n').map((l) => l.split('\t', 3))
  return { noms: colonnes.map((c) => c[1] ?? ''), marques: colonnes.map((c) => c[2] ?? '') }
}

const VIDES = new Set(['LES', 'DES', 'AUX', 'AVEC', 'SANS', 'POUR', 'SUR', 'BIO', 'PAR', 'THE'])
const mots = (s) => [...new Set(s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replaceAll('Œ', 'OE')
  .replace(/([A-Z])\1/g, '$1') // MOZARELLA et MOZZARELLA
  .split(/[^A-Z]+/).map((m) => (m.length > 4 ? m.replace(/[SX]$/, '') : m)).filter((m) => m.length > 2 && !VIDES.has(m)))]
// Les tickets coupent la fin des mots (VOLAIL pour VOLAILLE) ; les fiches, non.
const proches = (ticket, fiche) => ticket === fiche || (ticket.length > 3 && fiche.startsWith(ticket)) || (fiche.length > 4 && ticket.startsWith(fiche))

const UNITES = { KG: ['g', 1000], G: ['g', 1], GR: ['g', 1], L: ['ml', 1000], CL: ['ml', 10], ML: ['ml', 1] }
const quantites = (s) => [...s.toUpperCase().replace(/(\d),(\d)/g, '$1.$2').replace(/(\d)L(\d)/g, '$1.$2L').matchAll(/(\d+(?:\.\d+)?)\s*(KG|GR|G|CL|ML|L)\b/g)]
  .map(([, n, u]) => `${Math.round(n * UNITES[u][1])}${UNITES[u][0]}`)

const PART_MIN = 0.45 // part du nom du ticket, ou de la fiche, à retrouver ; en dessous, les propositions sont absurdes

// Produits des tickets qui ressemblent le plus à la fiche, du plus au moins probable.
export function suggerer(f, produits, max = 3) {
  const noms = produits.map((p) => mots(p.nom))
  const marque = mots(f.marque)
  const cherches = [...new Set([...mots(f.nom), ...marque])]
  const taille = quantites(f.quantite)
  // Un mot rare dans les tickets (HEPAR) compte plus qu'un mot courant (BLANC).
  const poids = (m) => Math.log(1 + noms.length / (1 + noms.filter((n) => n.includes(m)).length))
  return produits
    .map((produit, i) => {
      const communs = noms[i].filter((m) => cherches.some((c) => proches(m, c)))
      // La marque distingue mieux que le reste : HEPAR plutôt que EAU MINERALE.
      const somme = (l) => l.reduce((t, m) => t + poids(m) * (marque.some((c) => proches(m, c)) ? 1.5 : 1), 0)
      // Une fiche courte (Cristaline) peut être entière dans un nom de ticket plus long (EAU SOURCE CRISTALINE).
      const trouves = cherches.filter((c) => noms[i].some((m) => proches(m, c)))
      const part = somme(communs) / (somme(noms[i]) || 1)
      const assez = Math.max(part, somme(trouves) / (somme(cherches) || 1)) >= PART_MIN
      const memeTaille = quantites(produit.nom).some((q) => taille.includes(q))
      return { produit, note: assez ? somme(communs) * (0.5 + part) + (memeTaille ? 1.5 : 0) : 0 }
    })
    .filter((x) => x.note > 0)
    .sort((a, b) => b.note - a.note)
    .slice(0, max)
    .map((x) => x.produit)
}

// Nom lisible tiré de la fiche : « Carottes Notre Jardin 265 g ».
export function nomLisible({ nom, marque, quantite }) {
  const taille = quantite.replace(/\s*\(.*/, '') // « 400 g (265 g égoutté) »
  const contient = (s) => normaliser(nom).includes(normaliser(s))
  const propre = marque.split(', ').find((m) => m && normaliser(m) !== 'MARQUEREPERE') ?? ''
  return [nom, !contient(propre) && propre, !contient(taille) && taille].filter(Boolean).join(' ')
}
