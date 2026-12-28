<script setup>
import { ref } from 'vue'
import { normaliser, reglerMagasin, renommerMagasin, retirerMagasin } from '../db.js'
import { chargerMagasins, COULEURS, demanderMagasin, magasins } from '../magasins.js'
import Point from './Point.vue'

const emit = defineEmits(['change'])
const ouvert = ref('') // magasin dont on voit les réglages
const nom = ref('')

async function fini() {
  await chargerMagasins()
  emit('change')
}
async function regler(m, modif) {
  await reglerMagasin(m.nom, modif)
  await fini()
}
async function ajouter() {
  const nouveau = demanderMagasin(normaliser)
  if (nouveau) await regler({ nom: nouveau }, { cache: false })
}
function deplier(m) {
  ouvert.value = ouvert.value === m.nom ? '' : m.nom
  nom.value = m.nom
}
async function renommer(m) {
  const nouveau = nom.value.trim()
  if (magasins.value.some((x) => x.nom === nouveau) && !confirm(`« ${nouveau} » existe déjà. Réunir les deux magasins ? Cette action ne peut pas être annulée.`)) return
  await renommerMagasin(m.nom, nouveau)
  if (localStorage.getItem('magasin-liste') === m.nom) localStorage.setItem('magasin-liste', nouveau)
  ouvert.value = ''
  await fini()
}
async function retirer(m) {
  await retirerMagasin(m.nom)
  await fini()
}
</script>

<template>
  <ul class="reglages">
    <li v-for="m in magasins" :key="m.nom">
      <button type="button" class="voir" :aria-expanded="ouvert === m.nom" @click="deplier(m)">
        <Point :magasin="m.nom" />
        <span class="nom">{{ m.nom }}<small>{{ m.tickets ? `${m.tickets} ticket${m.tickets > 1 ? 's' : ''}` : 'aucun ticket' }}</small></span>
        <span class="fleche" aria-hidden="true">▾</span>
      </button>
      <label class="affiche"><input type="checkbox" :checked="!m.cache" :aria-label="`Afficher ${m.nom} dans la liste`" @change="regler(m, { cache: !$event.target.checked })" /> Afficher</label>
      <div v-if="ouvert === m.nom" class="detail">
        <div class="couleurs" role="group" :aria-label="`Couleur de ${m.nom}`">
          <button v-for="(code, c) in COULEURS" :key="c" type="button" :aria-label="c" :aria-pressed="m.couleur === c" :style="{ background: code }" @click="regler(m, { couleur: c })">{{ m.couleur === c ? '✓' : '' }}</button>
        </div>
        <form class="ajout" @submit.prevent="renommer(m)">
          <input v-model="nom" :aria-label="`Nom de ${m.nom}`" autocomplete="off" enterkeyhint="done" />
          <button :disabled="!nom.trim() || nom.trim() === m.nom">Renommer</button>
        </form>
        <small>Le nom change aussi sur ses tickets et ses prix. Les prochains suivront, si le ticket indique la ville.</small>
        <button v-if="!m.utilise" type="button" @click="retirer(m)">Retirer ce magasin</button>
      </div>
    </li>
  </ul>
  <button type="button" class="suite" @click="ajouter">Ajouter un magasin</button>
</template>
