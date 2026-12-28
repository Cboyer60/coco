<script setup>
defineProps({ de: { type: String, required: true } }) // ce qu'on compte, pour les lecteurs d'écran
const n = defineModel({ type: Number, default: null })
function taper(e) {
  const v = Number(e.target.value)
  if (Number.isInteger(v) && v > 0 && v < 100) n.value = v
  else e.target.value = n.value ?? ''
}
</script>

<template>
  <span class="compteur" role="group" :aria-label="de">
    <button type="button" :disabled="!(n > 1)" :aria-label="`Un de moins, ${de}`" @click="n--">−</button>
    <input :value="n" inputmode="numeric" autocomplete="off" :aria-label="de" @focus="$event.target.select()" @change="taper" />
    <button type="button" :disabled="n > 98" :aria-label="`Un de plus, ${de}`" @click="n = (n ?? 0) + 1">+</button>
  </span>
</template>
