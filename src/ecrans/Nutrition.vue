<script setup>
import { computed, ref, watch } from 'vue'
import { NUTRIMENTS, fiche } from '../suggestions.js'

const { code } = defineProps({ code: { type: String, required: true } })
const f = ref(null)
watch(() => code, async (c) => {
  f.value = null
  const lue = await fiche(c).catch(console.error)
  if (c === code) f.value = lue ?? null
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
</template>
