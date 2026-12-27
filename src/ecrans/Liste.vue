<script setup>
import { computed, onMounted, ref } from 'vue'
import { euros } from '../controle.js'
import { db, normaliser, produitsAvecAchats } from '../db.js'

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
const triee = computed(() => [...liste.value].sort((a, b) => a.coche - b.coche || a.id - b.id))

async function ajouter() {
  const texte = saisie.value.trim()
  if (!texte) return
  const p = produits.value.find((x) => x.nom === texte) ?? produits.value.find((x) => normaliser(x.nom) === normaliser(texte))
  const deja = p && liste.value.find((x) => x.produitId === p.id && !x.coche)
  if (deja) await db.liste.update(deja.id, { quantite: deja.quantite + 1 })
  else await db.liste.add({ produitId: p?.id ?? null, texte, quantite: 1, coche: false })
  saisie.value = ''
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
    <form class="ajout" @submit.prevent="ajouter">
      <input v-model="saisie" list="connus" placeholder="Ajouter un article" aria-label="Ajouter un article" autocomplete="off" />
      <datalist id="connus">
        <option v-for="p in produits" :key="p.id" :value="p.nom">{{ euros(p.achats[0].prix) }} €</option>
      </datalist>
      <button class="principal">Ajouter</button>
    </form>
    <p v-if="!liste.length" class="discret">Ta liste est vide. Les produits déjà achetés sont proposés pendant la saisie.</p>
    <template v-else>
      <p class="estime">
        Total estimé : <b>{{ euros(total) }} €</b>
        <small v-if="sansPrix"> · {{ sansPrix }} article{{ sansPrix > 1 ? 's' : '' }} sans prix connu</small>
      </p>
      <ul class="courses">
        <li v-for="x in triee" :key="x.id" :class="{ fait: x.coche }">
          <label>
            <input type="checkbox" :checked="x.coche" @change="changer(x, { coche: $event.target.checked })" />
            <span class="nom">{{ nom(x) }}</span>
          </label>
          <button :aria-label="`Un de moins, ${nom(x)}`" @click="x.quantite > 1 ? changer(x, { quantite: x.quantite - 1 }) : retirer([x.id])">−</button>
          <span class="nombre quantite">{{ x.quantite }}</span>
          <button :aria-label="`Un de plus, ${nom(x)}`" @click="changer(x, { quantite: x.quantite + 1 })">+</button>
          <span class="nombre montant">{{ prix(x) === undefined ? '–' : euros(prix(x) * x.quantite) }}</span>
        </li>
      </ul>
      <button v-if="liste.some((x) => x.coche)" @click="retirer(liste.filter((x) => x.coche).map((x) => x.id))">Retirer les articles cochés</button>
      <p class="discret">Prix du dernier achat, tous magasins confondus.</p>
    </template>
  </section>
</template>
