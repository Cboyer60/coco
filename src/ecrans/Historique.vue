<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { centimes, euros, jour, lotDe, prixDe, unitaire } from '../controle.js'
import { classer, codesDe, detacherCode, ecartPrix, fixerLot, fusionner, meilleurPrix, mouvements, nomBrut, normaliser, noterNouveau, noterReleve, produitsConnus, relierCode, renommer, tousLesPrix } from '../db.js'
import { ALIMENTAIRES, RAYONS, parRayon } from '../rayons.js'
import { fiche, nomLisible, suggerer } from '../suggestions.js'
import Appareil from './Appareil.vue'
import Fermer from './Fermer.vue'
import Icone from './Icone.vue'
import Nutrition from './Nutrition.vue'
import PrixProduit from './PrixProduit.vue'
import Scanner from './Scanner.vue'
import TrouverFiche from './TrouverFiche.vue'

const produits = ref([])
const pret = ref(false)
const recherche = ref('')
const rayonOuvert = ref('')
const ouvert = ref(null) // produit affiché dans la fenêtre
const p = computed(() => produits.value.find((x) => x.id === ouvert.value))
const cible = ref('')
const scan = ref(false)
const code = ref('') // dernier code scanné
const saisie = ref('') // prix vu en rayon, tel que tapé
const vu = computed(() => centimes(saisie.value))
const magasin = ref('')
const nouveau = ref(null) // { nom, lot } d'un produit jamais acheté, dont on note le prix ; lot : seulement s'il est corrigé à la main
const lot = computed(() => scanne.value?.lot ?? nouveau.value?.lot ?? lotDe(nouveau.value?.nom ?? ''))
// Code d'une bouteille ou d'une canette seule, alors que le ticket donne le prix du pack.
const uniteScannee = computed(() => lot.value > 1 && /\d\s*(ml|cl|l)\b/i.test(connu.value?.quantite ?? '') && lotDe(connu.value.quantite) === 1)
// [prix en grand, l'autre en petit]
const lesPrix = (prix) => {
  const unite = `${euros(unitaire(prix, lot.value))} € l'unité`
  if (lot.value < 2) return [prixDe(scanne.value, prix)]
  return uniteScannee.value ? [unite, `${euros(prix)} € le lot de ${lot.value}`] : [`${euros(prix)} €`, `lot de ${lot.value}, ${unite}`]
}
const choixSeul = ref(null) // le prix vu vaut pour une unité (true) ou pour le lot (false), si on l'a dit
// Sinon, on devine : du prix de l'unité et de celui du lot, lequel est le plus proche ?
const seul = computed(() => {
  if (lot.value < 2) return false
  const reference = scanne.value?.dernier.prix
  return choixSeul.value ?? (reference && vu.value > 0 ? vu.value ** 2 * lot.value < reference ** 2 : uniteScannee.value)
})
const prixLus = ref([]) // prix trouvés sur la photo de l'étiquette
const lecture = ref('') // état de cette lecture
const nomCherche = ref('') // produit à relier au code scanné
const aRelier = computed(() => nomCherche.value.trim() && produits.value.find((p) => normaliser(p.nom) === normaliser(nomCherche.value)))
const connu = ref(null) // fiche Open Food Facts du code scanné
const proposes = computed(() => (connu.value ? suggerer(connu.value, produits.value) : []))
// Pas proposé si un autre produit porte déjà ce nom : leurs prix se mélangeraient.
const nomPropose = computed(() => {
  const nom = scanne.value && nomBrut(scanne.value.nom) && connu.value && nomLisible(connu.value)
  return nom && !produits.value.some((x) => normaliser(x.nom) === normaliser(nom)) ? nom : ''
})
const note = ref('') // confirmation après enregistrement

async function charger() {
  produits.value = await produitsConnus()
  pret.value = true
}
onMounted(charger)

