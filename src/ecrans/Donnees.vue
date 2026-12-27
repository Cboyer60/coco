<script setup>
import { onMounted, ref } from 'vue'
import { euros, jour } from '../controle.js'
import { oublierLus } from '../dossier.js'
import { db, exporter, restaurer, supprimerTicket } from '../db.js'

const tickets = ref([])
const message = ref('')
const derniere = ref(localStorage.getItem('sauvegarde')) // date de la dernière demande
const charger = async () => (tickets.value = await db.tickets.orderBy('date').reverse().toArray())
onMounted(charger)

async function sauvegarder() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await exporter())], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `mes-tickets-${new Date().toLocaleDateString('sv')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  derniere.value = new Date().toLocaleDateString('sv')
  localStorage.setItem('sauvegarde', derniere.value)
  message.value = 'Sauvegarde lancée. Vérifie-la dans Téléchargements, puis copie-la ailleurs (Drive, mail).'
}
async function choisir(e) {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f || !confirm(`Remplacer les tickets de cet appareil (${tickets.value.length}), les prix et la liste par la sauvegarde ? Cette action ne peut pas être annulée.`)) return
  try {
    await restaurer(await f.text())
    message.value = 'Sauvegarde restaurée.'
    await oublierLus().catch(console.error)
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
    <p v-if="derniere" class="discret">Dernière sauvegarde demandée le {{ jour(derniere) }}.</p>
    <p v-else-if="tickets.length" class="verdict faux">Aucune sauvegarde pour l'instant.</p>
    <div class="entrees">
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
    <p class="discret">
      Noms et valeurs nutritionnelles des produits scannés : <a href="https://fr.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, sous licence <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>. Extrait gardé dans l'appli : rien n'est envoyé quand tu scannes.
    </p>
  </section>
</template>
