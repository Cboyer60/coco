// Répare un nom mal lu, mot par mot : « 3ALADE » → « SALADE ». Les mots viennent des fiches Open Food Facts et des produits déjà achetés.

const sansAccent = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replaceAll('Œ', 'OE')
const RARE = 10 // un mot présent dans moins de fiches est souvent une faute de frappe : il n'est pas proposé

// noms : ceux des fiches ; siens : ceux de l'utilisateur, plus sûrs ; marques : connues, donc laissées telles quelles, mais jamais proposées.
// Renvoie Map mot → nombre de fiches.
export function compterMots(noms, siens = [], marques = []) {
  const dico = new Map()
  const ajouter = (nom, n) => {
    for (const m of new Set(sansAccent(nom).split(/[^A-Z]+/))) if (m.length > 2) dico.set(m, (dico.get(m) ?? 0) + n)
  }
  for (const nom of noms) ajouter(nom, 1)
  for (const nom of siens) ajouter(nom, 50)
  for (const nom of marques) ajouter(nom, 0)
  return dico
}

// Lettres à changer pour passer du mot lu au mot juste. Un signe qui n'est pas une lettre est forcément faux : il coûte moitié moins.
function cout(lu, mot, max) {
  let avant = Array.from({ length: mot.length + 1 }, (_, j) => j)
  for (let i = 1; i <= lu.length; i++) {
    const faux = /[A-Z]/.test(lu[i - 1]) ? 1 : 0.5
    const rang = [i]
    for (let j = 1; j <= mot.length; j++) rang[j] = Math.min(avant[j] + 1, rang[j - 1] + 1, avant[j - 1] + (lu[i - 1] === mot[j - 1] ? 0 : faux))
    if (Math.min(...rang) > max) return Infinity
    avant = rang
  }
  return avant[mot.length]
}

function reparerMot(lu, dico) {
  const lettres = lu.replace(/[^A-Z]/g, '').length
  // Trop court, ou « 400G », « CHOC485 » : une abréviation ou une quantité.
  if (lu.length < 5 || lettres < 3 || lettres < lu.length / 2 || /\d\d/.test(lu)) return null
  // Un mot connu est laissé, sauf s'il manque la première lettre d'un mot bien plus courant : RANGE, ORANGE.
  const connu = dico.get(lu)
  // Que des lettres : peut-être un mot juste mais inconnu, une seule erreur est permise.
  const max = lettres === lu.length ? 1 : lu.length * 0.3
  let choix = null
  for (const [mot, n] of dico) {
    if (n < RARE || Math.abs(mot.length - lu.length) > max) continue
    if (connu !== undefined && !(mot.slice(1) === lu && n > connu * 100)) continue
    if (mot.startsWith(lu)) return null // les tickets coupent la fin des mots : VOLAIL
    const c = cout(lu, mot, max)
    if (c > max) continue
    const note = Math.log10(n) - 2 * c
    if (!choix || note > choix.note) choix = { mot, note, cout: c }
  }
  return choix
}

// lectures : toutes les lectures du même nom, l'affichée en tête. Renvoie celle qui a le plus de mots reconnus une fois réparée, ou null si rien ne change.
export function reparer(lectures, dico) {
  const essais = lectures.map((lu) => {
    let note = 0
    const nom = sansAccent(lu).replace(/[^\s.,'+\-/&*"()]+/g, (m) => {
      const r = reparerMot(m, dico)
      const mot = r?.mot ?? m
      if (dico.has(mot)) note += mot.length - 2 * (r?.cout ?? 0)
      else if (!/\d\d/.test(m)) note -= m.length // une quantité ne compte pas
      return mot
    })
    return { nom, note }
  })
  // Une autre lecture que l'affichée doit avoir assez de mots reconnus : presque vide, elle n'aide pas.
  const mieux = essais.reduce((a, b) => (b.note > Math.max(a.note, 3) ? b : a))
  return mieux.nom !== sansAccent(lectures[0]) ? mieux.nom : null
}
