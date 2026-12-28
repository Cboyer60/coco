<script setup>
import { ref } from 'vue'
import { relierCode } from '../db.js'
import { trouverFiches } from '../suggestions.js'
import Icone from './Icone.vue'
import Scanner from './Scanner.vue'

// pris : codes-barres déjà reliés à d'autres produits, à ne pas leur retirer.
const { produit, pris } = defineProps({ produit: { type: Object, required: true }, pris: { type: Set, required: true } })
const emit = defineEmits(['change'])
const fiches = ref(null)
const etat = ref('')
const scan = ref(false)

async function chercher() {
  etat.value = 'Recherche…'
  await new Promise((r) => setTimeout(r, 50)) // laisse le message s'afficher : la première recherche prépare toutes les fiches
  try {
    fiches.value = (await trouverFiches(produit)).filter((f) => !pris.has(f.code))
    etat.value = fiches.value.length ? '' : "Aucune fiche ressemblante. Scanne l'emballage."
  } catch (e) {
    console.error(e)
    etat.value = "La recherche n'a pas marché. Ouvre l'application une fois avec du réseau."
  }
}
async function relier(code) {
  scan.value = false
  if (pris.has(code) && !confirm('Ce code-barres est déjà relié à un autre de tes produits. Le mettre sur celui-ci ?')) return
  await relierCode(produit.id, code)
  emit('change')
}
function aucune() {
  fiches.value = []
  etat.value = "Pour le bon score, scanne l'emballage."
}
</script>

<template>
  <Scanner v-if="scan" @vue:mounted="({ el }) => el.scrollIntoView({ block: 'center' })" @code="relier" @fermer="scan = false" />
  <template v-else>
    <p><b>Nutri-Score</b> <small>Le code-barres donne le produit exact.</small></p>
    <div class="deux">
      <button type="button" class="principal scan-ici" @click="scan = true"><Icone nom="code" />Scanner l'emballage</button>
      <button v-if="!fiches" type="button" :disabled="!!etat" @click="chercher">Chercher par nom</button>
    </div>
  </template>
  <p role="status" class="etat">{{ etat }}</p>
  <div v-if="fiches?.length" class="trouvees">
    <p><b>C'est lequel ?</b> <small>Compare la marque et le poids avec l'emballage.</small></p>
    <ul class="proposes">
      <li v-for="f in fiches" :key="f.code">
        <button type="button" @click="relier(f.code)"><span class="nom">{{ f.nom }}<small>{{ [f.marque, f.quantite].filter(Boolean).join(', ') || 'marque inconnue' }}</small></span></button>
      </li>
      <li><button type="button" @click="aucune">Aucun de ceux-là</button></li>
    </ul>
  </div>
</template>
