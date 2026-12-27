<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { centimes, euros, jour } from '../controle.js'
import { classer, codesDe, detacherCode, ecartPrix, fusionner, meilleurPrix, mouvements, nomBrut, normaliser, noterReleve, produitsAvecAchats, relierCode, renommer, tousLesPrix } from '../db.js'
import { RAYONS, parRayon } from '../rayons.js'
import { fiche, nomLisible, suggerer } from '../suggestions.js'
import Fermer from './Fermer.vue'
import Nutrition from './Nutrition.vue'
import PrixProduit from './PrixProduit.vue'
import Scanner from './Scanner.vue'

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
  produits.value = await produitsAvecAchats()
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
  if (c?.dernier.magasin !== p.achats[0].magasin) return null // le prix affiché vient d'un autre magasin
  return { hausse: c.ecart > 0, texte: `${c.ecart > 0 ? '▲ +' : '▼ −'}${euros(Math.abs(c.ecart))} €` }
}
const pourcent = (m) => `${m.ecart > 0 ? '+' : '−'}${(Math.abs(m.ecart / m.precedent.prix) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
const scanne = computed(() => code.value && produits.value.find((p) => codesDe(p).includes(code.value)))
const meilleur = computed(() => scanne.value && meilleurPrix(tousLesPrix(scanne.value)))
const comparaison = computed(() => {
  if (!Number.isInteger(vu.value) || !scanne.value) return ''
  const dire = (prix, quoi) => {
    const ecart = vu.value - prix
    return ecart ? `${euros(Math.abs(ecart))} € de ${ecart > 0 ? 'plus' : 'moins'} que ${quoi}` : `même prix que ${quoi}`
  }
  const dernier = scanne.value.achats[0].prix
  const { prix } = meilleur.value.achat
  const phrase = [dire(dernier, 'ton dernier achat'), prix !== dernier && dire(prix, 'ton meilleur prix')].filter(Boolean).join(', ')
  return `${phrase[0].toUpperCase()}${phrase.slice(1)}.`
})

// Magasins connus, du plus récemment utilisé au plus ancien.
const connus = computed(() => [...new Set(produits.value.flatMap(tousLesPrix).sort((a, b) => b.date.localeCompare(a.date)).map((x) => x.magasin))])
const aujourdhui = () => new Date().toLocaleDateString('sv') // AAAA-MM-JJ

async function noter() {
  const lieu = connus.value.find((m) => normaliser(m) === normaliser(magasin.value)) ?? magasin.value.trim()
  const phrase = comparaison.value
  await noterReleve(scanne.value.id, { date: aujourdhui(), magasin: lieu, prix: vu.value })
  magasin.value = lieu // reste proposé pour le produit suivant
  note.value = `Enregistré : ${euros(vu.value)} € à ${lieu}. ${phrase}`
  saisie.value = ''
  prixLus.value = []
  lecture.value = ''
  await charger()
}
async function photographierPrix(e) {
  const [fichier] = e.target.files
  e.target.value = ''
  if (!fichier) return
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
    <h1>Prix</h1>
    <p v-if="pret && !produits.length" class="discret">Aucun ticket enregistré. Commence par l'onglet Tickets.</p>
    <template v-if="produits.length">
      <button v-if="!scan && !code" class="principal scan" @click="scanner">Scanner un code-barres</button>
      <Scanner v-if="scan" @code="codeLu" @fermer="scan = false" />
      <div v-if="code" ref="resultat" class="carte scanne" tabindex="-1" aria-label="Produit scanné">
        <template v-if="scanne">
          <header class="titre"><h2>{{ scanne.nom }}</h2><Fermer @click="code = ''" /></header>
          <p v-if="normaliser(scanne.ticket) !== normaliser(scanne.nom)"><small>Sur le ticket : {{ scanne.ticket }}</small></p>
          <button v-if="nomPropose" type="button" class="nom-propose" @click="adopterNom">
            <span class="nom"><small>Renommer d'après Open Food Facts</small>{{ nomPropose }}</span>
          </button>
          <div class="tuiles">
            <p>Dernier achat <b>{{ euros(scanne.achats[0].prix) }} €</b><small>{{ scanne.achats[0].magasin }}, {{ jour(scanne.achats[0].date) }}</small></p>
            <p class="bon">
              {{ meilleur.recent ? 'Meilleur prix, 30 jours' : 'Meilleur prix, plus ancien' }}
              <b>{{ euros(meilleur.achat.prix) }} €</b><small>{{ meilleur.achat.magasin }}, {{ jour(meilleur.achat.date) }}{{ meilleur.achat.vu ? ', vu en rayon' : '' }}</small>
            </p>
          </div>
          <form class="releve" @submit.prevent="noter">
            <label class="bouton" :class="{ inactif: lecture === 'Lecture du prix…' }">Photographier l'étiquette
              <input type="file" accept="image/*" capture="environment" class="cache" :disabled="lecture === 'Lecture du prix…'" @change="photographierPrix" />
            </label>
            <p role="status" class="etat">{{ lecture }}</p>
            <div v-if="prixLus.length > 1" class="puces" role="group" aria-label="Prix lus sur la photo">
              <button v-for="c in prixLus" :key="c" type="button" :aria-pressed="vu === c" @click="saisie = euros(c)">{{ euros(c) }} €</button>
            </div>
            <label>Prix vu en rayon (€) <input v-model="saisie" inputmode="decimal" autocomplete="off" @input="note = ''" /></label>
            <label>Magasin <input v-model="magasin" list="magasins" placeholder="Ex. : Lidl Persan" autocomplete="off" /></label>
            <datalist id="magasins"><option v-for="m in connus" :key="m" :value="m"></option></datalist>
            <div v-if="connus.length" class="puces" role="group" aria-label="Magasins récents">
              <button v-for="m in connus.slice(0, 3)" :key="m" type="button" :aria-pressed="magasin === m" @click="magasin = m">{{ m }}</button>
            </div>
            <p role="status" class="etat">{{ note || [comparaison, vu > 0 && !magasin.trim() && 'Choisis le magasin pour enregistrer.'].filter(Boolean).join(' ') }}</p>
            <button class="principal" :disabled="!(vu > 0) || !magasin.trim()">Enregistrer ce prix</button>
          </form>
        </template>
        <template v-else>
          <header class="titre"><h2>{{ connu ? connu.nom : 'Code inconnu' }}</h2><Fermer @click="code = ''" /></header>
          <p v-if="connu"><small>{{ [connu.marque, connu.quantite].filter(Boolean).join(', ') }} · d'après Open Food Facts</small></p>
          <p>{{ proposes.length ? "C'est lequel sur tes tickets ?" : 'Choisis le produit de tes tickets.' }} Une seule fois, l'appli s'en souviendra. <small>{{ code }}</small></p>
          <ul v-if="proposes.length" class="proposes">
            <li v-for="p in proposes" :key="p.id">
              <button type="button" @click="relier(p)"><span class="nom">{{ p.nom }}</span><b class="nombre">{{ euros(p.achats[0].prix) }} €</b></button>
            </li>
          </ul>
          <form class="releve" @submit.prevent="relier(aRelier)">
            <label>{{ proposes.length ? 'Un autre produit' : 'Produit' }} <input v-model="nomCherche" list="produits-connus" placeholder="Tape une partie du nom" autocomplete="off" /></label>
            <datalist id="produits-connus"><option v-for="x in produits" :key="x.id" :value="x.nom">{{ euros(x.achats[0].prix) }} €</option></datalist>
            <button :class="{ principal: !proposes.length }" :disabled="!aRelier">C'est ce produit</button>
          </form>
        </template>
        <Nutrition :code="code" />
        <button v-if="scanne" type="button" class="lien" @click="detacher">Ce n'est pas ce produit</button>
        <button type="button" @click="scanner">Scanner un autre produit</button>
      </div>

      <h2>Ce qui a bougé</h2>
      <div class="onglets" role="group" aria-label="Changements de prix">
        <button v-for="(titre, v) in VUES" :key="v" :aria-pressed="vue === v" @click="choix = v; toutVoir = false">{{ titre }} <small>{{ bouge[v].length }}</small></button>
      </div>
      <p v-if="!bouge[vue].length" class="discret">{{ VIDES[vue] }}</p>
      <ul class="hausses">
        <li v-for="m in visibles" :key="m.produit.id">
          <button class="ligne" aria-haspopup="dialog" @click="ouvert = m.produit.id; cible = ''">
            <span class="nom">{{ m.produit.nom }}
              <small v-if="vue === 'ecarts'">Le moins cher : {{ m.magasins[0].magasin }}, {{ euros(m.magasins[0].prix) }} €</small>
              <small v-else>{{ m.dernier.magasin }}, {{ jour(m.precedent.date) }} → {{ jour(m.dernier.date) }}</small>
            </span>
            <span v-if="vue === 'ecarts'" class="nombre"><span class="badge">{{ euros(m.ecart) }} € d'écart</span></span>
            <span v-else class="nombre">
              <span>{{ euros(m.precedent.prix) }} → <b>{{ euros(m.dernier.prix) }} €</b></span>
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
            <span class="nom">{{ x.nom }}<small>{{ x.achats[0].magasin }}, {{ jour(x.achats[0].date) }}</small></span>
            <span class="nombre"><b>{{ euros(x.achats[0].prix) }} €</b>
              <span v-if="evolution(x)" class="badge" :class="{ hausse: evolution(x).hausse }">{{ evolution(x).texte }}</span>
            </span>
          </button>
        </li>
      </ul>
      </section>

      <dialog v-if="p" class="fenetre" aria-labelledby="titre-fenetre" @vue:mounted="({ el }) => el.showModal()" @close="ouvert = null" @click.self="$event.target.close()">
        <div>
          <header class="titre">
            <h2 id="titre-fenetre">{{ p.nom }}</h2>
            <Fermer @click="$event.target.closest('dialog').close()" />
          </header>
          <div class="fiche">
            <p v-if="normaliser(p.ticket) !== normaliser(p.nom)"><small>Sur le ticket : {{ p.ticket }}</small></p>
            <PrixProduit :produit="p" @change="charger" />
            <Nutrition v-if="p.code" :code="p.code" />
            <details>
            <summary>Corriger ce produit</summary>
            <div class="fiche">
            <label>Rayon
              <select :value="p.rayon" @change="changerRayon(p, $event)">
                <option v-for="(emoji, x) in RAYONS" :key="x" :value="x">{{ emoji }} {{ x }}</option>
              </select>
              <small v-if="p.devine">{{ p.rayon === 'À classer' ? "Rayon inconnu : choisis-le, l'appli s'en souvient." : "Deviné d'après le nom. Corrige-le si besoin." }}</small>
            </label>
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
