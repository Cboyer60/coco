<script setup>
import { computed, onMounted, ref } from 'vue'
import { euros, jour } from '../controle.js'
import { fusionner, hausses, normaliser, produitsAvecAchats, renommer } from '../db.js'

const produits = ref([])
const pret = ref(false)
const recherche = ref('')
const ouvert = ref(null)
const cible = ref('')

async function charger() {
  produits.value = await produitsAvecAchats()
  pret.value = true
}
onMounted(charger)

const enHausse = computed(() => hausses(produits.value))
const trouves = computed(() => produits.value.filter((p) => normaliser(p.nom).includes(normaliser(recherche.value))))
const pourcent = (h) => `+${((h.ecart / h.precedent.prix) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`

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
