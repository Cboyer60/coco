<script setup>
import { computed, ref, watch } from 'vue'
import { NUTRIMENTS, fiche } from '../suggestions.js'

const { code } = defineProps({ code: { type: String, required: true } })
const f = ref(null)
const cherche = ref(true)
watch(() => code, async (c) => {
  f.value = null
  cherche.value = true
  const lue = await fiche(c).catch(console.error)
  if (c !== code) return
  f.value = lue ?? null
  cherche.value = false
}, { immediate: true })
const lignes = computed(() => NUTRIMENTS.map(([nom, unite], i) => ({ nom, unite, valeur: f.value?.valeurs[i] })).filter((l) => l.valeur))
const nombre = (v) => Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
</script>

<template>
  <details v-if="f && (lignes.length || f.nutriscore)" class="nutrition">
    <summary>Valeurs nutritionnelles <span v-if="f.nutriscore" class="nutriscore" role="img" :aria-label="`Nutri-Score ${f.nutriscore}`"><i v-for="n in 'ABCDE'" :key="n" :class="[n, { ici: n === f.nutriscore }]">{{ n }}</i></span></summary>
    <table v-if="lignes.length">
      <caption>Pour 100 g ou 100 ml</caption>
      <tbody>
        <tr v-for="l in lignes" :key="l.nom"><th scope="row">{{ l.nom }}</th><td class="nombre">{{ nombre(l.valeur) }} {{ l.unite }}</td></tr>
      </tbody>
    </table>
    <p><small>{{ f.nom }}, d'après Open Food Facts. Saisi par des bénévoles : en cas de doute, l'emballage fait foi.</small></p>
  </details>
  <p v-if="!cherche && !f?.nutriscore"><small>Pas de Nutri-Score pour ce code-barres dans les fiches Open Food Facts de l'appli.</small></p>
</template>
