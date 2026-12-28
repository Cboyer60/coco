<script setup>
import { ref, watch } from 'vue'
import { installation, installer, mettreAJour, nouvelleVersion } from './appli.js'
import Donnees from './ecrans/Donnees.vue'
import Icone from './ecrans/Icone.vue'
import Historique from './ecrans/Historique.vue'
import Importer from './ecrans/Importer.vue'
import Liste from './ecrans/Liste.vue'

const onglets = { importer: ['Tickets', 'ticket'], historique: ['Prix', 'prix'], liste: ['Liste', 'liste'], donnees: ['Données', 'donnees'] }
const onglet = ref('importer')
watch(onglet, () => scrollTo(0, 0), { flush: 'post' })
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
    <button v-for="([nom, icone], cle) in onglets" :key="cle" :aria-current="onglet === cle ? 'page' : null" @click="onglet = cle">
      <Icone :nom="icone" />{{ nom }}
    </button>
  </nav>
</template>
