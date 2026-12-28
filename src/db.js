import { lireCode } from './code.js'
import Dexie from 'dexie'
import { controler, lotDe, pesee } from './controle.js'
import { distance } from './lecture/recouper.js'
import { compterMots, reparer } from './mots.js'
import { occasionnel, QUOTIDIENS, rayonDe } from './rayons.js'

export const db = new Dexie('tickets')
db.version(1).stores({
  tickets: '++id, &cle, date',
  lignes: '++id, ticketId, produitId',
  produits: '++id, cle',
  correspondances: 'cle, produitId', // enseigne + texte lu → produit
  liste: '++id, produitId',
})
db.version(2).stores({ magasins: 'nom' }) // couleur, cache : absent de la liste de courses
const TABLES = db.tables.map((t) => t.name)

// L'OCR confond 0 et O : on les assimile.
export const normaliser = (s) =>
  s.normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').replaceAll('0', 'O')

const cleTicket = (t) => [t.date, t.caisse || normaliser(t.magasin), t.total].join('|')
const cleLu = (t, l) => `${t.enseigne}|${normaliser(l.lu)}`

// Sans le magasin, parfois mal lu sur une photo. Même caisse à la même minute : même ticket, avec une date mal lue.
export const dejaImporte = async (t) =>
  (await db.tickets.filter((x) => (x.date === t.date || (t.caisse && t.heure && x.caisse === t.caisse && x.heure === t.heure)) && x.total === t.total && x.nbArticles === t.nbArticles).count()) > 0

// Même texte à une lettre près sur seize (« PIEHONTAISE »). Jamais un chiffre : 100G et 400G sont deux produits.
function presque(a, b) {
  if (a.length !== b.length) return false
  const ecarts = [...a].flatMap((x, i) => (x === b[i] ? [] : [x + b[i]]))
  return ecarts.length <= a.length / 16 && !ecarts.some((e) => /[\dO]/.test(e)) // O : normaliser y range aussi les zéros
}

// Nom trop abîmé pour être reconnu d'office : le produit déjà acheté qui lui ressemble le plus, s'il est seul en tête. À valider à l'écran.
// Un poids ou une contenance doit se retrouver tel quel : 100G et 400G sont deux produits.
// cles : toutes les lectures du nom, l'une peut être meilleure que celle affichée.
function ressemblant(cles, modeles) {
  const notes = new Map()
  for (const x of modeles) {
    const nombres = x.cle.match(/[\dO]*\d[\dO]*/g) ?? []
    const possibles = cles.filter((cle) => nombres.every((n) => cle.includes(n)))
    const longueur = x.cle.length - x.cle.indexOf('|') - 1
    const d = Math.min(...possibles.map((cle) => distance(x.cle, cle)))
    if (longueur >= 6 && d <= longueur * 0.3) notes.set(x.produitId, Math.min(d, notes.get(x.produitId) ?? d))
  }
  const [premier, second] = [...notes].sort((a, b) => a[1] - b[1])
  return premier && premier[1] !== second?.[1] ? premier[0] : null
}

