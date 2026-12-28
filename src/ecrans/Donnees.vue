<script setup>
import { onMounted, ref } from 'vue'
import { euros, jour } from '../controle.js'
import { oublierLus } from '../dossier.js'
import Fermer from './Fermer.vue'
import { db, exporter, importerCorrespondances, lignesDe, magasinsConnus, nomBrut, normaliser, renommerMagasin, restaurer, supprimerTicket } from '../db.js'

const tickets = ref([])
const ouvert = ref(null) // ticket affiché en détail, avec ses lignes
const message = ref('')
const derniere = ref(localStorage.getItem('sauvegarde')) // date de la dernière demande
const bruts = ref([]) // produits qui portent encore leur nom de ticket
const messageCodes = ref('')
const magasins = ref([])
const renomme = ref(null) // magasin dont on change le nom : { ancien, nom }
async function charger() {
  magasins.value = await magasinsConnus()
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
async function enregistrerNom() {
  const { ancien, nom } = renomme.value
  const deja = nom.trim() !== ancien && magasins.value.some((m) => m.nom === nom.trim())
  if (deja && !confirm(`« ${nom.trim()} » existe déjà. Réunir les deux magasins ? Cette action ne peut pas être annulée.`)) return
  await renommerMagasin(ancien, nom)
  if (localStorage.getItem('magasin-liste') === ancien) localStorage.setItem('magasin-liste', nom.trim())
  renomme.value = null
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
    <template v-if="magasins.length">
      <h2>Magasins ({{ magasins.length }})</h2>
      <ul class="tickets">
        <li v-for="m in magasins" :key="m.nom">
          <span class="nom">{{ m.nom }}<small>{{ m.tickets ? `${m.tickets} ticket${m.tickets > 1 ? 's' : ''}` : 'prix vus en rayon' }}</small></span>
          <button :aria-label="`Renommer ${m.nom}`" aria-haspopup="dialog" @click="renomme = { ancien: m.nom, nom: m.nom }">Renommer</button>
        </li>
      </ul>
      <dialog v-if="renomme" class="fenetre" aria-labelledby="titre-magasin" @vue:mounted="({ el }) => el.showModal()" @close="renomme = null" @click.self="$event.target.close()">
        <div>
          <header class="titre">
            <h2 id="titre-magasin">Renommer le magasin</h2>
            <Fermer @click="$event.target.closest('dialog').close()" />
          </header>
          <form class="releve" @submit.prevent="enregistrerNom">
            <label>Nom du magasin <input v-model="renomme.nom" autocomplete="off" enterkeyhint="done" /></label>
            <p class="discret">Change aussi ses tickets et ses prix. Les prochains suivront, si le ticket indique la ville.</p>
            <button class="principal compris" :disabled="!renomme.nom.trim() || renomme.nom.trim() === renomme.ancien">Enregistrer</button>
          </form>
        </div>
      </dialog>
    </template>
    <h2>Tickets enregistrés ({{ tickets.length }})</h2>
    <p v-if="!tickets.length" class="discret">Aucun ticket.</p>
    <ul class="tickets">
      <li v-for="t in tickets" :key="t.id">
        <button class="voir" aria-haspopup="dialog" @click="ouvrir(t)">
          <span class="nom">{{ t.magasin }}<small>{{ jour(t.date) }}, {{ t.nbArticles }} article{{ t.nbArticles > 1 ? 's' : '' }}</small></span>
          <span class="nombre">{{ euros(t.total) }} €</span>
        </button>
        <button :aria-label="`Supprimer le ticket ${t.magasin} du ${jour(t.date)}`" @click="supprimer(t)">Supprimer</button>
      </li>
    </ul>
    <dialog v-if="ouvert" class="fenetre" aria-labelledby="titre-ticket" @vue:mounted="({ el }) => el.showModal()" @close="ouvert = null" @click.self="$event.target.close()">
      <div>
        <header class="titre">
          <h2 id="titre-ticket">{{ ouvert.magasin }}</h2>
          <Fermer @click="$event.target.closest('dialog').close()" />
        </header>
        <p>{{ jour(ouvert.date) }}{{ ouvert.heure && ` à ${ouvert.heure}` }}{{ ouvert.caisse && ` · caisse ${ouvert.caisse}` }}</p>
        <ul class="doublons">
          <li v-for="l in ouvert.lignes" :key="l.id">
            <span>{{ l.nom }}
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
