// Rayons de l'appli, dans l'ordre d'affichage.
export const RAYONS = {
  'Fruits et légumes': '🥕',
  'Viandes et poissons': '🥩',
  'Charcuterie et traiteur': '🥓',
  'Crèmerie et frais': '🧀',
  Surgelés: '❄️',
  Boulangerie: '🥖',
  'Épicerie salée': '🍝',
  'Épicerie sucrée': '🍫',
  Boissons: '🥤',
  'Hygiène et beauté': '🧴',
  Entretien: '🧽',
  Bébé: '🍼',
  Animaux: '🐱',
  'Maison et loisirs': '🏠',
  'À classer': '📦',
}

// Titres imprimés sur les tickets de magasin.
const TITRES = [
  ['Surgelés', /SURGEL|GLACE/],
  ['Fruits et légumes', /FRUIT|LEGUME/],
  ['Viandes et poissons', /BOUCHER|VOLAIL|POISSON|MAREE/],
  ['Charcuterie et traiteur', /TRAITEUR|CHARCUT/],
  ['Crèmerie et frais', /CREMERIE|FROMAGE|FRAIS/],
  ['Boulangerie', /BOULANG|PATISS/],
  ['Épicerie salée', /EPICERIE SALEE/],
  ['Épicerie sucrée', /EPICERIE SUCREE|CHOCOLAT|CONFISER/],
  ['Boissons', /EAUX|BIERE|JUS|SIROP|\bVINS?\b|SPIRIT|BOISSON/],
  ['Bébé', /PUERICULT|BEBE/],
  ['Hygiène et beauté', /PARFUM|COSMET|HYGIENE/],
  ['Animaux', /ANIMAL/],
  ['Entretien', /ENTRETIEN|DROGUERIE|LESSIVE/],
  ['Maison et loisirs', /MENAGE|BAZAR|LIBRAIRIE|JOUET|TEXTILE|^FEMMES?$|^HOMMES?$|^ENFANTS?$|PAPETERIE/],
]

