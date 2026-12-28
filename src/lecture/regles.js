// Transforme le texte OCR d'un ticket Leclerc (une chaîne par page) en ticket à contrôler.
const PRIX = String.raw`(-?\s?\d+[.,:]\s?\d{2})\d?` // un code TVA est parfois collé au prix : « 4.521 »
const FIN = String.raw`\s*[.,:;]?(?:\s+\S{1,2})?\s*[.,:;]?$` // code TVA séparé, facultatif
const ARTICLE = new RegExp(`^(.*?\\S)\\s+${PRIX}${FIN}`)
// Le X des quantités est parfois lu %.
const QUANTITE = new RegExp(`^(\\d+)\\s*[xX%]\\s*${PRIX}\\s*[€eE]?\\s+${PRIX}${FIN}`)
const TOTAL = new RegExp(`^(?:\\S{1,2}\\s+)?Tota\\S\\s+(\\d+)\\s+articles?\\s+${PRIX}`, 'i')
const CARTE = new RegExp(`^CB\\s+${PRIX}$`)
// Si le total est illisible, on s'arrête quand même avant la partie paiement.
const PAIEMENT = /^(CB\b|CARTE\b|Bon d.achat|Bon imm[ée]diat|Reste [àa] payer|ESPECES\b|CHEQUE|TICKET RESTAURANT|DEBIT\b|MONTANT)/i
const MOIS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec']

const cents = (s) => Math.round(Number(s.replace(/\s/g, '').replace(/[,:]/, '.')) * 100)
const nettoyer = (s) => s.replace(/^\s*x\s+/, '').replace(/^[^\p{L}\d]+/u, '').replace(/\s{2,}/g, ' ').trim()
const cle = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const sansAccent = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function lireDate(texte) {
  const s = sansAccent(texte)
  let j, m, a
  const lettres = s.match(/(\d{1,2})\s+([a-z]{3,9})\.?\s+(20\d{2})/)
  const chiffres = s.match(/\b(\d{2})\/(\d{2})\/(\d{2})\b/)
  if (lettres && MOIS.some((x) => lettres[2].startsWith(x))) {
    ;[j, m, a] = [+lettres[1], MOIS.findIndex((x) => lettres[2].startsWith(x)) + 1, +lettres[3]]
  } else if (chiffres) {
    ;[j, m, a] = [+chiffres[1], +chiffres[2], 2000 + +chiffres[3]]
  } else return ''
  const d = new Date(Date.UTC(a, m - 1, j))
  return d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : ''
}

function lireEntete(lignes) {
  const i = lignes.findIndex((l) => /^Caisse\b/i.test(l))
  const tete = lignes.slice(0, i < 0 ? 10 : i + 2)
  const caisse = tete.join('\n').match(/^Caisse\s+(Drive\s+)?(\d+-\d+)/im)
  const noms = tete.filter((l) => /LECLERC/i.test(l))
  const nom = noms[0]
  // Le logo est lu « E.Leclerc (®) » : seul un reste avec un vrai mot est une ville.
  let ville = noms.map((l) => l.replace(/^.*?LECLERC/i, '').replace(/E\.\s?LECLERC/gi, '').trim()).find((v) => /\p{L}{2}/u.test(v))
  if (nom && !ville) ville = tete.map((l) => l.match(/(?:^|\s)\d{5}\s+(.+)$/)?.[1]).find(Boolean) ?? ''
  ville = (ville ?? '').toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  return {
    debut: i + 1,
    enseigne: nom ? 'Leclerc' : '',
    magasin: nom ? ['Leclerc', ville, caisse?.[1] && 'Drive'].filter(Boolean).join(' ') : '',
    date: lireDate(tete.join('\n')),
    heure: tete.join('\n').match(/20\d{2}\s+(\d{2}:\d{2})\b/)?.[1] ?? '',
    caisse: caisse?.[2] ?? '',
  }
}

export function lireTicket(pages) {
  const textes = pages.map((p) => p.split('\n').map((l) => l.trim()))
  const { debut, ...entete } = lireEntete(textes[0] ?? [])
  const lignes = []
  const repetees = [] // lignes retirées car déjà vues juste avant le saut de page
  let total = null
  let nbArticles = null
  let paiement // ligne « CB 12.34 » : une deuxième lecture du total
  let rayon // absent des tickets de drive
  let attente = null // libellé dont la quantité et le prix sont sur la ligne suivante

  lecture: for (const [p, page] of textes.entries()) {
    let premiere = p > 0
    for (const l of p === 0 ? page.slice(debut) : page) {
      const t = l.match(TOTAL)
      if (t) {
        nbArticles = +t[1]
        total = cents(t[2])
        paiement = page.map((x) => x.match(CARTE)).find(Boolean)
        break lecture
      }
      if (PAIEMENT.test(l)) break lecture
      if (!l) continue
      if (/^(>>|»)/.test(l)) {
        attente = null
        rayon = nettoyer(l)
        continue
      }
      let ligne
      const q = l.match(QUANTITE)
      const precedente = lignes.at(-1)
      if (q && attente) {
        const quantite = +q[1]
        const montant = cents(q[3])
        // Le montant de la ligne fait foi si la division tombe juste.
        ligne = { texte: attente, quantite, prix: quantite && montant % quantite === 0 ? montant / quantite : cents(q[2]) }
        if (cents(q[2]) !== ligne.prix) ligne.unitaire = cents(q[2]) // l'un des deux est mal lu : recouper tranchera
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

  return { ...entete, total, nbArticles, lignes, ...(paiement && { paye: cents(paiement[1]) }) }
}
