<script setup>
import { computed, onMounted, ref } from 'vue'
import { centimes, euros, jour } from '../controle.js'
import { classer, ecartPrix, fusionner, hausses, meilleurPrix, normaliser, noterReleve, produitsAvecAchats, relierCode, renommer, retirerReleve, tousLesPrix } from '../db.js'
import { RAYONS, parRayon } from '../rayons.js'
import Scanner from './Scanner.vue'

const produits = ref([])
const pret = ref(false)
const recherche = ref('')
const filtre = ref('') // rayon affiché seul
const ouvert = ref(null)
const cible = ref('')
const scan = ref(false)
const code = ref('') // dernier code scanné
const saisie = ref('') // prix vu en rayon, tel que tapé
const vu = computed(() => centimes(saisie.value))
const magasin = ref('')
const note = ref('') // confirmation après enregistrement

async function charger() {
  produits.value = await produitsAvecAchats()
  pret.value = true
}
onMounted(charger)

const enHausse = computed(() => hausses(produits.value))
const trouves = computed(() => produits.value.filter((p) => normaliser(p.nom).includes(normaliser(recherche.value))))
const rayons = computed(() => parRayon(produits.value))
const groupes = computed(() => parRayon(trouves.value).filter(([r]) => !filtre.value || r === filtre.value))
const evolution = (p) => {
  const ecart = ecartPrix(p)?.ecart
  return ecart ? { hausse: ecart > 0, texte: `${ecart > 0 ? '▲ +' : '▼ −'}${euros(Math.abs(ecart))} €` } : null
}
const pourcent = (h) => `+${((h.ecart / h.precedent.prix) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
const scanne = computed(() => code.value && produits.value.find((p) => p.code === code.value))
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
  await charger()
}
async function oublier(p, r) {
  if (!confirm(`Supprimer le prix ${euros(r.prix)} € vu à ${r.magasin} le ${jour(r.date)} ?`)) return
  await retirerReleve(p.id, r)
  await charger()
}
function codeLu(c) {
  note.value = ''
  scan.value = false
  code.value = c
  cible.value = ''
  saisie.value = ''
}
async function relier() {
  await relierCode(cible.value, code.value)
  cible.value = ''
  await charger()
}

async function changerRayon(p, e) {
  await classer(p.id, e.target.value)
  filtre.value = '' // sinon le produit disparaît de l'écran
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
  cible.value = ''
  await charger()
}
</script>

<template>
  <section>
    <h1>Prix</h1>
    <p v-if="pret && !produits.length" class="discret">Aucun ticket enregistré. Commence par l'onglet Tickets.</p>
    <template v-if="produits.length">
      <button v-if="!scan" class="principal" @click="scan = true; code = ''; ouvert = null">Scanner un code-barres</button>
      <Scanner v-else @code="codeLu" @fermer="scan = false" />
      <div v-if="code" class="carte scanne">
        <template v-if="scanne">
          <h2>{{ scanne.nom }}</h2>
          <div class="tuiles">
            <p>Dernier achat <b>{{ euros(scanne.achats[0].prix) }} €</b><small>{{ scanne.achats[0].magasin }}, {{ jour(scanne.achats[0].date) }}</small></p>
            <p class="bon">
              {{ meilleur.recent ? 'Meilleur prix, 30 jours' : 'Meilleur prix, plus ancien' }}
              <b>{{ euros(meilleur.achat.prix) }} €</b><small>{{ meilleur.achat.magasin }}, {{ jour(meilleur.achat.date) }}{{ meilleur.achat.vu ? ', vu en rayon' : '' }}</small>
            </p>
          </div>
          <form class="releve" @submit.prevent="noter">
            <label>Prix vu en rayon (€) <input v-model="saisie" inputmode="decimal" autocomplete="off" @input="note = ''" /></label>
            <label>Magasin <input v-model="magasin" list="magasins" placeholder="Ex. : Lidl Persan" autocomplete="off" /></label>
            <datalist id="magasins"><option v-for="m in connus" :key="m" :value="m"></option></datalist>
            <p role="status" class="etat">{{ note || comparaison }}</p>
            <button class="principal" :disabled="!(vu > 0) || !magasin.trim()">Enregistrer ce prix</button>
          </form>
        </template>
        <template v-else>
          <p>Code {{ code }} inconnu. Les tickets ne donnent pas les codes-barres : indique une fois le produit, l'appli s'en souvient.</p>
          <label>Produit
            <select v-model="cible">
              <option value="">Choisir…</option>
              <option v-for="x in produits" :key="x.id" :value="x.id">{{ x.nom }}</option>
            </select>
          </label>
          <button :disabled="!cible" @click="relier">Relier</button>
        </template>
      </div>

      <h2>En hausse depuis l'achat précédent</h2>
      <p v-if="!enHausse.length" class="discret">Aucune hausse trouvée. Il faut avoir acheté un produit au moins deux fois.</p>
      <ul class="hausses">
        <li v-for="h in enHausse" :key="h.produit.id">
          <span class="nom">{{ h.produit.nom }}</span>
          <span class="nombre">{{ euros(h.precedent.prix) }} → <b>{{ euros(h.dernier.prix) }} €</b></span>
          <small>
            {{ h.precedent.magasin }} {{ jour(h.precedent.date) }} → {{ h.autreMagasin ? h.dernier.magasin : '' }} {{ jour(h.dernier.date) }}
            <em v-if="h.autreMagasin">autre magasin</em>
          </small>
          <span class="nombre"><span class="badge hausse">{{ pourcent(h) }}</span></span>
        </li>
      </ul>

      <h2>Tous les produits</h2>
      <input v-model="recherche" type="search" placeholder="Chercher un produit" aria-label="Chercher un produit" @input="filtre = ''" />
      <div class="puces" role="group" aria-label="Filtrer par rayon">
        <button :aria-pressed="!filtre" @click="filtre = ''">Tout <small>{{ produits.length }}</small></button>
        <button v-for="[r, l] in rayons" :key="r" :aria-pressed="filtre === r" @click="filtre = r; recherche = ''">
          <span aria-hidden="true">{{ RAYONS[r] }}</span> {{ r }} <small>{{ l.length }}</small>
        </button>
      </div>
      <p v-if="!groupes.length" class="discret">Aucun produit trouvé.</p>
      <section v-for="[r, l] in groupes" :key="r" class="groupe">
      <h3><span class="pastille" aria-hidden="true">{{ RAYONS[r] }}</span>{{ r }} <small>{{ l.length }}</small></h3>
      <ul class="produits">
        <li v-for="p in l" :key="p.id">
          <button class="ligne" :aria-expanded="ouvert === p.id" @click="ouvert = ouvert === p.id ? null : p.id; cible = ''">
            <span class="nom">{{ p.nom }}<small>{{ p.achats[0].magasin }}, {{ jour(p.achats[0].date) }}</small></span>
            <span class="nombre"><b>{{ euros(p.achats[0].prix) }} €</b>
              <span v-if="evolution(p)" class="badge" :class="{ hausse: evolution(p).hausse }">{{ evolution(p).texte }}</span>
            </span>
          </button>
          <div v-if="ouvert === p.id" class="fiche">
            <table>
              <thead><tr><th>Date</th><th>Magasin</th><th class="nombre">Prix</th></tr></thead>
              <tbody>
                <tr v-for="(a, i) in tousLesPrix(p)" :key="i">
                  <td>{{ jour(a.date) }}</td>
                  <td>{{ a.magasin }}<button v-if="a.vu" class="vu" :aria-label="`Supprimer le prix vu à ${a.magasin} le ${jour(a.date)}`" @click="oublier(p, a)">vu en rayon ×</button></td>
                  <td class="nombre">{{ a.quantite > 1 ? `${a.quantite} × ` : '' }}{{ euros(a.prix) }} €</td>
                </tr>
              </tbody>
            </table>
            <label>Rayon
              <select :value="p.rayon" @change="changerRayon(p, $event)">
                <option v-for="(emoji, x) in RAYONS" :key="x" :value="x">{{ emoji }} {{ x }}</option>
              </select>
              <small v-if="p.devine">{{ p.rayon === 'À classer' ? "Rayon inconnu : choisis-le, l'appli s'en souvient." : "Deviné d'après le nom. Corrige-le si besoin." }}</small>
            </label>
            <label>Nom <input :value="p.nom" @change="changerNom(p, $event)" /></label>
            <label>C'est le même produit que
              <select v-model="cible">
                <option value="">Choisir…</option>
                <option v-for="x in produits.filter((x) => x.id !== p.id)" :key="x.id" :value="x.id">{{ x.nom }}</option>
              </select>
            </label>
            <button :disabled="!cible" @click="reunir(p)">Réunir les deux</button>
          </div>
        </li>
      </ul>
      </section>
    </template>
  </section>
</template>
