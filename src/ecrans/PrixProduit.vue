<script setup>
import { computed } from 'vue'
import { euros, jour, prixDe, unitaire } from '../controle.js'
import { parMagasin, retirerReleve, tousLesPrix } from '../db.js'
import Point from './Point.vue'

const { produit } = defineProps({ produit: { type: Object, required: true } })
const emit = defineEmits(['change'])
const magasins = computed(() => parMagasin(produit))

async function oublier(r) {
  if (!confirm(`Supprimer le prix ${euros(r.prix)} € vu à ${r.magasin} le ${jour(r.date)} ?`)) return
  await retirerReleve(produit.id, r)
  emit('change')
}
</script>

<template>
  <p v-if="produit.lot > 1">Lot de {{ produit.lot }} : <b>{{ euros(unitaire(produit.dernier.prix, produit.lot)) }} € l'unité</b> au dernier prix connu.</p>
  <div v-if="magasins.length > 1" class="magasins">
    <h4>Dernier prix par magasin</h4>
    <ul>
      <li v-for="m in magasins" :key="m.magasin">
        <span><Point :magasin="m.magasin" />{{ m.magasin }}<small>{{ jour(m.date) }}</small></span>
        <span class="nombre">
          <b>{{ prixDe(produit, m.prix) }}</b>
          <small v-if="produit.lot > 1">{{ euros(unitaire(m.prix, produit.lot)) }} € l'unité</small>
          <span class="badge" :class="{ hausse: m.prix > magasins[0].prix }">{{ m.prix > magasins[0].prix ? `+${euros(m.prix - magasins[0].prix)} €` : 'le moins cher' }}</span>
        </span>
      </li>
    </ul>
  </div>
  <table>
    <caption>Historique des prix</caption>
    <thead><tr><th>Date</th><th>Magasin</th><th class="nombre">Prix</th></tr></thead>
    <tbody>
      <tr v-for="(a, i) in tousLesPrix(produit)" :key="i">
        <td>{{ jour(a.date) }}</td>
        <td><Point :magasin="a.magasin" />{{ a.magasin }}<button v-if="a.vu" class="vu" :aria-label="`Supprimer le prix vu à ${a.magasin} le ${jour(a.date)}`" @click="oublier(a)">vu en rayon ×</button></td>
        <td class="nombre">{{ a.quantite > 1 ? `${a.quantite} × ` : '' }}{{ prixDe(produit, a.prix) }}<small v-if="a.montant">payé {{ euros(a.montant) }} €</small><small v-if="produit.lot > 1">{{ euros(unitaire(a.prix, produit.lot)) }} € l'unité</small></td>
      </tr>
    </tbody>
  </table>
</template>
