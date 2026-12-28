<script setup>
import Fermer from './Fermer.vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { zoneDuCadre } from '../cadre.js'

const { forme } = defineProps({ forme: { type: String, required: true } }) // ticket ou etiquette
const emit = defineEmits(['photo', 'fermer'])
const fenetre = ref(null)
const video = ref(null)
const cadre = ref(null)
const pret = ref(false)
const apercu = ref('') // adresse de la photo prise, à garder ou à reprendre
const message = ref('')
let photo
let flux
let fini = false

async function filmer() {
  if (!navigator.mediaDevices) {
    message.value = "La caméra ne s'ouvre pas ici. Utilise l'appareil du téléphone."
    return
  }
  try {
    // La plus grande image possible : le texte d'un ticket est petit.
    flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } } })
    if (fini) return arreter() // fermé pendant la demande d'autorisation
    video.value.srcObject = flux
    await video.value.play()
    pret.value = true
  } catch (e) {
    if (fini) return
    console.error(e)
    arreter()
    message.value = e.name === 'NotAllowedError'
      ? "La caméra n'est pas autorisée pour ce site. Utilise l'appareil du téléphone."
      : "La caméra ne s'ouvre pas. Utilise l'appareil du téléphone."
  }
}
function arreter() {
  flux?.getTracks().forEach((t) => t.stop())
}

async function prendre() {
  const v = video.value
  const vue = v.getBoundingClientRect()
  const c = cadre.value.getBoundingClientRect()
  const z = zoneDuCadre({ l: v.videoWidth, h: v.videoHeight }, { l: vue.width, h: vue.height }, { x: c.x - vue.x, y: c.y - vue.y, l: c.width, h: c.height })
  const canvas = document.createElement('canvas')
  canvas.width = z.l
  canvas.height = z.h
  canvas.getContext('2d').drawImage(v, z.x, z.y, z.l, z.h, 0, 0, z.l, z.h)
  photo = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.95))
  canvas.width = canvas.height = 0 // Safari libère mal la mémoire des canvas
  if (photo && !fini) apercu.value = URL.createObjectURL(photo)
}
function reprendre() {
  URL.revokeObjectURL(apercu.value)
  apercu.value = ''
}
function choisir(e) {
  const [fichier] = e.target.files
  if (fichier) emit('photo', fichier)
}

onMounted(() => {
  fenetre.value.showModal()
  filmer()
})
onBeforeUnmount(() => {
  fini = true
  arreter()
  reprendre()
})
</script>

<template>
  <dialog ref="fenetre" class="appareil" aria-labelledby="titre-appareil" @close="emit('fermer')">
    <header class="titre">
      <h2 id="titre-appareil">{{ apercu ? 'Le texte est net ?' : forme === 'ticket' ? 'Place le ticket dans le cadre' : "Place l'étiquette dans le cadre" }}</h2>
      <Fermer @click="fenetre.close()" />
    </header>
    <div class="vue">
      <video ref="video" muted playsinline aria-label="Image de l'appareil photo"></video>
      <div v-show="pret" ref="cadre" class="cadre" :class="forme"></div>
      <img v-if="apercu" :src="apercu" alt="Photo prise" />
      <p role="status" class="etat">{{ message }}</p>
    </div>
    <div class="deux">
      <template v-if="apercu">
        <button @click="reprendre">Reprendre</button>
        <button class="principal" @click="emit('photo', photo)">Garder</button>
      </template>
      <template v-else>
        <label class="bouton">Appareil du téléphone
          <input type="file" accept="image/*" capture="environment" class="cache" @change="choisir" />
        </label>
        <button class="principal" :disabled="!pret" @click="prendre">Prendre la photo</button>
      </template>
    </div>
  </dialog>
</template>
