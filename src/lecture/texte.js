// Certains PDF Leclerc contiennent du vrai texte. Deux mises en page :
// - large (magasin), avec un titre de colonne « TTC » ou « TTC TVA » : une ligne par article, rendue telle quelle ;
// - étroite (drive) : un nom y prend plusieurs lignes, on remet chaque article sur une seule.
// '' si la page n'a pas de prix en texte.
const PRIX = /^-?\d+[.,]\d{2}$/
const droite = (x) => x.transform[4] + x.width

export function mettreEnLignes(items) {
  const prix = items.filter((x) => PRIX.test(x.str))
  if (!prix.length) return ''
  const bord = Math.max(...prix.map(droite)) // les montants sont alignés à droite
  const lignes = []
  let ligne = { brut: '', mots: '', x: null, montant: '' }
  let y = null
  for (const x of items) {
    // Une fin de ligne n'est pas toujours signalée : un changement de hauteur en est une.
    if (ligne.x !== null && Math.abs(x.transform[5] - y) > 2) {
      lignes.push(ligne)
      ligne = { brut: '', mots: '', x: null, montant: '' }
    }
    y = x.transform[5]
    ligne.brut += x.str
    if (x.str.trim()) ligne.x ??= x.transform[4]
    if (PRIX.test(x.str) && Math.abs(droite(x) - bord) < 2) ligne.montant = x.str
    else ligne.mots += x.str
    if (x.hasEOL) {
      lignes.push(ligne)
      ligne = { brut: '', mots: '', x: null, montant: '' }
    }
  }
  lignes.push(ligne)
  const pleines = lignes.filter((l) => l.x !== null && !/^\s*-+\s*$/.test(l.mots)) // sans les filets de tirets
  if (pleines.some((l) => /^\s*TTC(\s+TVA)?\s*$/.test(l.mots))) return pleines.map((l) => l.brut.trim()).join('\n')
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
