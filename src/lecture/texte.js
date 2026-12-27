// Certains PDF Leclerc contiennent du vrai texte, en colonne étroite : un nom y prend plusieurs lignes.
// Remet chaque article sur une ligne, comme l'OCR des autres tickets. '' si la page n'a pas de prix en texte.
const PRIX = /^-?\d+[.,]\d{2}$/
const droite = (x) => x.transform[4] + x.width

export function mettreEnLignes(items) {
  const prix = items.filter((x) => PRIX.test(x.str))
  if (!prix.length) return ''
  const bord = Math.max(...prix.map(droite)) // les montants sont alignés à droite
  const lignes = []
  let ligne = { mots: '', x: null, montant: '' }
  for (const x of items) {
    if (x.str.trim()) ligne.x ??= x.transform[4]
    if (PRIX.test(x.str) && Math.abs(droite(x) - bord) < 2) ligne.montant = x.str
    else ligne.mots += x.str
    if (x.hasEOL) {
      lignes.push(ligne)
      ligne = { mots: '', x: null, montant: '' }
    }
  }
  lignes.push(ligne)
  const pleines = lignes.filter((l) => l.x !== null && !/^\s*-+\s*$/.test(l.mots)) // sans les filets de tirets
  const marge = Math.min(...pleines.map((l) => l.x))
  const debut = pleines.findIndex((l) => l.x - marge < 2) // l'entête est centré, les articles sont à gauche
  const sortie = pleines.slice(0, debut).map((l) => l.mots.trim())
  let nom = []
  for (const l of pleines.slice(debut)) {
    const mots = l.mots.trim()
    if (!l.montant) nom.push(mots)
    else {
      if (/^\d+\s*x\s/i.test(mots)) sortie.push(nom.join(' '), `${mots} ${l.montant}`)
      else sortie.push(`${[...nom, mots].join(' ').trim()} ${l.montant}`)
      nom = []
    }
  }
  return [...sortie, ...nom].join('\n')
}
