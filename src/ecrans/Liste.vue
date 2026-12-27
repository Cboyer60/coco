<script setup>
import { computed, onMounted, ref } from 'vue'
import { euros } from '../controle.js'
import { db, normaliser, produitsAvecAchats } from '../db.js'
import { RAYONS, parRayon } from '../rayons.js'

const produits = ref([])
const liste = ref([])
const saisie = ref('')

const charger = async () => (liste.value = await db.liste.toArray())
onMounted(async () => {
  produits.value = await produitsAvecAchats()
  await charger()
})

const parId = computed(() => new Map(produits.value.map((p) => [p.id, p])))
const prix = (x) => parId.value.get(x.produitId)?.achats[0].prix
const nom = (x) => parId.value.get(x.produitId)?.nom ?? x.texte
const total = computed(() => liste.value.reduce((s, x) => s + (prix(x) ?? 0) * x.quantite, 0))
const sansPrix = computed(() => liste.value.filter((x) => prix(x) === undefined).length)
const pris = computed(() => liste.value.filter((x) => x.coche))
// Dans l'ordre des rayons, pour ne pas revenir sur ses pas.
const groupes = computed(() => parRayon(liste.value.filter((x) => !x.coche)
  .map((x) => ({ ...x, rayon: parId.value.get(x.produitId)?.rayon ?? 'À classer' }))))
const blocs = computed(() => [
  ...groupes.value.map(([r, l]) => [`${RAYONS[r]} ${r === 'À classer' ? 'Autres articles' : r}`, l]),
  ...(pris.value.length ? [[`Dans le panier (${pris.value.length})`, pris.value]] : []),
])
const fois = (p) => new Set(p.achats.map((a) => a.ticketId)).size
const habituels = computed(() => {
  const dedans = new Set(liste.value.map((x) => x.produitId))
  return produits.value.filter((p) => !dedans.has(p.id)).sort((a, b) => fois(b) - fois(a)).slice(0, 8)
})

async function ajouter(brut) {
  const texte = brut.trim()
  if (!texte) return
  const p = produits.value.find((x) => x.nom === texte) ?? produits.value.find((x) => normaliser(x.nom) === normaliser(texte))
  const deja = p && liste.value.find((x) => x.produitId === p.id && !x.coche)
  if (deja) await db.liste.update(deja.id, { quantite: deja.quantite + 1 })
  else await db.liste.add({ produitId: p?.id ?? null, texte, quantite: 1, coche: false })
  await charger()
}
async function changer(x, modif) {
  await db.liste.update(x.id, modif)
  await charger()
}
async function retirer(ids) {
  await db.liste.bulkDelete(ids)
  await charger()
}
</script>

<template>
  <section>
    <h1>Liste</h1>
    <form class="ajout" @submit.prevent="ajouter(saisie); saisie = ''">
      <input v-model="saisie" list="connus" placeholder="Ajouter un article" aria-label="Ajouter un article" autocomplete="off" />
      <datalist id="connus">
        <option v-for="p in produits" :key="p.id" :value="p.nom">{{ euros(p.achats[0].prix) }} €</option>
      </datalist>
      <button class="principal">Ajouter</button>
    </form>
    <p v-if="!liste.length" class="discret">
      {{ produits.length ? 'Ta liste est vide. Touche un produit habituel ou tape un article.' : "Ta liste est vide. Tape un article, ou ajoute d'abord un ticket pour retrouver tes produits." }}
    </p>
    <template v-if="habituels.length">
      <h2>Achetés souvent</h2>
      <div class="puces">
        <button v-for="p in habituels" :key="p.id" :aria-label="`Ajouter ${p.nom}`" @click="ajouter(p.nom)"><span class="court">+ {{ p.nom }}</span></button>
      </div>
    </template>
    <template v-if="liste.length">
      <p class="estime">
        {{ pris.length }} sur {{ liste.length }} pris · Total estimé : <b>{{ euros(total) }} €</b>
        <small v-if="sansPrix"> · {{ sansPrix }} article{{ sansPrix > 1 ? 's' : '' }} sans prix connu</small>
      </p>
      <template v-for="[titre, articles] in blocs" :key="titre">
      <h2>{{ titre }}</h2>
      <ul class="courses">
        <li v-for="x in articles" :key="x.id" :class="{ fait: x.coche }">
          <label>
            <input type="checkbox" :checked="x.coche" @change="changer(x, { coche: $event.target.checked })" />
            <span class="nom">{{ nom(x) }}<small>{{ prix(x) === undefined ? 'prix inconnu' : `${euros(prix(x) * x.quantite)} €` }}</small></span>
          </label>
          <button v-if="x.quantite > 1" :aria-label="`Un de moins, ${nom(x)}`" @click="changer(x, { quantite: x.quantite - 1 })">−</button>
          <button v-else :aria-label="`Retirer ${nom(x)}`" @click="retirer([x.id])">×</button>
          <span class="nombre quantite">{{ x.quantite }}</span>
          <button :aria-label="`Un de plus, ${nom(x)}`" @click="changer(x, { quantite: x.quantite + 1 })">+</button>
        </li>
      </ul>
      </template>
      <button v-if="pris.length" class="retirer-pris" @click="retirer(pris.map((x) => x.id))">Retirer les articles cochés</button>
      <p class="discret">Prix du dernier achat, tous magasins confondus.</p>
    </template>
  </section>
</template>
