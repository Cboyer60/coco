// Code-barres d'un produit (EAN-13, EAN-8 ou UPC-A), sur 13 ou 8 chiffres. '' si la clé de contrôle est fausse.
export function lireCode(texte) {
  const s = String(texte).replace(/\s/g, '')
  if (!/^(\d{8}|\d{12,13})$/.test(s)) return ''
  const code = s.length === 12 ? `0${s}` : s
  const somme = [...code].reverse().reduce((t, c, i) => t + c * (i % 2 ? 3 : 1), 0)
  return somme % 10 === 0 ? code : ''
}