// Prépare un ticket lu : garde le texte de l'OCR et propose le nom déjà connu ou, avec un lexique, ses mots réparés.
export async function nommer(t, lexique) {
  const connues = t.exact ? [] : await db.correspondances.where('cle').startsWith(`${t.enseigne}|`).toArray()
  // Un premier ticket mal lu laisse un texte abîmé : le nom corrigé depuis est un meilleur modèle.
  const corriges = (await db.produits.bulkGet([...new Set(connues.map((x) => x.produitId))])).filter(Boolean)
  const modeles = [...connues, ...corriges.map((p) => ({ cle: cleLu(t, { lu: p.nom }), produitId: p.id }))]
  const dico = lexique && compterMots(lexique.noms, (await db.produits.toArray()).map((p) => p.nom), lexique.marques)
  const lignes = await Promise.all(t.lignes.map(async ({ variantes = [], ...l }) => {
    if (l.prix < 0) return { ...l, lu: l.texte } // une remise n'est pas un produit : rien à reconnaître
    const cle = cleLu(t, { lu: l.texte })
    let c = await db.correspondances.get(cle)
    if (!c) {
      const proches = connues.filter((x) => presque(x.cle, cle))
      if (new Set(proches.map((x) => x.produitId)).size === 1) c = proches[0]
    }
    const proche = !c && ressemblant([cle, ...variantes.map((lu) => cleLu(t, { lu }))], modeles)
    const propose = (proche && (await db.produits.get(proche))?.nom) || (!c && dico && reparer([l.texte, ...variantes], dico))
    return { ...l, ...(propose && { propose }), lu: l.texte, texte: (c && (await db.produits.get(c.produitId))?.nom) || l.texte }
  }))
  // « Leclerc Chamely » : un magasin déjà connu, à une lettre près.
  // Un magasin renommé garde son nom lu : les tickets suivants prennent le nouveau. Pas « Leclerc » seul, qui peut être n'importe quelle ville.
  const nomsConnus = (await db.tickets.orderBy('id').reverse().toArray()).flatMap((x) => [x.magasin, x.magasinLu].filter(Boolean).map((m) => ({ cle: normaliser(m), nom: x.magasin })))
    .filter((m) => m.cle !== normaliser(t.enseigne))
  const lu = normaliser(t.magasin)
  const magasin = (nomsConnus.find((m) => m.cle === lu) ?? nomsConnus.find((m) => !t.exact && presque(`MAGASIN|${m.cle}`, `MAGASIN|${lu}`)))?.nom ?? t.magasin
  return { ...t, magasin, lignes }
}

async function produitDe(ticket, ligne) {
  const nom = ligne.texte.trim()
  const parNom = await db.produits.where('cle').equals(normaliser(nom)).first()
  const lien = ligne.lu && (await db.correspondances.get(cleLu(ticket, ligne)))
  let id = parNom?.id
  if (!id && lien) {
    id = lien.produitId
    await db.produits.update(id, { nom, cle: normaliser(nom) }) // nom corrigé
  }
  id ??= await db.produits.add({ nom, cle: normaliser(nom) })
  if (ligne.lu) await db.correspondances.put({ cle: cleLu(ticket, ligne), produitId: id })
  return id
}

export async function enregistrerTicket(t) {
  if (!controler(t).ok) throw new Error('Le ticket ne correspond pas à son total.')
  return db.transaction('rw', db.tickets, db.lignes, db.produits, db.correspondances, async () => {
    if (await dejaImporte(t)) throw new Error('Ce ticket est déjà enregistré.')
    const { enseigne, magasin, date, heure, caisse, total, nbArticles } = t
    const ticketId = await db.tickets.add({ cle: cleTicket(t), enseigne, magasin: magasin.trim(), date, heure, caisse, total, nbArticles })
    for (const l of t.lignes) {
      const produitId = l.prix < 0 ? null : await produitDe(t, l) // une remise n'est pas un produit
      await db.lignes.add({ ticketId, produitId, lu: l.lu ?? '', rayon: l.rayon ?? '', quantite: l.quantite, prix: l.prix, ...pesee(l) })
    }
    return ticketId
  })
}

export const supprimerTicket = (id) =>
  db.transaction('rw', db.tickets, db.lignes, async () => {
    await db.lignes.where('ticketId').equals(id).delete()
    await db.tickets.delete(id)
  })

// Articles d'un ticket, dans l'ordre imprimé, sous leur nom actuel. Une remise n'a pas de produit.
export async function lignesDe(ticketId) {
  const lignes = await db.lignes.where('ticketId').equals(ticketId).sortBy('id')
  const produits = await db.produits.bulkGet(lignes.map((l) => l.produitId ?? -1))
  return lignes.map((l, i) => ({ ...l, nom: produits[i]?.nom ?? (l.lu || 'Remise') }))
}

