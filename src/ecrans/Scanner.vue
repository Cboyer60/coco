<script setup>
import Fermer from './Fermer.vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { lireCode } from '../code.js'

const emit = defineEmits(['code', 'fermer'])
const video = ref(null)
const saisie = ref('')
const message = ref('')
let flux
let fini = false

async function filmer() {
  if (!globalThis.BarcodeDetector || !navigator.mediaDevices) {
    message.value = 'Ce navigateur ne lit pas les codes-barres. Tape les chiffres sous le code.'
    return
  }
  try {
    flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    if (fini) return arreter() // fermé pendant la demande d'autorisation
    video.value.srcObject = flux
    await video.value.play()
    const lecteur = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] })
    while (!fini) {
      const code = (await lecteur.detect(video.value)).map((x) => lireCode(x.rawValue)).find(Boolean)
      if (code && !fini) return emit('code', code)
      await new Promise((r) => setTimeout(r, 150))
    }
  } catch (e) {
    if (fini) return
    console.error(e)
    arreter()
    message.value = e.name === 'NotAllowedError'
      ? "L'appareil photo n'est pas autorisé pour ce site. Tape les chiffres sous le code."
      : 'Lecture par la caméra impossible. Tape les chiffres sous le code.'
  }
}
function arreter() {
  flux?.getTracks().forEach((t) => t.stop())
}
function valider() {
  const code = lireCode(saisie.value)
  if (code) emit('code', code)
  else message.value = 'Ce code est incomplet ou mal tapé.'
}
onMounted(filmer)
onBeforeUnmount(() => {
  fini = true
  arreter()
})
</script>

<template>
  <div class="carte scanner">
    <header class="titre"><h2>Scanner un code-barres</h2><Fermer @click="emit('fermer')" /></header>
    <video ref="video" muted playsinline aria-label="Image de l'appareil photo"></video>
    <p role="status" class="etat">{{ message }}</p>
    <form class="ajout" @submit.prevent="valider">
      <input v-model="saisie" inputmode="numeric" placeholder="Ou tape les chiffres" aria-label="Chiffres du code-barres" autocomplete="off" />
      <button>Valider</button>
    </form>
  </div>
</template>