const bouge = computed(() => mouvements(produits.value))
const VUES = { hausses: 'Hausses', baisses: 'Baisses', ecarts: 'Entre magasins' }
const choix = ref('') // vue choisie ; sinon la première qui a quelque chose à montrer
const vue = computed(() => choix.value || Object.keys(VUES).find((v) => bouge.value[v].length) || 'hausses')
const COURT = 5
const toutVoir = ref(false)
const visibles = computed(() => bouge.value[vue.value].slice(0, toutVoir.value ? undefined : COURT))
const VIDES = {
  hausses: 'Aucune hausse. Il faut avoir acheté un produit à deux prix différents dans le même magasin.',
  baisses: 'Aucune baisse. Il faut avoir acheté un produit à deux prix différents dans le même magasin.',
  ecarts: 'Aucun écart. Il faut connaître le prix d\'un produit dans deux magasins.',
}
const trouves = computed(() => produits.value.filter((p) => normaliser(`${p.nom} ${p.ticket}`).includes(normaliser(recherche.value))))
const groupes = computed(() => parRayon(trouves.value))
const deplie = (r) => !!recherche.value || rayonOuvert.value === r
const evolution = (p) => {
  const c = ecartPrix(p)
  if (c?.dernier.magasin !== p.dernier.magasin) return null // le prix affiché vient d'un autre magasin
  return { hausse: c.ecart > 0, texte: `${c.ecart > 0 ? '▲ +' : '▼ −'}${euros(Math.abs(c.ecart))} €` }
}
const pourcent = (m) => `${m.ecart > 0 ? '+' : '−'}${(Math.abs(m.ecart / m.precedent.prix) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
const scanne = computed(() => code.value && produits.value.find((p) => codesDe(p).includes(code.value)))
const meilleur = computed(() => scanne.value && meilleurPrix(tousLesPrix(scanne.value)))
const comparaison = computed(() => {
  if (!Number.isInteger(vu.value) || !scanne.value) return ''
  const dire = (prix, quoi) => {
    const ecart = (seul.value ? vu.value * lot.value : vu.value) - prix
    return ecart ? `${euros(Math.abs(ecart))} € de ${ecart > 0 ? 'plus' : 'moins'} que ${quoi}` : `même prix que ${quoi}`
  }
  const dernier = scanne.value.dernier.prix
  const { prix } = meilleur.value.achat
  const phrase = [dire(dernier, scanne.value.dernier.vu ? 'le dernier prix vu' : 'ton dernier achat'), prix !== dernier && dire(prix, 'ton meilleur prix')].filter(Boolean).join(', ')
  return `${phrase[0].toUpperCase()}${phrase.slice(1)}${lot.value > 1 ? `, pour ${lot.value} unités` : ''}.`
})

// Magasins connus, du plus récemment utilisé au plus ancien.
const connus = computed(() => [...new Set(produits.value.flatMap(tousLesPrix).sort((a, b) => b.date.localeCompare(a.date)).map((x) => x.magasin))])
const aujourdhui = () => new Date().toLocaleDateString('sv') // AAAA-MM-JJ

async function noter() {
  const lieu = connus.value.find((m) => normaliser(m) === normaliser(magasin.value)) ?? magasin.value.trim()
  const phrase = comparaison.value
  const releve = { date: aujourdhui(), magasin: lieu, prix: vu.value, lot: lot.value, seul: seul.value }
  if (scanne.value) await noterReleve(scanne.value.id, releve)
  else await noterNouveau(nouveau.value.nom, code.value, releve)
  magasin.value = lieu // reste proposé pour le produit suivant
  note.value = `Enregistré : ${euros(vu.value)} €${lot.value < 2 ? '' : seul.value ? " l'unité" : ` le lot de ${lot.value}`} à ${lieu}. ${phrase}`
  choixSeul.value = null
  saisie.value = ''
  prixLus.value = []
  lecture.value = ''
  await charger()
}
const appareil = ref(false)
async function photographierPrix(fichier) {
  appareil.value = false
  const pour = code.value
  saisie.value = '' // sinon l'ancien prix passerait pour celui de la photo
  prixLus.value = []
  note.value = ''
  lecture.value = 'Lecture du prix…'
  let lus = []
  try {
    const { lireEtiquette } = await import('../lecture/etiquette.js')
    lus = await lireEtiquette(fichier)
  } catch (err) {
    console.error(err)
  }
  if (code.value !== pour) return // un autre produit a été scanné entre-temps
  prixLus.value = lus.slice(0, 4)
  if (lus.length) saisie.value = euros(lus[0])
  lecture.value = lus.length ? 'Prix lu sur la photo : vérifie-le.' : 'Prix illisible. Reprends la photo de plus près, ou tape le prix.'
}
function commencer() {
  nouveau.value = { nom: connu.value ? nomLisible(connu.value) : '' }
}
async function changerLot(produit, e) {
  const n = Math.round(Number(e.target.value))
  if (n < 1 || n > 99) return (e.target.value = produit.lot ?? lot.value)
  if (!produit.id) return (produit.lot = n)
  await fixerLot(produit.id, n)
  await charger()
}
const resultat = ref(null)
function scanner() {
  scan.value = true
  code.value = ''
  ouvert.value = null
  scrollTo(0, 0) // la caméra et le résultat s'affichent en haut
}
async function codeLu(c) {
  note.value = ''
  scan.value = false
  code.value = c
  cible.value = ''
  saisie.value = ''
  prixLus.value = []
  lecture.value = ''
  nomCherche.value = ''
  connu.value = null
  nouveau.value = null
  choixSeul.value = null
  await nextTick()
  resultat.value?.focus()
  const f = await fiche(c).catch(console.error) // base absente : il reste la recherche à la main
  if (code.value === c) connu.value = f ?? null
}
async function relier(produit) {
  await relierCode(produit.id, code.value)
  nomCherche.value = ''
  await charger()
}

const codesPris = computed(() => new Set(produits.value.flatMap(codesDe)))
async function delier(p) {
  if (!confirm(`Retirer le code-barres ${p.code} de « ${p.nom} » ? Tu pourras en choisir un autre.`)) return
  await detacherCode(p.code)
  await charger()
}
async function detacher() {
  await detacherCode(code.value)
  await charger()
}
async function adopterNom() {
  const { id, rayon } = scanne.value
  const nom = nomPropose.value
  if (rayon !== 'À classer') await classer(id, rayon) // le rayon deviné ne doit pas changer avec le nom
  await renommer(id, nom)
  await charger()
}
async function changerRayon(p, e) {
  await classer(p.id, e.target.value)
  rayonOuvert.value = e.target.value // le produit reste à l'écran
  await charger()
}
async function changerNom(p, e) {
  const nom = e.target.value.trim()
  if (nom) await renommer(p.id, nom)
  await charger()
}
async function reunir(p) {
  const autre = produits.value.find((x) => x.id === cible.value)
  if (!autre || !confirm(`Réunir « ${p.nom} » avec « ${autre.nom} » ? Cette action ne peut pas être annulée.`)) return
  await fusionner(p.id, autre.id)
  ouvert.value = autre.id
  rayonOuvert.value = autre.rayon
  cible.value = ''
  await charger()
}
</script>

<template>
  <section>
    <p v-if="pret && !produits.length" class="discret">Aucun prix enregistré. Ajoute un ticket dans l'onglet Tickets, ou scanne un produit en magasin.</p>
    <template v-if="pret">
      <button v-if="!scan && !code" class="principal scan" aria-label="Scanner un code-barres" @click="scanner"><Icone nom="code" />Scanner</button>
      <Scanner v-if="scan" @code="codeLu" @fermer="scan = false" />
      <div v-if="code" ref="resultat" class="carte scanne" tabindex="-1" aria-label="Produit scanné">
        <template v-if="scanne">
          <header class="titre"><h2>{{ scanne.nom }}</h2><Fermer @click="code = ''" /></header>
          <p v-if="normaliser(scanne.ticket) !== normaliser(scanne.nom)"><small>Sur le ticket : {{ scanne.ticket }}</small></p>
          <button v-if="nomPropose" type="button" class="nom-propose" @click="adopterNom">
            <span class="nom"><small>Renommer d'après Open Food Facts</small>{{ nomPropose }}</span>
          </button>
          <div class="tuiles">
            <p>{{ scanne.dernier.vu ? 'Dernier prix vu' : 'Dernier achat' }}
              <b>{{ lesPrix(scanne.dernier.prix)[0] }}</b>
              <small v-if="lot > 1">{{ lesPrix(scanne.dernier.prix)[1] }}</small>
              <small>{{ scanne.dernier.magasin }}, {{ jour(scanne.dernier.date) }}</small>
            </p>
            <p class="bon">
              {{ meilleur.recent ? 'Meilleur prix, 30 jours' : 'Meilleur prix, plus ancien' }}
              <b>{{ lesPrix(meilleur.achat.prix)[0] }}</b>
              <small v-if="lot > 1">{{ lesPrix(meilleur.achat.prix)[1] }}</small>
              <small>{{ meilleur.achat.magasin }}, {{ jour(meilleur.achat.date) }}{{ meilleur.achat.vu ? ', vu en rayon' : '' }}</small>
            </p>
          </div>
        </template>
        <template v-else>
          <header class="titre"><h2>{{ connu ? connu.nom : 'Code inconnu' }}</h2><Fermer @click="code = ''" /></header>
          <p v-if="connu"><small>{{ [connu.marque, connu.quantite].filter(Boolean).join(', ') }} · d'après Open Food Facts</small></p>
          <template v-if="!nouveau">
          <p>{{ proposes.length ? "C'est lequel sur tes tickets ?" : 'Choisis le produit de tes tickets.' }} Une seule fois, l'appli s'en souviendra. <small>{{ code }}</small></p>
          <ul v-if="proposes.length" class="proposes">
            <li v-for="p in proposes" :key="p.id">
              <button type="button" @click="relier(p)"><span class="nom">{{ p.nom }}</span><b class="nombre">{{ prixDe(p, p.dernier.prix) }}</b></button>
            </li>
          </ul>
          <form class="releve" @submit.prevent="relier(aRelier)">
            <label>{{ proposes.length ? 'Un autre produit' : 'Produit' }} <input v-model="nomCherche" list="produits-connus" placeholder="Tape une partie du nom" autocomplete="off" /></label>
            <datalist id="produits-connus"><option v-for="x in produits" :key="x.id" :value="x.nom">{{ prixDe(x, x.dernier.prix) }}</option></datalist>
            <button :class="{ principal: !proposes.length }" :disabled="!aRelier">C'est ce produit</button>
          </form>
          <button type="button" :class="{ principal: !produits.length }" @click="commencer">Jamais acheté : noter son prix en rayon</button>
          </template>
        </template>
        <form v-if="scanne || nouveau" class="releve" @submit.prevent="noter">
          <label v-if="!scanne">Nom <input v-model="nouveau.nom" autocomplete="off" /></label>
          <button type="button" :disabled="lecture === 'Lecture du prix…'" @click="appareil = true">Photographier l'étiquette</button>
          <Appareil v-if="appareil" forme="etiquette" @photo="photographierPrix" @fermer="appareil = false" />
          <p role="status" class="etat">{{ lecture }}</p>
          <div v-if="prixLus.length > 1" class="puces" role="group" aria-label="Prix lus sur la photo">
            <button v-for="c in prixLus" :key="c" type="button" :aria-pressed="vu === c" @click="saisie = euros(c)">{{ euros(c) }} €</button>
          </div>
          <label>Prix vu en rayon ({{ scanne?.parKilo ? '€/kg' : '€' }}) <input v-model="saisie" inputmode="decimal" autocomplete="off" @input="note = ''" /></label>
          <div v-if="lot > 1" class="puces" role="group" aria-label="Ce prix est pour">
            <button type="button" :aria-pressed="seul" @click="choixSeul = true">Pour 1 unité</button>
            <button type="button" :aria-pressed="!seul" @click="choixSeul = false">Pour le lot de {{ lot }}</button>
          </div>
          <label>Unités dans le lot <input type="number" inputmode="numeric" min="1" max="99" :value="lot" @change="changerLot(scanne || nouveau, $event)" /></label>
          <label>Magasin <input v-model="magasin" list="magasins" placeholder="Ex. : Lidl Persan" autocomplete="off" /></label>
          <datalist id="magasins"><option v-for="m in connus" :key="m" :value="m"></option></datalist>
          <div v-if="connus.length" class="puces" role="group" aria-label="Magasins récents">
            <button v-for="m in connus.slice(0, 3)" :key="m" type="button" :aria-pressed="magasin === m" @click="magasin = m">{{ m }}</button>
          </div>
          <p role="status" class="etat">{{ note || [comparaison, vu > 0 && !magasin.trim() && 'Choisis le magasin pour enregistrer.'].filter(Boolean).join(' ') }}</p>
          <button class="principal" :disabled="!(vu > 0) || !magasin.trim() || !(scanne || nouveau.nom.trim())">Enregistrer ce prix</button>
        </form>
        <Nutrition :code="code" />
        <button v-if="scanne" type="button" class="lien" @click="detacher">Ce n'est pas ce produit</button>
        <button type="button" @click="scanner">Scanner un autre produit</button>
      </div>

      <template v-if="produits.length">
      <h2>Ce qui a bougé</h2>
      <div class="onglets" role="group" aria-label="Changements de prix">
        <button v-for="(titre, v) in VUES" :key="v" :aria-pressed="vue === v" @click="choix = v; toutVoir = false">{{ titre }} <small>{{ bouge[v].length }}</small></button>
      </div>
      <p v-if="!bouge[vue].length" class="discret">{{ VIDES[vue] }}</p>
      <ul class="hausses">
        <li v-for="m in visibles" :key="m.produit.id">
          <button class="ligne" aria-haspopup="dialog" @click="ouvert = m.produit.id; cible = ''">
            <span class="nom">{{ m.produit.nom }}
              <small v-if="vue === 'ecarts'">Le moins cher : {{ m.magasins[0].magasin }}, {{ prixDe(m.produit, m.magasins[0].prix) }}</small>
              <small v-else>{{ m.dernier.magasin }}, {{ jour(m.precedent.date) }} → {{ jour(m.dernier.date) }}</small>
            </span>
            <span v-if="vue === 'ecarts'" class="nombre"><span class="badge">{{ euros(m.ecart) }} € d'écart</span></span>
            <span v-else class="nombre">
              <span>{{ euros(m.precedent.prix) }} → <b>{{ prixDe(m.produit, m.dernier.prix) }}</b></span>
              <span class="badge" :class="{ hausse: m.ecart > 0 }">{{ pourcent(m) }}</span>
            </span>
          </button>
        </li>
      </ul>

      <button v-if="bouge[vue].length > visibles.length" class="suite" @click="toutVoir = true">Voir tout ({{ bouge[vue].length }})</button>

      <h2>Tous les produits <small>{{ produits.length }}</small></h2>
      <input v-model="recherche" type="search" placeholder="Chercher un produit" aria-label="Chercher un produit" />
      <p v-if="!groupes.length" class="discret">Aucun produit trouvé.</p>
      <section v-for="[r, l] in groupes" :key="r" class="groupe">
      <h3>
        <button :aria-expanded="deplie(r)" @click="rayonOuvert = deplie(r) ? '' : r">
          <span class="pastille" aria-hidden="true">{{ RAYONS[r] }}</span>{{ r }} <small>{{ l.length }}</small><span class="fleche" aria-hidden="true">▾</span>
        </button>
      </h3>
      <ul v-if="deplie(r)" class="produits">
        <li v-for="x in l" :key="x.id">
          <button class="ligne" aria-haspopup="dialog" @click="ouvert = x.id; cible = ''">
            <span class="nom">{{ x.nom }}<small>{{ x.dernier.magasin }}, {{ jour(x.dernier.date) }}{{ x.dernier.vu ? ', vu en rayon' : '' }}</small></span>
            <span class="nombre"><b>{{ prixDe(x, x.dernier.prix) }}</b>
              <span v-if="evolution(x)" class="badge" :class="{ hausse: evolution(x).hausse }">{{ evolution(x).texte }}</span>
            </span>
          </button>
        </li>
      </ul>
      </section>

      </template>

      <dialog v-if="p" class="fenetre" aria-labelledby="titre-fenetre" @vue:mounted="({ el }) => el.showModal()" @close="ouvert = null" @click.self="$event.target.close()">
        <div>
          <header class="titre">
            <h2 id="titre-fenetre">{{ p.nom }}</h2>
            <Fermer @click="$event.target.closest('dialog').close()" />
          </header>
          <div class="fiche">
            <p v-if="normaliser(p.ticket) !== normaliser(p.nom)"><small>Sur le ticket : {{ p.ticket }}</small></p>
            <PrixProduit :produit="p" @change="charger" />
            <template v-if="p.code">
              <Nutrition :code="p.code" />
              <button type="button" class="lien" @click="delier(p)">Ce n'est pas la bonne fiche</button>
            </template>
            <TrouverFiche v-else-if="ALIMENTAIRES.has(p.rayon)" :key="p.id" :produit="p" :pris="codesPris" @change="charger" />
            <details>
            <summary>Corriger ce produit</summary>
            <div class="fiche">
            <label>Rayon
              <select :value="p.rayon" @change="changerRayon(p, $event)">
                <option v-for="(emoji, x) in RAYONS" :key="x" :value="x">{{ emoji }} {{ x }}</option>
              </select>
              <small v-if="p.devine">{{ p.rayon === 'À classer' ? "Rayon inconnu : choisis-le, l'appli s'en souvient." : "Deviné d'après le nom. Corrige-le si besoin." }}</small>
            </label>
            <label>Unités dans le lot <input type="number" inputmode="numeric" min="1" max="99" :value="p.lot" @change="changerLot(p, $event)" /></label>
            <label>Nom affiché <input :value="p.nom" @change="changerNom(p, $event)" /></label>
            <label>C'est le même produit que
              <select v-model="cible">
                <option value="">Choisir…</option>
                <option v-for="x in produits.filter((x) => x.id !== p.id)" :key="x.id" :value="x.id">{{ x.nom }}</option>
              </select>
            </label>
            <button :disabled="!cible" @click="reunir(p)">Réunir les deux</button>
            </div>
            </details>
          </div>
        </div>
      </dialog>
    </template>
  </section>
</template>
