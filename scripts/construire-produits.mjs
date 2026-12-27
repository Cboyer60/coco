// Extrait d'Open Food Facts embarqué dans l'appli (public/produits.bin : texte compressé, une ligne par produit).
// Usage : node scripts/construire-produits.mjs en.openfoodfacts.org.products.csv.gz [scans minimum]
import fs from 'node:fs'
import zlib from 'node:zlib'
import { lireCode } from '../src/code.js'

const [, , source, minimum = '3'] = process.argv
// Découpage à la main : readline empile les lignes plus vite qu'elles ne sont lues, et la mémoire déborde.
async function* lire() {
  let reste = ''
  for await (const bloc of fs.createReadStream(source).pipe(zlib.createGunzip({ chunkSize: 1 << 20 })).setEncoding('utf8')) {
    const l = (reste + bloc).split('\n')
    reste = l.pop()
    yield* l
  }
  if (reste) yield reste
}
const copie = (s) => Buffer.from(s).toString() // sans quoi chaque champ retient tout son bloc en mémoire
const propre = (s, max) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, max)
const NUTRIMENTS = ['fat', 'saturated-fat', 'carbohydrates', 'sugars', 'fiber', 'proteins', 'salt']
// Valeur saisie à la main : vide si elle est absente ou impossible (plus de 100 g pour 100 g).
const valeur = (s, max, decimales) => {
  const n = s ? Number(s) : NaN
  return n >= 0 && n <= max ? String(Number(n.toFixed(decimales))) : ''
}
const produits = new Map()
let col
for await (const l of lire()) {
  const c = l.split('\t')
  if (!col) {
    col = Object.fromEntries(c.map((nom, i) => [nom, i]))
    continue
  }
  if (!c[col.countries_tags]?.includes('en:france')) continue
  const code = lireCode(c[col.code])
  const nom = propre(c[col.product_name] ?? '', 70)
  // 35647 : marques de Leclerc, gardées même si elles sont peu scannées.
  if (!code || nom.length < 3 || !(code.startsWith('35647') || Number(c[col.unique_scans_n]) >= Number(minimum))) continue
  const kcal = c[col['energy-kcal_100g']] || (c[col.energy_100g] && c[col.energy_100g] / 4.184) // sinon en kJ
  const nutrition = [
    /^[a-e]$/.test(c[col.nutriscore_grade]) ? c[col.nutriscore_grade].toUpperCase() : '',
    valeur(kcal, 900, 0),
    ...NUTRIMENTS.map((n) => valeur(c[col[`${n}_100g`]], 100, n === 'salt' ? 2 : 1)),
  ]
  produits.set(copie(code), copie([code, nom, propre((c[col.brands] ?? '').split(',').slice(0, 2).join(', '), 40), propre(c[col.quantity] ?? '', 20), ...nutrition].join('\t')))
}
const texte = [...produits.values()].sort().join('\n')
const bin = zlib.gzipSync(texte, { level: 9 })
fs.writeFileSync(new URL('../public/produits.bin', import.meta.url), bin)
console.log(`${produits.size} produits, dont ${[...produits.keys()].filter((c) => c.startsWith('35647')).length} de Leclerc, ${(bin.length / 1e6).toFixed(2)} Mo`)
