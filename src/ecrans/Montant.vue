<script setup>
import { ref, watch } from 'vue'
import { euros, prixTape } from '../controle.js'

// Champ de prix. Le modèle est en centimes, null si ce qui est tapé n'est pas un prix.
const montant = defineModel({ type: Number, default: null })
const texte = ref(euros(montant.value))
watch(montant, (n) => { if (prixTape(texte.value) !== n) texte.value = euros(n) })
function taper(e) {
  texte.value = e.target.value
  montant.value = prixTape(texte.value)
}
const ranger = () => { if (montant.value !== null) texte.value = euros(montant.value) }
</script>

<template>
  <!-- Tout est sélectionné à l'entrée : taper remplace l'ancien prix, sans avoir à l'effacer. -->
  <input :value="texte" inputmode="decimal" autocomplete="off" @focus="$event.target.select()" @input="taper" @change="ranger" />
</template>