// Produits achetés ou vus en rayon, avec leurs achats du plus récent au plus ancien.
// dernier : le prix de référence, celui du dernier achat, sinon le dernier vu en rayon. lot : unités comprises dans ce prix.
export async function produitsConnus() {
  const [tickets, lignes, produits] = await Promise.all([db.tickets.toArray(), db.lignes.toArray(), db.produits.toArray()])
  const parTicket = new Map(tickets.map((t) => [t.id, t]))
  const parProduit = new Map(produits.map((p) => [p.id, { ...p, achats: [] }]))
  for (const l of lignes) {
    const { date, heure, magasin } = parTicket.get(l.ticketId)
    parProduit.get(l.produitId)?.achats.push({ ticketId: l.ticketId, date, heure, magasin, lu: l.lu, rayon: l.rayon, quantite: l.quantite, prix: l.kilo ?? l.prix, ...(l.kilo && { montant: l.prix }) })
  }
  // Produit pesé : on suit son prix au kilo, le montant dépend du poids. Un achat sans poids lu ne se compare pas aux autres.
  for (const p of parProduit.values()) {
    p.parKilo = p.achats.some((a) => a.montant)
    if (p.parKilo) p.achats = p.achats.filter((a) => a.montant)
  }
  return [...parProduit.values()]
    .filter((p) => p.achats.length || p.releves?.length)
    .map((p) => ({ ...p, achats: p.achats.sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure)) }))
    .map((p) => ({ ...p, ticket: p.achats[0]?.lu || p.nom, dernier: p.achats[0] ?? tousLesPrix(p)[0] }))
    .map((p) => ({ ...p, lot: p.parKilo ? 1 : p.lot ?? lotDe(`${p.ticket} ${p.nom}`) })) // nom imprimé, gardé même si le produit est renommé
    // Les règles de rayon connaissent les abréviations des tickets ; le nom corrigé rattrape une photo mal lue.
    .map((p) => ({ ...p, ...rayonDe(`${p.ticket} ${p.nom}`, p.achats.find((a) => a.rayon)?.rayon, p.rayon) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
}

// Deux prix sur un même ticket : article au poids (steaks…), la comparaison n'a pas de sens.
const auPoids = ({ achats }) => achats.some((a) => achats.some((b) => a.ticketId === b.ticketId && a.prix !== b.prix))

// Dernier vrai changement de prix dans un même magasin, même si le produit a été racheté au même prix depuis.
export function ecartPrix({ achats }) {
  if (auPoids({ achats })) return null
  const changements = [...new Set(achats.map((a) => a.magasin))].flatMap((magasin) => {
    const ici = achats.filter((a) => a.magasin === magasin) // du plus récent au plus ancien
    const i = ici.findIndex((a) => a.prix !== ici[0].prix)
    return i < 0 ? [] : [{ dernier: ici[i - 1], precedent: ici[i], ecart: ici[0].prix - ici[i].prix }]
  })
  return changements.sort((a, b) => b.dernier.date.localeCompare(a.dernier.date))[0] ?? null
}

// Prix vu en rayon, sans achat. Rangés sur le produit ; un seul par magasin et par jour, le dernier remplace.
// Tous les prix d'un produit sont ceux du lot, pour se comparer. seul : le prix vu est celui d'une unité, gardé dans unite.
export const noterReleve = (id, { date, magasin, prix, lot = 1, seul = false }) =>
  db.transaction('rw', db.produits, async () => {
    if (!magasin.trim() || !Number.isInteger(prix) || prix <= 0) throw new Error('Il manque le prix ou le magasin.')
    const releve = { date, magasin: magasin.trim(), prix: seul ? prix * lot : prix, ...(seul && { unite: prix }) }
    const { releves = [] } = await db.produits.get(id)
    await db.produits.update(id, { ...(seul && { lot }), releves: [releve, ...releves.filter((r) => !memeReleve(r, releve))] })
  })
// Produit jamais acheté : créé avec son code-barres et son premier prix vu en rayon.
export const noterNouveau = (nom, code, releve) =>
  db.transaction('rw', db.produits, async () => {
    const cle = normaliser(nom)
    if (!cle) throw new Error('Il manque le nom.')
    const id = (await db.produits.where('cle').equals(cle).first())?.id ?? (await db.produits.add({ nom: nom.trim(), cle }))
    await relierCode(id, code)
    await fixerLot(id, releve.lot)
    await noterReleve(id, releve)
  })
export const fixerLot = (id, lot) =>
  db.produits.where('id').equals(id).modify((p) => {
    p.lot = lot
    for (const r of p.releves ?? []) if (r.unite) r.prix = r.unite * lot
  })
export const retirerReleve = (id, releve) =>
  db.produits.where('id').equals(id).modify((p) => { p.releves = p.releves.filter((r) => !memeReleve(r, releve)) })
const memeReleve = (a, b) => a.date === b.date && a.magasin === b.magasin

// Achats et prix vus en rayon, du plus récent au plus ancien.
export const tousLesPrix = ({ achats, releves = [] }) =>
  [...releves.map((r) => ({ ...r, vu: true })), ...achats].sort((a, b) => b.date.localeCompare(a.date))

// Prix le plus bas des 30 derniers jours, ou de tout l'historique s'il n'y en a pas (recent: false).
// À prix égal, le plus récent : la liste est déjà triée.
export function meilleurPrix(prix, aujourdhui = new Date()) {
  const debut = new Date(aujourdhui)
  debut.setDate(debut.getDate() - 30)
  const recents = prix.filter((a) => a.date >= debut.toLocaleDateString('sv')) // sv : AAAA-MM-JJ
  const achat = (recents.length ? recents : prix).reduce((m, a) => (a.prix < m.prix ? a : m))
  return { achat, recent: recents.length > 0 }
}

// Dernier prix connu dans chaque magasin, du moins cher au plus cher.
export function parMagasin(produit) {
  const derniers = new Map()
  for (const x of tousLesPrix(produit)) if (!derniers.has(x.magasin)) derniers.set(x.magasin, x)
  return [...derniers.values()].sort((a, b) => a.prix - b.prix)
}

// Ce que coûtera le produit dans ce magasin, sinon au dernier prix connu (ailleurs : le magasin de ce prix).
// mieux : un autre magasin où il était moins cher ces 90 derniers jours ; plus vieux, le prix a sans doute bougé.
// caches : magasins où l'utilisateur ne va pas, jamais proposés.
export function prixChez(p, magasin, caches = [], aujourdhui = new Date()) {
  const prix = parMagasin(p)
  const ici = prix.find((a) => a.magasin === magasin)
  const a = ici ?? p.dernier
  const debut = new Date(aujourdhui - 90 * 864e5).toLocaleDateString('sv')
  const [mieux] = prix.filter((x) => x.date >= debut && !caches.includes(x.magasin))
  return {
    paye: a.montant ?? (p.parKilo ? p.dernier.montant : null) ?? a.prix, // un produit pesé : ce qu'il a coûté, pas son prix au kilo
    ailleurs: magasin && !ici ? a.magasin : '',
    prix: a.prix,
    mieux: !auPoids(p) && mieux?.magasin !== a.magasin && mieux?.prix < a.prix ? mieux : null,
  }
}

// Liste où ranger un article ajouté sans magasin choisi : le moins cher ces 90 derniers jours. Vide : on ne sait pas.
// Un article au poids ne se compare pas : là où on l'a pris en dernier.
export function ouAcheter(p, caches = [], aujourdhui = new Date()) {
  const debut = new Date(aujourdhui - 90 * 864e5).toLocaleDateString('sv')
  const recents = parMagasin(p).filter((x) => x.date >= debut)
  if (auPoids(p)) recents.sort((a, b) => b.date.localeCompare(a.date))
  const choix = recents.find((x) => !caches.includes(x.magasin))
  // Jamais acheté là, seulement vu en rayon, et on connaît moins cher (magasin caché) : ne pas y envoyer.
  if (!choix || (choix.prix > recents[0].prix && !p.achats.some((a) => a.magasin === choix.magasin))) return ''
  return choix.magasin
}

// Prendre dans un autre magasin des articles prévus ici. connus : ceux dont on y connaît un prix de moins de 90 jours.
// ecart : ce que ça coûte en plus (négatif : en moins), null s'il manque un prix ici.
export function transfert(articles, de, vers, aujourdhui = new Date()) {
  const debut = new Date(aujourdhui - 90 * 864e5).toLocaleDateString('sv')
  const connus = []
  let ecart = 0
  for (const x of articles) {
    const la = x.p && !auPoids(x.p) && parMagasin(x.p).find((a) => a.magasin === vers && a.date >= debut)
    if (!la) continue
    connus.push(x)
    const ici = prixChez(x.p, de, [], aujourdhui)
    // Un produit pesé : le même poids, à l'autre prix au kilo.
    ecart = ici.ailleurs || ecart === null ? null : ecart + Math.round(ici.paye * x.quantite * (la.prix / ici.prix - 1))
  }
  return { connus, ecart }
}

// Une hausse ou une baisse se mesure dans un même magasin. Entre deux magasins, c'est un écart, pas une évolution.
export function mouvements(produits) {
  const changes = produits.map((produit) => ({ produit, ...ecartPrix(produit) })).filter((m) => m.ecart)
  const part = (m) => Math.abs(m.ecart) / m.precedent.prix
  const tries = changes.sort((a, b) => b.dernier.date.localeCompare(a.dernier.date) || part(b) - part(a))
  const ecarts = produits
    .filter((p) => !auPoids(p))
    .map((produit) => ({ produit, magasins: parMagasin(produit) }))
    .map((m) => ({ ...m, ecart: m.magasins.at(-1).prix - m.magasins[0].prix }))
    .filter((m) => m.ecart > 0)
    .sort((a, b) => b.ecart - a.ecart)
  return { hausses: tries.filter((m) => m.ecart > 0), baisses: tries.filter((m) => m.ecart < 0), ecarts }
}

const NOMS_COULEURS = ['vert', 'bleu', 'rouge', 'orange', 'violet', 'rose', 'turquoise', 'gris']
// Magasins des tickets, des prix vus en rayon, de la liste, ou ajoutés à la main, par ordre alphabétique : [{ nom, tickets, utilise, couleur, cache }].
// Un magasin rencontré pour la première fois reçoit une couleur encore libre, et la garde.
export const magasinsConnus = () =>
  db.transaction('rw', db.tickets, db.produits, db.liste, db.magasins, async () => {
    const [tickets, produits, liste, regles] = await Promise.all([db.tickets, db.produits, db.liste, db.magasins].map((t) => t.toArray()))
    const compte = new Map([...produits.flatMap((p) => p.releves ?? []), ...liste].filter((x) => x.magasin).map((x) => [x.magasin, 0]))
    for (const t of tickets) compte.set(t.magasin, (compte.get(t.magasin) ?? 0) + 1)
    const reglages = new Map(regles.map((r) => [r.nom, r]))
    for (const nom of new Set([...compte.keys(), ...reglages.keys()])) {
      if (reglages.get(nom)?.couleur) continue
      const prises = [...reglages.values()].map((r) => r.couleur)
      const couleur = NOMS_COULEURS.find((c) => !prises.includes(c)) ?? NOMS_COULEURS[reglages.size % NOMS_COULEURS.length]
      reglages.set(nom, { cache: false, ...reglages.get(nom), nom, couleur })
      await db.magasins.put(reglages.get(nom))
    }
    return [...reglages.values()].map((r) => ({ ...r, tickets: compte.get(r.nom) ?? 0, utilise: compte.has(r.nom) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  })
export const reglerMagasin = (nom, modif) =>
  db.transaction('rw', db.magasins, async () => db.magasins.put({ cache: false, ...(await db.magasins.get(nom)), nom, ...modif }))
export const retirerMagasin = (nom) => db.magasins.delete(nom)
// Vers un nom déjà pris, les deux magasins n'en font plus qu'un.
export const renommerMagasin = (ancien, saisi) =>
  db.transaction('rw', db.tickets, db.produits, db.liste, db.magasins, async () => {
    const nom = saisi.trim()
    if (!nom) throw new Error('Il manque le nom du magasin.')
    await db.tickets.filter((t) => t.magasin === ancien).modify((t) => {
      t.magasinLu ??= ancien
      t.magasin = nom
    })
    const reglage = await db.magasins.get(ancien)
    if (nom !== ancien && reglage) {
      if (!(await db.magasins.get(nom))) await db.magasins.put({ ...reglage, nom })
      await db.magasins.delete(ancien)
    }
    await db.liste.filter((x) => x.magasin === ancien).modify({ magasin: nom })
    await db.produits.filter((p) => p.releves?.some((r) => r.magasin === ancien)).modify((p) => {
      const releves = p.releves.map((r) => (r.magasin === ancien ? { ...r, magasin: nom } : r))
      p.releves = releves.filter((r, i) => releves.findIndex((x) => memeReleve(x, r)) === i) // un seul par magasin et par jour
    })
  })

// Produits du quotidien : achetés le plus souvent en magasin, une commande Drive ne dit pas ce qu'on prend en rayon.
// Un achat de fête ou d'équipement attend d'être revenu sur 3 mois différents. Celui qui n'achète qu'au Drive garde tous ses produits.
// magasin : seulement ce qu'on achète là, s'il a déjà un ticket. Sinon, comme sans magasin.
export const achetesA = (produits, magasin) => produits.filter((p) => p.achats.some((a) => a.magasin === magasin))
export function achetesSouvent(produits, magasin) {
  const ici = (a) => a.magasin === magasin
  const enMagasin = (a) => !/\bdrive\b/i.test(a.magasin)
  const garder = [ici, enMagasin].find((f) => produits.some((p) => p.achats.some(f))) ?? (() => true)
  const compter = (achats, champ) => new Set(achats.map(champ)).size
  const rangs = new Map()
  return produits
    .map((p) => ({ p, achats: p.achats.filter(garder) }))
    .filter(({ p, achats }) => achats.length && (!occasionnel(p) || compter(achats, (a) => a.date.slice(0, 7)) >= 3))
    .map((x) => ({ ...x, fois: compter(x.achats, (a) => a.ticketId), tous: compter(x.p.achats, (a) => a.ticketId) }))
    .sort((a, b) => b.fois - a.fois || b.tous - a.tous || b.achats[0].date.localeCompare(a.achats[0].date))
    // À égalité, un produit de chaque rayon à tour de rôle, sinon un seul rayon remplit l'écran.
    .map((x) => {
      const cle = `${x.fois}|${x.p.rayon}`
      rangs.set(cle, (rangs.get(cle) ?? 0) + 1)
      return { ...x, rang: rangs.get(cle) }
    })
    .sort((a, b) => b.fois - a.fois || QUOTIDIENS.has(b.p.rayon) - QUOTIDIENS.has(a.p.rayon) || a.rang - b.rang)
    .map((x) => x.p)
}

// « Ma liste habituelle » : acheté au moins 2 jours différents ces 90 derniers jours, Drive compris, avec la quantité habituelle.
// Une liste par magasin : seulement ce qu'on a déjà pris là. Quantité : la médiane par jour d'achat, pour ignorer un gros achat isolé.
export function listeHabituelle(produits, magasin, aujourdhui = new Date()) {
  const debut = new Date(aujourdhui - 90 * 864e5).toLocaleDateString('sv')
  return achetesA(produits, magasin).flatMap((p) => {
    const parJour = new Map()
    for (const a of p.achats) if (a.date >= debut) parJour.set(a.date, (parJour.get(a.date) ?? 0) + a.quantite)
    if (parJour.size < 2 || (occasionnel(p) && new Set(p.achats.map((a) => a.date.slice(0, 7))).size < 3)) return []
    const q = [...parJour.values()].sort((a, b) => a - b)
    return [{ p, quantite: q[(q.length - 1) >> 1] }]
  })
}

export const renommer = (id, nom) => db.produits.update(id, { nom: nom.trim(), cle: normaliser(nom) })

export const classer = (id, rayon) => db.produits.update(id, { rayon })

// Un produit peut porter plusieurs codes-barres (lot, bouteille seule) ; un code désigne un seul produit.
export const codesDe = (p) => [p.code, ...(p.codes ?? [])].filter(Boolean)
const avecCodes = ([code = '', ...codes]) => ({ code, codes })

export const detacherCode = (code) =>
  db.produits.filter((p) => codesDe(p).includes(code)).modify((p) => Object.assign(p, avecCodes(codesDe(p).filter((c) => c !== code))))

export const relierCode = (id, code) =>
  db.transaction('rw', db.produits, async () => {
    await detacherCode(code)
    await db.produits.update(id, avecCodes([code, ...codesDe(await db.produits.get(id))]))
  })

// Les tickets impriment tout en majuscules : un nom sans minuscule n'a pas encore été rendu lisible.
export const nomBrut = (nom) => nom === nom.toUpperCase()

// Fichier { application: 'tickets', correspondances: { nom du ticket: [codes] }, noms: { nom du ticket: nom lisible } }.
// Ce que l'utilisateur a déjà relié ou renommé est gardé.
export async function importerCorrespondances(json) {
  let codes, noms
  try {
    const s = JSON.parse(json)
    if (s.application === 'tickets') ({ correspondances: codes, noms = {} } = s)
  } catch {
    codes = null
  }
  const valide = codes && noms && Object.values(codes).every(Array.isArray) && Object.values(noms).every((n) => typeof n === 'string' && n.trim())
  if (!valide) throw new Error("Ce fichier n'est pas une liste de correspondances.")
  return db.transaction('rw', db.produits, db.correspondances, async () => {
    const produits = await db.produits.toArray()
    const parCle = new Map(produits.map((p) => [p.cle, p]))
    const parId = new Map(produits.map((p) => [p.id, p]))
    // Un produit renommé se retrouve par le texte lu sur ses tickets.
    const parTicket = new Map((await db.correspondances.toArray()).map((c) => [c.cle.split('|').at(-1), parId.get(c.produitId)]))
    const pris = new Set(produits.flatMap(codesDe))
    let relies = 0
    let renommes = 0
    for (const nom of new Set([...Object.keys(codes), ...Object.keys(noms)])) {
      const p = parCle.get(normaliser(nom)) ?? parTicket.get(normaliser(nom))
      if (!p) continue
      const nouveaux = [...new Set((codes[nom] ?? []).map(lireCode))].filter((c) => c && !pris.has(c))
      if (nouveaux.length) {
        await db.produits.update(p.id, avecCodes([...codesDe(p), ...nouveaux]))
        nouveaux.forEach((c) => pris.add(c))
        relies++
      }
      const lisible = noms[nom]?.trim()
      // Deux produits du même nom verraient leurs prix se mélanger au ticket suivant.
      const libre = lisible && [undefined, p].includes(parCle.get(normaliser(lisible)))
      if (libre && nomBrut(p.nom) && p.nom !== lisible) {
        await renommer(p.id, lisible)
        parCle.set(normaliser(lisible), p)
        p.nom = lisible
        renommes++
      }
    }
    return { relies, renommes }
  })
}

export const fusionner = (source, cible) =>
  db.transaction('rw', db.lignes, db.correspondances, db.liste, db.produits, async () => {
    if (source === cible) return
    for (const t of [db.lignes, db.correspondances, db.liste])
      await t.where('produitId').equals(source).modify({ produitId: cible })
    const [s, c] = await db.produits.bulkGet([source, cible])
    if (s) await db.produits.update(cible, avecCodes([...codesDe(c), ...codesDe(s)]))
    if (s?.rayon && !c.rayon) await db.produits.update(cible, { rayon: s.rayon })
    if (s?.lot && !c.lot) await db.produits.update(cible, { lot: s.lot })
    if (s?.releves) await db.produits.update(cible, { releves: [...(c.releves ?? []), ...s.releves] })
    await db.produits.delete(source)
  })

export const exporter = () =>
  db.transaction('r', db.tables, async () => {
    const donnees = {}
    for (const t of TABLES) donnees[t] = await db.table(t).toArray()
    return { application: 'tickets', version: 1, donnees }
  })

// Remplace tout. En cas d'erreur, la transaction est annulée et les données présentes sont gardées.
export async function restaurer(json) {
  let s
  try {
    s = JSON.parse(json)
  } catch {
    s = null
  }
  const d = s?.donnees && { magasins: [], ...s.donnees } // absents des sauvegardes d'avant la 0.21
  let valide = s?.application === 'tickets' && s.version === 1 && TABLES.every((t) => Array.isArray(d?.[t]))
  if (valide) {
    const tickets = new Set(d.tickets.map((x) => x?.id))
    const produits = new Set(d.produits.map((x) => x?.id))
    valide = d.tickets.every((t) => typeof t?.date === 'string' && typeof t.magasin === 'string')
      && d.magasins.every((m) => m?.nom && typeof m.nom === 'string' && NOMS_COULEURS.includes(m.couleur))
      && d.produits.every((p) => typeof p?.nom === 'string' && (p.codes === undefined || Array.isArray(p.codes)) && (p.lot === undefined || (Number.isInteger(p.lot) && p.lot > 0)) && (p.releves === undefined || (Array.isArray(p.releves)
        && p.releves.every((r) => typeof r?.date === 'string' && typeof r.magasin === 'string' && Number.isInteger(r.prix)))))
      && d.lignes.every((l) => tickets.has(l?.ticketId) && (l.produitId === null || produits.has(l.produitId))
        && Number.isInteger(l.prix) && Number.isInteger(l.quantite) && (l.kilo === undefined || (Number.isInteger(l.kilo) && l.poids > 0)))
  }
  if (!valide) throw new Error("Ce fichier n'est pas une sauvegarde valide.")
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(d[t])
    }
  })
}
