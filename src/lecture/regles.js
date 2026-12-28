// Transforme le texte OCR d'un ticket (une chaîne par page) en ticket à contrôler.
const PRIX = String.raw`(-?\s?\d+[.,:]\s?\d{2})\d?` // un code TVA est parfois collé au prix : « 4.521 »
const FIN = String.raw`\s*[.,:;]?(?:\s+\S{1,2})?\s*[.,:;'‘’-]?$` // code TVA séparé, facultatif
const ARTICLE = new RegExp(`^(.*?\\S)\\s+${PRIX}${FIN}`)
// Le X des quantités est parfois lu %.
const QUANTITE = new RegExp(`^(\\d+)\\s*[xX%]\\s*${PRIX}\\s*[€eE]?\\s+${PRIX}${FIN}`)
// Ce qui change d'une enseigne à l'autre. nom : cherché dans l'en-tête. total : le prix est le dernier groupe.
// nombre : ligne du nombre d'articles, si elle n'est pas dans celle du total. carte : montant payé, une deuxième lecture du total.
// fin : ce qui suit les articles. net : total imprimé plus bas, après la TVA. article : quantité, nom, prix unitaire et montant sur une ligne.
const MODELES = [
  {
    enseigne: 'Leclerc',
    nom: /LECLERC/i,
    total: new RegExp(`^(?:\\S{1,2}\\s+)?Tota\\S\\s+(\\d+)\\s+articles?\\s+${PRIX}`, 'i'),
    carte: new RegExp(`^CB\\s+${PRIX}$`),
    caisse: /^Caisse\s+(?:Drive\s+)?(\d+-\d+)/im,
  },
  {
    enseigne: 'Auchan',
    nom: /AUCHAN/i,
    total: new RegExp(`^(?:\\S{1,2}\\s+)?Tota\\S\\s+${PRIX}`, 'i'),
    nombre: /^(\d+)\s+articles?$/i,
    fin: /^(TVA|Re[çc]u)\b/i,
    carte: new RegExp(`CARTE\\s+BANCAIRE\\s+${PRIX}$`, 'i'),
    caisse: /^Caisse\s*\S?\s+(\d+)\s+Ticket\s*\S?\s+(\d+)/im,
  },
  {
    enseigne: 'Marché Frais',
    nom: /(?:MARCH[EÉ]|[MW]A\S{3}E)\s+FRAIS/i, // encre usée : « WA20HE FRAIS »
    signature: /\bPU\s+TTC\b|Mt\.?\s?HT\s+Mt/i, // colonnes propres à cette caisse
    // Une photo coupée à gauche perd le code TVA, parfois la quantité : seuls le nom et les deux prix sont obligatoires.
    article: new RegExp(`^(?:(?:\\S{1,2}\\s+)?([\\dIlZ]*)\\s*[xX](?:\\s+|(?=[*+])))?(.*?\\S)\\s+${PRIX}[^\\d\\s]?\\s*\\S{0,2}\\s+${PRIX}${FIN}`),
    // Produit pesé : le nom, puis « NET 0,500 kg x 2,00 €/kg 1,00 € » et la tare « PT 0,004 kg ».
    pesee: new RegExp(`^(?:\\S{1,4}\\s+)?(\\d+)[.,]\\s?(\\d{3})\\s*[kK]\\S?\\s*[xX×%]\\s*${PRIX}\\s*\\S{0,5}\\s+${PRIX}${FIN}`),
    tare: /^\S{0,3}\s*(\d+[.,]\s?\d{3}\s*k\S?|0[.,]\s?00\d)$/i,
    nombre: /(?:LIG|GN)\S*\s+(\d+)\s+ART\S{0,2}CLES?/i, // propre à cette caisse : reconnaît aussi le modèle si le nom est illisible
    fin: /^\S{0,2}\s*\d+\s+LIG|^(\S{1,2}\s+)?\S?T?VA\s+\S*aux\b|Montant\s+[ée]lig|[ée]ligible|^(\S{1,3}\s+)?\d+[.,]\d+\s*%|^(\S{1,5}\s+)?HT\s+\d|^\S*\s*TR\s*:|(\d[.,]\s?\d{2}\D{1,4}){2}\d+[.,]\s?\d{2}\D*$|^NET\s+\S{2,4}\s+\d+[.,]\s?\d{2}\b/i,
    net: new RegExp(`^(?:NET\\s+\\S{2,4}|(?:\\S{1,3}\\s+)?TT\\S)\\s+${PRIX}`, 'i'),
    carte: new RegExp(`^(?:CB\\b.*?|(?:\\S{1,2}\\s+)?SSC)\\s+${PRIX}${FIN}`),
    tva: /(\d+[.,]\s?\d{2})\D{1,4}(\d+[.,]\s?\d{2})\D{1,4}(\d+[.,]\s?\d{2})\D*$/,
    caisse: /Ticket\s+vente\s+(\d+)/i,
  },
  {
    enseigne: 'Lidl',
    nom: /(?:^|[^A-Za-z])L[^\sA-Z]?DE?L(?![A-Za-z])|lidl/, // le logo est lu « LeDL », « L$DL »
    signature: /\bP.{0,2}U.{0,2}EUR\b/,
    ville: /(?:^|\s)[FP]R\S{5}\s?(\p{L}.+)$/u, // « FR60000VILLE », même avec le code postal illisible
    lire: lireLidl,
    fin: /\bNom\S{0,4}.?de\s+\S{5,7}\s*:|\bpayer\b|[ée]ligible|\bCarte\b/i,
    nbLignes: /\bNom\S{0,4}.?de\s+\S{5,7}\s*:?\s*(\d+)/i, // le nombre d'articles n'est pas imprimé
    net: new RegExp(`\\bpayer\\b.*?\\s${PRIX}$`, 'i'),
    carte: new RegExp(`\\bCarte\\b.*?\\s${PRIX}$`, 'i'),
    tva: /%\D{0,3}(\d+[.,]\s?\d{2})\D{1,4}(\d+[.,]\s?\d{2})\D{1,4}(\d+[.,]\s?\d{2})\D*$/,
    // Date, heure et numéro sont sous le code-barres.
    pied: true,
    date: /\b(\d{2})\.(\d{2})\.(\d{2})\s+\d{2}:\d{2}/,
    heure: /\b\d{2}\.\d{2}\.\d{2}\s+(\d{2}:\d{2})/,
    caisse: /\b(\d{6})\/\d{2}\/\d/,
  },
]
// « Article 1,10 4 4,40 A T » : prix unitaire, quantité, montant. Le montant, collé à ses codes, se lit mal (« 440AT ») :
// on compte prix × quantité, et le total du ticket tranche.
function lireLidl(l) {
  const remise = l.match(/(Rab\S{2,4}(?:\s+\d+\s?%)?|Prix en baisse|Remise|R[ée]duction)\D*?(\d+[.,]\s?\d{2})(?!.*\d)/i)
    ?? l.match(/^(.*?\S)\s+[-–—−]\s?(\d+[.,]\s?\d{2})\D*$/)
    ?? l.match(/^\D*?(\p{L}+\s+\d+\s?%)\s+(\d+[.,]\s?\d{2})\W*$/u) // « Rabals 20% 0,80 » : nom abîmé et signe perdu, mais ni quantité ni code TVA
  if (remise) return { texte: nettoyer(remise[1]), quantite: 1, prix: -cents(remise[2]) }
  const a = l.match(/^(.*?\p{L}{2}.*?%?)[^\p{L}\d]*?(\d{1,3}[.,]\s?\d{2})\d?(?:\s+(\d{1,2})[.,]?(?=\s|$))?(?:\s|$)/u)
  if (!a) return null
  // Le décor à gauche du ticket s'ajoute au nom : « “A Article ». Un nom commence par un mot ou par un nombre.
  const texte = a[1].replace(/^(?:(?!\p{Lu}[\p{Ll}.]|\p{Lu}{2})\S{1,4}\s+)*(?!\d+\s|\p{Lu}[\p{Ll}.]|\p{Lu}{2})\S{1,4}\s+(?=[\p{Lu}\d])/u, '').replace(/[^\p{L}\d.)%]+$/u, '')
  const [quantite, prix] = [+a[3] || 1, cents(a[2])]
  const montant = l.slice(a[0].length).replace(/[\s.,]/g, '') // « 440AT » vaut bien 4 × 1,10
  return { texte: nettoyer(texte), quantite, prix, ...(montant.startsWith(quantite * prix) && { sur: true }) }
}
// Sans nombre d'articles imprimé : la somme des quantités, si aucune ligne ne manque.
export const compterArticles = (lignes, nbLignes) => {
  const produits = lignes.filter((l) => l.prix >= 0)
  return produits.length === nbLignes ? produits.reduce((s, l) => s + l.quantite, 0) : null
}
// Si le total est illisible, on s'arrête quand même avant la partie paiement.
const PAIEMENT = /^(CB\b|CARTE\b|Bon d.achat|Bon imm[ée]diat|Reste [àa] payer|ESPECES\b|CHEQUE|TICKET RESTAURANT|DEBIT\b|MONTANT)/i
const MOIS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec']

