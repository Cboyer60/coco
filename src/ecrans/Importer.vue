<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { controler } from '../controle.js'
import { dejaImporte, nommer } from '../db.js'
import { lireTicket } from '../lecture/regles.js'
import Controle from './Controle.vue'

const emit = defineEmits(['enregistre'])
const aControler = ref([])
const etat = ref('')
const messages = ref([])
let numero = 0

async function importer(evenement) {
  const fichiers = [...evenement.target.files]
  evenement.target.value = '' // permet de rechoisir le même fichier
  if (!fichiers.length) return
  messages.value = []
  etat.value = 'Préparation…'
  let pdf
  try {
    pdf = await import('../lecture/pdf.js')
    for (const [i, f] of fichiers.entries()) {
      try {
        let ticket
        // Le total dit si la lecture est juste : sinon, on relit à une autre taille.
        for (const [essai, largeur] of pdf.LARGEURS.entries()) {
          const lu = lireTicket(await pdf.lirePdf(f, largeur, (p, n) => {
            etat.value = `Ticket ${i + 1} sur ${fichiers.length}, page ${p} sur ${n}${essai ? ', nouvelle lecture' : ''}`
          }))
          const bon = controler(lu).ok
          if (!ticket || bon) ticket = lu
          if (bon || !lu.enseigne) break
        }
        if (await dejaImporte(ticket)) messages.value.push(`${f.name} : déjà enregistré.`)
        else if (!ticket.enseigne || !ticket.lignes.length) messages.value.push(`${f.name} : ticket Leclerc non reconnu.`)
        else aControler.value.push({ cle: ++numero, ticket: await nommer(ticket) })
      } catch (e) {
        console.error(e)
        messages.value.push(`${f.name} : lecture impossible.`)
      }
    }
  } catch (e) {
    console.error(e)
    messages.value.push("L'outil de lecture n'a pas pu se charger. Ouvre l'application une fois avec du réseau.")
  } finally {
    await pdf?.fermerOcr()
    etat.value = ''
  }
}

function retirer(cle, enregistre) {
  aControler.value = aControler.value.filter((x) => x.cle !== cle)
  if (enregistre && !aControler.value.length && !etat.value) emit('enregistre')
}

// Les tickets en attente ne sont pas encore enregistrés : prévenir avant de fermer.
const prevenir = (e) => aControler.value.length && e.preventDefault()
onMounted(() => addEventListener('beforeunload', prevenir))
onBeforeUnmount(() => removeEventListener('beforeunload', prevenir))
</script>

<template>
  <section>
    <h1>Tickets</h1>
    <label class="bouton principal" :class="{ inactif: etat }">
      Choisir des tickets PDF
      <input type="file" accept="application/pdf,.pdf" multiple class="cache" :disabled="!!etat" @change="importer" />
    </label>
    <p role="status" class="etat">{{ etat }}</p>
    <ul v-if="messages.length" class="messages">
      <li v-for="m in messages" :key="m">{{ m }}</li>
    </ul>
    <p v-if="!aControler.length && !etat" class="discret">
      Les tickets Leclerc sont lus sur cet appareil. Rien n'est envoyé, et le PDF n'est pas gardé.
    </p>
    <template v-if="aControler.length">
      <p class="discret">{{ aControler.length }} à contrôler</p>
      <Controle v-for="x in aControler.slice(0, 1)" :key="x.cle" :ticket="x.ticket"
        @fini="retirer(x.cle, true)" @abandon="retirer(x.cle, false)" />
    </template>
  </section>
</template>
