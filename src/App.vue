<script setup>
import { ref, watch } from 'vue'
import { installation, installer, mettreAJour, nouvelleVersion } from './appli.js'
import { db } from './db.js'
import { chargerMagasins } from './magasins.js'
import { bloquee, erreur, signaler } from './panne.js'
import Donnees from './ecrans/Donnees.vue'
import Icone from './ecrans/Icone.vue'
import Historique from './ecrans/Historique.vue'
import Importer from './ecrans/Importer.vue'
import Liste from './ecrans/Liste.vue'

const version = __VERSION__
const onglets = { liste: ['Liste', 'liste'], historique: ['Prix', 'prix'], importer: ['Tickets', 'ticket'] }
// La liste sert plus souvent que les tickets. Mais sans ticket ni article, elle est vide : on commence par les tickets.
const onglet = ref(location.search === '?partage' ? 'importer' : '')
if (!onglet.value) {
  Promise.all([db.tickets.count(), db.liste.count()])
    .then(([t, l]) => (onglet.value ||= t || l ? 'liste' : 'importer'))
    .catch((e) => {
      signaler(e)
      onglet.value ||= 'importer'
    })
}
watch(onglet, () => {
  scrollTo(0, 0)
  chargerMagasins().catch(signaler) // un ticket a pu en ajouter un
}, { flush: 'post' })
</script>

<template>
  <header class="barre">
    <h1>{{ onglets[onglet]?.[0] ?? (onglet && 'Données') }} <small>v{{ version }} bêta</small></h1>
    <button aria-label="Données" :aria-current="onglet === 'donnees' ? 'page' : null" @click="onglet = 'donnees'"><Icone nom="reglages" /></button>
  </header>
  <main>
    <p v-if="bloquee" class="messages" role="alert"><b>Tes données ne s'ouvrent pas encore : une autre fenêtre de l'appli les retient sans doute.</b> Ferme toutes les fenêtres de l'appli, et l'onglet du site dans Chrome, puis rouvre-la. N'efface rien.</p>
    <p v-if="erreur" class="messages" role="alert"><b>L'appli a eu un problème.</b> Ferme-la puis rouvre-la, sans rien effacer. S'il revient, envoie une capture de ce message : {{ erreur }}</p>
    <div role="status">
      <p v-if="nouvelleVersion" class="annonce">Nouvelle version prête. <button class="principal" @click="mettreAJour">Mettre à jour</button></p>
      <p v-else-if="installation && onglet === 'importer'" class="annonce">Garde l'appli sur ton écran d'accueil. <button class="principal" @click="installer">Installer</button></p>
    </div>
    <!-- Gardé en mémoire : un ticket en cours de contrôle survit au changement d'onglet. -->
    <Importer v-show="onglet === 'importer'" @enregistre="onglet = 'historique'" />
    <Historique v-if="onglet === 'historique'" />
    <Liste v-if="onglet === 'liste'" @ticket="onglet = 'importer'" />
    <Donnees v-if="onglet === 'donnees'" />
  </main>
  <nav aria-label="Écrans">
    <button v-for="([nom, icone], cle) in onglets" :key="cle" :aria-current="onglet === cle ? 'page' : null" @click="onglet = cle">
      <Icone :nom="icone" />{{ nom }}
    </button>
  </nav>
</template>