const cents = (s) => Math.round(Number(s.replace(/\s/g, '').replace(/[,:]/, '.')) * 100)
const nettoyer = (s) => s.replace(/^\s*x\s+/, '').replace(/^[^\p{L}\d]+/u, '').replace(/\s*(\.{2,}|…)[\s.…]*$/, '').replace(/\s+[‘’'`|:-]$/, '').replace(/\s{2,}/g, ' ').trim() // « .. » : nom coupé par la caisse
const cle = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const sansAccent = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function lireDate(texte) {
  const s = sansAccent(texte)
  let j, m, a
  const lettres = s.match(/(\d{1,2})\s+([a-z]{3,9})\.?\s+(20\d{2})/)
  const chiffres = s.match(/\b(\d{2})\/(\d{2})\/(?:20)?(\d{2})\b/)
  if (lettres && MOIS.some((x) => lettres[2].startsWith(x))) {
    ;[j, m, a] = [+lettres[1], MOIS.findIndex((x) => lettres[2].startsWith(x)) + 1, +lettres[3]]
  } else if (chiffres) {
    ;[j, m, a] = [+chiffres[1], +chiffres[2], 2000 + +chiffres[3]]
  } else return ''
  const d = new Date(Date.UTC(a, m - 1, j)) // une date à venir est mal lue : 2076 pour 2026
  return d.getUTCMonth() === m - 1 && d.getUTCDate() === j && d - Date.now() < 864e5 ? d.toISOString().slice(0, 10) : ''
}

function lireEntete(lignes, toutes) {
  const i = lignes.findIndex((l) => /^Caisse\b|\bCaisse\s+\d+$|\bDescription\b|^T\s+\S{2}\s+D|\bP.{0,2}U.{0,2}EUR\b/i.test(l))
  const tete = lignes.slice(0, i < 0 ? 10 : i + 2)
  // En-tête illisible : le nom revient souvent en bas (site, carte de fidélité). Pas dans un article : « AUCHAN PUREE ».
  const nomme = (ou) => MODELES.find((m) => ou.some((l) => m.nom.test(l)))
  const modele = nomme(tete) ?? nomme(toutes.filter((l) => !ARTICLE.test(l)))
  const enseigne = modele?.enseigne ?? ''
  const infos = (modele?.pied ? toutes : tete).join('\n')
  const caisse = infos.match((modele ?? MODELES[0]).caisse)
  const noms = modele?.ville ? [] : tete.filter((l) => modele?.nom.test(l) && !/www|\.\s?fr\b/i.test(l) && !ARTICLE.test(l))
  // Le logo est lu « E.Leclerc (®) » : seul un reste avec un vrai mot est une ville.
  let ville = noms.map((l) => l.replace(new RegExp(`^.*?(?:${modele.nom.source})`, 'i'), '').replace(/E\.\s?LECLERC/gi, '').trim()).find((v) => /\p{L}{2}/u.test(v))
  if (modele?.ville) ville = tete.map((l) => l.match(modele.ville)?.[1].replace(/\./g, ' ').replace(/[^\p{L}]+$/u, '')).find(Boolean)
  ville ??= tete.map((l) => l.match(/(?:^|\s)(?!00)\d{5}\s+(\p{L}.+)$/u)?.[1]).find(Boolean) // un code postal, pas la fin d'un Siret : « 00020 - NAF »
  ville = (ville ?? '').toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  return {
    debut: i + 1,
    modele: modele ?? MODELES.find((m) => m.signature && toutes.some((l) => m.nombre?.test(l) || m.signature.test(l))), // sans nommer l'enseigne
    enseigne,
    ville, // lue même sans le nom du magasin : une autre lecture peut le donner
    magasin: modele ? [enseigne, ville, /^Caisse\s+Drive\b/im.test(tete.join('\n')) && 'Drive'].filter(Boolean).join(' ') : '',
    date: lireDate(modele?.date ? infos.match(modele.date)?.slice(1).join('/') ?? '' : infos),
    heure: infos.match(modele?.heure ?? /20\d{2}\s+(?:à\s+)?(\d{2}:\d{2})\b/)?.[1] ?? '',
    caisse: caisse?.slice(1).join('-') ?? '',
  }
}

function compter(texte, quantite, unitaire, montant) {
  // « 7x 1,49 2,98 » : le prix et le montant s'accordent sur 2, c'est la quantité qui est mal lue.
  if (unitaire > 0 && montant >= unitaire && montant % unitaire === 0) quantite = montant / unitaire
  // Le montant de la ligne fait foi si la division tombe juste.
  const prix = quantite && montant % quantite === 0 ? montant / quantite : unitaire
  return { texte, quantite, prix, ...(unitaire !== prix && { unitaire }) } // l'un des deux est mal lu : recouper tranchera
}

export function lireTicket(pages) {
  const textes = pages.map((p) => p.split('\n').map((l) => l.trim()))
  const { debut, modele = MODELES[0], ...entete } = lireEntete(textes[0] ?? [], textes.flat())
  const lignes = []
  const repetees = [] // lignes retirées car déjà vues juste avant le saut de page
  let total = null
  let nbArticles = null
  let rayon // absent des tickets de drive
  let attente = null // libellé dont la quantité et le prix sont sur la ligne suivante

  lecture: for (const [p, page] of textes.entries()) {
    let premiere = p > 0
    for (const l of p === 0 ? page.slice(debut) : page) {
      const t = modele.total && l.match(modele.total)
      if (t) {
        if (!modele.nombre) nbArticles = +t[1]
        total = cents(t.at(-1))
        break lecture
      }
      if (PAIEMENT.test(l) || (modele.fin?.test(l) && !modele.pesee?.test(l))) break lecture
      if (!l) continue
      if (/^(>>|»)/.test(l)) {
        attente = null
        rayon = nettoyer(l)
        continue
      }
      if (modele.lire) {
        const lue = modele.lire(l)
        if (lue) lignes.push(lue)
        continue
      }
      let ligne
      const complete = modele.article && l.match(modele.article)
      const pesee = modele.pesee && l.match(modele.pesee)
      if (modele.tare?.test(l)) continue
      const q = l.match(QUANTITE)
      const precedente = lignes.at(-1)
      if (complete) ligne = compter(nettoyer(complete[2]).replace(/^X(?=[^AEIOUY\s])/, ''), // l'étoile est parfois lue X
         +(complete[1] ?? '').replace(/[Il]/g, '1').replace(/Z/g, '2') || 1, cents(complete[3]), cents(complete[4]))
      else if (pesee && attente) {
        const texte = nettoyer(attente.replace(/^(\S[^\p{L}\d\s]?|\S{2}(?=\s+[x*+]))\s+(x(?=[A-Z\d]))?/u, '')) // « D *OIGNON », l'étoile parfois lue x
        ligne = { texte, quantite: 1, prix: cents(pesee[4]), poids: +(pesee[1] + pesee[2]), kilo: cents(pesee[3]) }
      } else if (q && attente) {
        ligne = compter(attente, +q[1], cents(q[2]), cents(q[3]))
      } else if (q && premiere && precedente && precedente.quantite * precedente.prix === cents(q[3])) {
        premiere = false // seule la ligne de quantité est répétée
        continue
      } else {
        const a = l.match(ARTICLE)
        if (!a) {
          attente = nettoyer(l)
          continue
        }
        ligne = { texte: nettoyer(a[1]), quantite: 1, prix: cents(a[2]) }
      }
      ligne.rayon = rayon
      attente = null
      if (premiere && precedente && cle(precedente.texte) === cle(ligne.texte)
        && precedente.quantite === ligne.quantite && precedente.prix === ligne.prix) {
        repetees.push({ apres: lignes.length, ligne })
      } else lignes.push(ligne)
      premiere = false
    }
  }

  // Vrai doublon d'achat de part et d'autre d'un saut de page : on le remet si le total le demande.
  const manque = total === null ? 0 : total - lignes.reduce((s, l) => s + l.quantite * l.prix, 0)
  const vraie = manque > 0 && repetees.find(({ ligne }) => ligne.quantite * ligne.prix === manque)
  if (vraie) lignes.splice(vraie.apres, 0, vraie.ligne)

  // Lus même sans la ligne du total : ils permettent de le retrouver.
  const chercher = (motif) => motif && textes.flat().map((l) => l.match(motif)).find(Boolean)?.[1]
  const paiement = chercher(modele.carte)
  // Hors taxe + TVA = montant payé : la ligne se vérifie toute seule. Une ligne par taux.
  const taux = modele.tva ? textes.flat().flatMap((l) => [l.match(modele.tva)?.slice(1).map(cents)]).map((t) => t?.sort((a, b) => b - a)).filter((t) => t && t[0] === t[1] + t[2]) : [] // du plus grand au plus petit : TTC, HT, TVA
  const parTva = taux.reduce((s, t) => s + t[0], 0)
  nbArticles ??= +chercher(modele.nombre) || null
  const net = chercher(modele.net)
  if (net) total = cents(net)
  total ??= parTva || null
  const nbLignes = +chercher(modele.nbLignes) || null
  if (nbLignes) nbArticles = compterArticles(lignes, nbLignes)
  return { ...entete, total, nbArticles, lignes, ...(nbLignes && { nbLignes }), ...(paiement && { paye: cents(paiement) }) }
}
