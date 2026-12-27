<script setup>
import { ref } from 'vue'
import { installation, installer, mettreAJour, nouvelleVersion } from './appli.js'
import Donnees from './ecrans/Donnees.vue'
import Historique from './ecrans/Historique.vue'
import Importer from './ecrans/Importer.vue'
import Liste from './ecrans/Liste.vue'

const onglets = { importer: 'Tickets', historique: 'Prix', liste: 'Liste', donnees: 'Données' }
const onglet = ref('importer')
</script>

<template>
  <main>
    <div role="status">
      <p v-if="nouvelleVersion" class="annonce">Nouvelle version prête. <button class="principal" @click="mettreAJour">Mettre à jour</button></p>
      <p v-else-if="installation && onglet === 'importer'" class="annonce">Garde l'appli sur ton écran d'accueil. <button class="principal" @click="installer">Installer</button></p>
    </div>
    <!-- Gardé en mémoire : un ticket en cours de contrôle survit au changement d'onglet. -->
    <Importer v-show="onglet === 'importer'" @enregistre="onglet = 'historique'" />
    <Historique v-if="onglet === 'historique'" />
    <Liste v-if="onglet === 'liste'" />
    <Donnees v-if="onglet === 'donnees'" />
  </main>
  <nav aria-label="Écrans">
    <button v-for="(nom, cle) in onglets" :key="cle" :aria-current="onglet === cle ? 'page' : null" @click="onglet = cle">
      {{ nom }}
    </button>
  </nav>
</template>
