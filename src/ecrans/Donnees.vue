<script setup>
import { onMounted, ref } from 'vue'
import { euros, jour } from '../controle.js'
import { db, exporter, restaurer, supprimerTicket } from '../db.js'

const tickets = ref([])
const message = ref('')
const charger = async () => (tickets.value = await db.tickets.orderBy('date').reverse().toArray())
onMounted(charger)

async function sauvegarder() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await exporter())], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `mes-tickets-${new Date().toLocaleDateString('sv')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
async function choisir(e) {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f || !confirm('Remplacer toutes les données de cet appareil par celles de la sauvegarde ?')) return
  try {
    await restaurer(await f.text())
    message.value = 'Sauvegarde restaurée.'
  } catch (err) {
    console.error(err)
    message.value = "Ce fichier n'est pas une sauvegarde valide. Tes données n'ont pas changé."
  }
  await charger()
}
async function supprimer(t) {
  if (!confirm(`Supprimer le ticket ${t.magasin} du ${jour(t.date)} ? Ses prix quitteront l'historique.`)) return
  await supprimerTicket(t.id)
  await charger()
}
</script>

<template>
  <section>
    <h1>Données</h1>
    <p>Tout est sur cet appareil, et le navigateur peut l'effacer. Garde une sauvegarde ailleurs.</p>
    <div class="actions gauche">
      <button class="principal" @click="sauvegarder">Télécharger une sauvegarde</button>
      <label class="bouton">Restaurer une sauvegarde
        <input type="file" accept="application/json,.json" class="cache" @change="choisir" />
      </label>
    </div>
    <p role="status">{{ message }}</p>
    <h2>Tickets enregistrés ({{ tickets.length }})</h2>
    <p v-if="!tickets.length" class="discret">Aucun ticket.</p>
    <ul class="tickets">
      <li v-for="t in tickets" :key="t.id">
        <span class="nom">{{ t.magasin }}<small> · {{ jour(t.date) }}</small></span>
        <span class="nombre">{{ euros(t.total) }} €</span>
        <button :aria-label="`Supprimer le ticket ${t.magasin} du ${jour(t.date)}`" @click="supprimer(t)">Supprimer</button>
      </li>
    </ul>
  </section>
</template>
