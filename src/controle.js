// Montants en centimes entiers.
export function controler(t) {
  const somme = t.lignes.reduce((s, l) => s + l.quantite * l.prix, 0)
  // Une remise (prix négatif) compte dans la somme, pas dans le nombre d'articles.
  const articles = t.lignes.reduce((s, l) => s + (l.prix < 0 ? 0 : l.quantite), 0)
  const manques = []
  if (!t.magasin?.trim()) manques.push('le magasin')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date ?? '')) manques.push('la date')
  if (!Number.isInteger(t.total)) manques.push('le total')
  if (!Number.isInteger(t.nbArticles)) manques.push("le nombre d'articles")
  if (!t.lignes.length) manques.push('les articles')
  if (t.lignes.some((l) => !l.texte.trim())) manques.push("le nom d'un article")
  if (t.lignes.some((l) => !Number.isInteger(l.prix) || !Number.isInteger(l.quantite) || l.quantite < 1))
    manques.push("le prix ou la quantité d'un article")
  const ecart = Number.isInteger(t.total) ? somme - t.total : null
  return { somme, articles, ecart, manques, ok: !manques.length && ecart === 0 && articles === t.nbArticles }
}

export const euros = (c) =>
  Number.isInteger(c) ? (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''

export function centimes(texte) {
  const s = String(texte).replace(/[\s\u202f€]/g, '').replace('−', '-').replace(',', '.')
  return /^-?\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null
}

// Prix tapé au clavier du téléphone : la virgule est facultative dès trois chiffres (« 479 » : 4,79 €).
export function prixTape(texte) {
  const s = String(texte).replace(/[\s\u202f€−-]/g, '').replace(/[.,]$/, '')
  return /^\d{3,}$/.test(s) ? Number(s) : centimes(s)
}

export const jour = (d) => d.split('-').reverse().join('/')

// Unités d'un pack d'après son nom : « 6X75CL », « 4 x 1,5 l », « OEUFS X12 ». 1 si rien ne l'indique.
export function lotDe(nom) {
  const n = nom.match(/(?<!\d|\d[.,])(\d{1,2})\s*[x*×]\s*[.,]?\d+(?:[.,]\d+)?\s*(?:kg|gr?|lt?|cl|ml)(?![a-z])/i) ?? nom.match(/(?<!\w)x\s?(\d{1,2})(?!\w)/i)
  return Math.max(1, +(n?.[1] ?? 1))
}
export const unitaire = (prix, lot) => Math.round(prix / lot)

// Poids (en grammes) et prix au kilo d'un article pesé, s'ils redonnent bien son montant. Sinon l'un d'eux est mal lu.
export const pesee = ({ poids, kilo, prix }) => (poids > 0 && kilo > 0 && Math.abs((poids * kilo) / 1000 - prix) <= 1 ? { poids, kilo } : {})
export const prixDe = (produit, prix) => `${euros(prix)} €${produit.parKilo ? '/kg' : ''}`

// Le même jour, l'année la plus récente déjà passée : ce qu'une année mal lue était sans doute.
export function plusRecente(date, maintenant = new Date()) {
  const annee = maintenant.getFullYear()
  const proche = [annee, annee - 1].map((a) => `${a}${date.slice(4)}`).find((d) => Date.parse(d) <= maintenant)
  return proche > date ? proche : ''
}
