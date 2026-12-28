<script setup>
import { couleurDe } from '../magasins.js'

defineProps({ magasin: { type: String, required: true } })
</script>

<template>
  <span class="point" :style="{ background: couleurDe(magasin) }" aria-hidden="true"></span>
</template>