// Mots des libellés Leclerc, souvent abrégés. L'ordre compte : la première règle qui convient l'emporte
// (une « sauce au poulet » est une sauce, une « viande surgelée » est un surgelé).
const NOMS = [
  ['Animaux', /STERILCAT|CROQUETTE|LITIERE|EFFILES GELEE|\bCHATS?\b|\bCHIENS?\b/],
  ['Bébé', /\bBEBE|\bCOUCHES?\b/],
  ['Hygiène et beauté', /\bDCH\b|DOUCHE\b|\bSHP\b|SHAMP|\bDEO\b|\bDENT|\bPH BLANC|PAPIER (HUMIDE|TOILETTE)|\bPAP TOIL|MOUCHOIR|\bALWA?Y?S\b|\bCOTONS?\b|CHEVEU|CHOUCHOU|COIFF|SAVON|RASOIR/],
  ['Entretien', /\bFINISH\b|\bVAISS|\bLESS\b|LESSIVE|ESSUIE|\bFBZ\b|FEBREZE|EPONGE|JAVEL/],
  ['Surgelés', /\bSURG|\bFRITES?\b|\bPANES?\b|POMMES QUARTIERS|^LA NOISETTE|BROCOLI CUIT|POIREAU CREME|CREPES FROMAGE|BOULETTE/],
  ['Épicerie sucrée', /TARTINER|NUTELLA|LANVIN|KINDER|CHOCO|\bCREPES?\b|FLOCON|PRUNEAU|GALETTE|CEREALE|CONFITURE|BISCUIT|\bSUCRE\b|FARINE|BRIOCHE|\bMIEL\b|\bCAFE\b|ACIDUL|PUREE FRUIT|BONBON/],
  ['Boissons', /\bEAU\b|\bPEPSI|\bCOCA|\bJUS\b|\bPJ\b|HEPAR|\bEVIAN|BOISSON|\bSIROP|\bBIERE|\bVIN\b/],
  ['Épicerie salée', /\bSCE\b|SAUCE|VELOUTE|SOUPE|KNORR|\bSOBA\b|VINAIG|MOUTARDE|COUSCOUS|LENTILLE|\b1\/2\b|FARFALLE|SERPENTINI|TAGLIATELLE|SPAGHETTI|\bPENNE|TORSETTE|SARDINE|\bMAQU|\bRIZ\b|\bPATES\b|\bHUILE\b|CHIPS|CURLY|EPEAUTRE/],
  ['Boulangerie', /\bPAINS?\b|BAGUET/],
  ['Charcuterie et traiteur', /^BLC\b|JAMBON|LARDON|SAUCISSON|GNOCCHI|TORTELLINI|PIEMONTAISE|\bPASTA\b|RADIATORI|RAVIOLI|FLAMMEKUECHE|GIRASOLI/],
  ['Viandes et poissons', /EMINCE|ESCALOPE|STEAK|BAVETTE|VIANDE|POULET|\bBOEUF\b|\bPORC\b|\bDINDE\b|\bFLT\b|SAUMON|\bCOLIN\b|\bTHON\b/],
  ['Crèmerie et frais', /\bOEUFS?\b|BEURRE|\bMOZZ?A|STE MAURE|\bCREME\b|^Y\b|YAOURT|ACTIVIA|ST MORET|EMMENTAL|FROMAGE|CAMEMBERT|BUCHE FONDANTE|CHEDDAR|APERICUBE|\bCOMTE\b|\bLAIT\b|\bPATE (BRISEE|PIZZA|FEUILLETEE|SABLEE)/],
  ['Fruits et légumes', /\bPOMMES?\b|\bPOM\b|TOMATE|SALADE|BATAVIA|CLEMEN|\bKIWI|BANANE|CAROTTE|COURGE|OIGNON|ORANGE|CITRON|AVOCAT/],
  ['Maison et loisirs', /\bMOULE\b|^BTE\b|DOUDOUNE|THERMOMETRE|COMBINAISON|\bTOME\b|FICHI|AMPOULE|\bPILES?\b/],
]

const simplifier = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replaceAll('Œ', 'OE')
const chercher = (regles, s) => regles.find(([, mots]) => mots.test(simplifier(s)))?.[0]

// Rayon choisi à la main, sinon imprimé sur le ticket, sinon déduit du nom (devine: true).
export function rayonDe(nom, imprime = '', choisi = '') {
  if (Object.hasOwn(RAYONS, choisi)) return { rayon: choisi, devine: false }
  const lu = chercher(TITRES, imprime)
  return lu ? { rayon: lu, devine: false } : { rayon: chercher(NOMS, nom) ?? 'À classer', devine: true }
}

// Rayons où l'on revient chaque semaine.
export const QUOTIDIENS = new Set(['Fruits et légumes', 'Viandes et poissons', 'Charcuterie et traiteur', 'Crèmerie et frais', 'Boulangerie', 'Épicerie salée', 'Boissons'])
// Rayons dont les produits peuvent avoir un Nutri-Score.
export const ALIMENTAIRES = new Set([...QUOTIDIENS, 'Surgelés', 'Épicerie sucrée', 'À classer'])
const FETES = /BALLOTIN|CHOCOLAT|\bCHOC\b|KINDER|FERRERO|LINDT|LANVIN|BONBON|PAPILLOTE|\bNOEL\b|LUTIN|PAQUES|FOIE GRAS|CHAMPAGNE/
export const occasionnel = ({ nom, ticket = '', rayon }) => rayon === 'Maison et loisirs' || FETES.test(simplifier(`${ticket} ${nom}`))

// [rayon, produits] dans l'ordre d'affichage, sans les rayons vides.
export const parRayon = (produits) =>
  Object.keys(RAYONS).map((r) => [r, produits.filter((p) => p.rayon === r)]).filter(([, l]) => l.length)
