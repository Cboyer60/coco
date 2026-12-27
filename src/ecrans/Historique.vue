<script setup>
import { computed, onMounted, ref } from 'vue'
import { centimes, euros, jour } from '../controle.js'
import { fusionner, hausses, meilleurPrix, normaliser, produitsAvecAchats, relierCode, renommer } from '../db.js'
import Scanner from './Scanner.vue'

const produits = ref([])
const pret = ref(false)
const recherche = ref('')
const ouvert = ref(null)
const cible = ref('')
const scan = ref(false)
const code = ref('') // dernier code scanné
const vu = ref(null) // prix relevé en rayon, en centimes

async function charger() {
  produits.value = await produitsAvecAchats()
  pret.value = true
}
onMounted(charger)

const enHausse = computed(() => hausses(produits.value))
const trouves = computed(() => produits.value.filter((p) => normaliser(p.nom).includes(normaliser(recherche.value))))
const pourcent = (h) => `+${((h.ecart / h.precedent.prix) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
const scanne = computed(() => code.value && produits.value.find((p) => p.code === code.value))
const meilleur = computed(() => scanne.value && meilleurPrix(scanne.value.achats))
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

function codeLu(c) {
  scan.value = false
  code.value = c
  cible.value = ''
  vu.value = null
}
async function relier() {
  await relierCode(cible.value, code.value)
  cible.value = ''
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
          <p>Dernier achat : <b>{{ euros(scanne.achats[0].prix) }} €</b><small> · {{ scanne.achats[0].magasin }}, {{ jour(scanne.achats[0].date) }}</small></p>
          <p>
            {{ meilleur.recent ? 'Meilleur prix sur 30 jours' : 'Meilleur prix, plus ancien que 30 jours' }} :
            <b>{{ euros(meilleur.achat.prix) }} €</b><small> · {{ meilleur.achat.magasin }}, {{ jour(meilleur.achat.date) }}</small>
          </p>
          <label>Prix vu en rayon (€) <input :value="euros(vu)" inputmode="decimal" @change="vu = centimes($event.target.value)" /></label>
          <p role="status" class="etat">{{ comparaison }}</p>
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

      <h2>A augmenté depuis l'achat précédent</h2>
      <p v-if="!enHausse.length" class="discret">Aucune hausse trouvée. Il faut avoir acheté un produit au moins deux fois.</p>
      <ul class="hausses">
        <li v-for="h in enHausse" :key="h.produit.id">
          <span class="nom">{{ h.produit.nom }}</span>
          <span class="nombre">{{ euros(h.precedent.prix) }} → <b>{{ euros(h.dernier.prix) }} €</b></span>
          <small>
            {{ h.precedent.magasin }} {{ jour(h.precedent.date) }} → {{ h.autreMagasin ? h.dernier.magasin : '' }} {{ jour(h.dernier.date) }}
            <em v-if="h.autreMagasin">autre magasin</em>
          </small>
          <small class="nombre">{{ pourcent(h) }}</small>
        </li>
      </ul>

      <h2>Tous les produits</h2>
      <input v-model="recherche" type="search" placeholder="Chercher un produit" aria-label="Chercher un produit" />
      <ul class="produits">
        <li v-for="p in trouves" :key="p.id">
          <button class="ligne" :aria-expanded="ouvert === p.id" @click="ouvert = ouvert === p.id ? null : p.id; cible = ''">
            <span class="nom">{{ p.nom }}</span>
            <span class="nombre">{{ euros(p.achats[0].prix) }} €</span>
          </button>
          <div v-if="ouvert === p.id" class="fiche">
            <table>
              <thead><tr><th>Date</th><th>Magasin</th><th class="nombre">Prix</th></tr></thead>
              <tbody>
                <tr v-for="(a, i) in p.achats" :key="i">
                  <td>{{ jour(a.date) }}</td>
                  <td>{{ a.magasin }}</td>
                  <td class="nombre">{{ a.quantite > 1 ? `${a.quantite} × ` : '' }}{{ euros(a.prix) }} €</td>
                </tr>
              </tbody>
            </table>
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
    </template>
  </section>
</template>
