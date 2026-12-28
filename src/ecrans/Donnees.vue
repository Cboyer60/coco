<script setup>
import { computed, onMounted, ref } from 'vue'
import { euros, jour } from '../controle.js'
import { oublierLus } from '../dossier.js'
import { chargerMagasins } from '../magasins.js'
import Fermer from './Fermer.vue'
import Point from './Point.vue'
import ReglageMagasins from './ReglageMagasins.vue'
import { db, exporter, importerCorrespondances, lignesDe, nomBrut, normaliser, restaurer, supprimerTicket } from '../db.js'

const tickets = ref([])
const ouvert = ref(null) // ticket affiché en détail, avec ses lignes
const message = ref('')
const derniere = ref(localStorage.getItem('sauvegarde')) // date de la dernière demande
const bruts = ref([]) // produits qui portent encore leur nom de ticket
const messageCodes = ref('')
// Un groupe par magasin, celui du ticket le plus récent d'abord.
const parMagasin = computed(() => {
  const groupes = new Map()
  for (const t of tickets.value) groupes.set(t.magasin, [...(groupes.get(t.magasin) ?? []), t])
  return [...groupes]
})
async function charger() {
  await chargerMagasins()
  tickets.value = await db.tickets.orderBy('date').reverse().toArray()
  bruts.value = (await db.produits.toArray()).map((p) => p.nom).filter(nomBrut)
}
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
async function partager() {
  const text = `Mes tickets : trouve un nom lisible et le code-barres de ces produits.\n${bruts.value.join('\n')}`
  try {
    if (navigator.share) await navigator.share({ text })
    else {
      await navigator.clipboard.writeText(text)
      messageCodes.value = 'Liste copiée.'
    }
  } catch (err) {
    if (err.name === 'AbortError') return // menu refermé
    console.error(err)
    messageCodes.value = "Le partage n'a pas marché."
  }
}
async function importer(e) {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  try {
    const { relies, renommes } = await importerCorrespondances(await f.text())
    messageCodes.value = relies || renommes ? `Produits renommés : ${renommes}. Produits reliés à un code-barres : ${relies}.` : 'Rien de nouveau dans ce fichier.'
  } catch (err) {
    console.error(err)
    messageCodes.value = "Ce fichier n'est pas une liste de correspondances. Rien n'a changé."
  }
  await charger()
}
const ouvrir = async (t) => { ouvert.value = { ...t, lignes: await lignesDe(t.id) } }
async function supprimer(t) {
  if (!confirm(`Supprimer le ticket ${t.magasin} du ${jour(t.date)} ? Ses prix quitteront l'historique.`)) return
  await supprimerTicket(t.id)
  await charger()
}
</script>

<template>
  <section>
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
    <template v-if="tickets.length">
      <h2>Noms et codes-barres</h2>
      <p>{{ bruts.length }} produit{{ bruts.length > 1 ? 's' : '' }} avec un nom de ticket à rendre lisible. Partage la liste, puis importe le fichier reçu en retour. Seuls les noms partent, sans prix, date ni magasin.</p>
      <div class="entrees">
        <button :disabled="!bruts.length" @click="partager">Partager les noms</button>
        <label class="bouton">Importer le fichier reçu
          <input type="file" accept="application/json,.json" class="cache" @change="importer" />
        </label>
      </div>
      <p role="status">{{ messageCodes }}</p>
    </template>
    <h2>Magasins</h2>
    <ReglageMagasins @change="charger" />
    <h2>Tickets enregistrés ({{ tickets.length }})</h2>
    <p v-if="!tickets.length" class="discret">Aucun ticket.</p>
    <details v-for="([nom, siens], i) in parMagasin" :key="nom" class="groupe" :open="!i || null">
      <summary><Point :magasin="nom" /><b class="nom">{{ nom }}</b><span class="nombre">{{ siens.length }} ticket{{ siens.length > 1 ? 's' : '' }}<small>{{ euros(siens.reduce((s, t) => s + t.total, 0)) }} €</small></span></summary>
    <ul>
      <li v-for="t in siens" :key="t.id">
        <button class="voir" aria-haspopup="dialog" @click="ouvrir(t)">
          <span class="nom">{{ jour(t.date) }}<small>{{ t.nbArticles }} article{{ t.nbArticles > 1 ? 's' : '' }}</small></span>
          <span class="nombre">{{ euros(t.total) }} €</span>
        </button>
        <button :aria-label="`Supprimer le ticket ${t.magasin} du ${jour(t.date)}`" @click="supprimer(t)">Supprimer</button>
      </li>
    </ul>
    </details>
    <dialog v-if="ouvert" class="fenetre" aria-labelledby="titre-ticket" @vue:mounted="({ el }) => el.showModal()" @close="ouvert = null" @click.self="$event.target.close()">
      <div>
        <header class="titre">
          <h2 id="titre-ticket">{{ ouvert.magasin }}</h2>
          <Fermer @click="$event.target.closest('dialog').close()" />
        </header>
        <p>{{ jour(ouvert.date) }}{{ ouvert.heure && ` à ${ouvert.heure}` }}{{ ouvert.caisse && ` · caisse ${ouvert.caisse}` }}</p>
        <ul class="doublons">
          <li v-for="l in ouvert.lignes" :key="l.id" :class="{ remise: l.prix < 0 }">
            <span>{{ l.prix < 0 ? 'Remise' : l.nom }}
              <small v-if="l.prix < 0 && l.nom !== 'Remise'">{{ l.nom }}</small>
              <small v-if="l.kilo">{{ (l.poids / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 3 }) }} kg à {{ euros(l.kilo) }} €/kg</small>
              <small v-if="l.quantite > 1">{{ l.quantite }} × {{ euros(l.prix) }} €</small>
              <small v-if="l.lu && normaliser(l.lu) !== normaliser(l.nom)">Sur le ticket : {{ l.lu }}</small>
            </span>
            <span class="nombre">{{ euros(l.quantite * l.prix) }} €</span>
          </li>
          <li><b>Total, {{ ouvert.nbArticles }} article{{ ouvert.nbArticles > 1 ? 's' : '' }}</b><b class="nombre">{{ euros(ouvert.total) }} €</b></li>
        </ul>
      </div>
    </dialog>
    <p class="discret">
      Noms et valeurs nutritionnelles des produits scannés : <a href="https://fr.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, sous licence <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>. Extrait gardé dans l'appli : rien n'est envoyé quand tu scannes.
    </p>
  </section>
</template>
