<script setup>
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { controler, euros, jour, plusRecente } from '../controle.js'
import { dejaImporte, enregistrerTicket } from '../db.js'
import { compterArticles } from '../lecture/regles.js'
import Montant from './Montant.vue'
import Quantite from './Quantite.vue'

const props = defineProps({ ticket: { type: Object, required: true } })
const emit = defineEmits(['fini', 'abandon', 'doublon'])
// Copie de travail : l'original n'est pas modifié.
const t = reactive(JSON.parse(JSON.stringify(props.ticket)))
const c = computed(() => controler(t))
// Lidl imprime le nombre de lignes, pas d'articles : il suit les quantités corrigées.
watch(() => t.nbLignes && compterArticles(t.lignes, t.nbLignes), (n) => { if (n) t.nbArticles = n })
// Une remise lue sans son signe « − » compte en plus au lieu de compter en moins : l'écart vaut deux fois son montant.
const enTrop = (l) => l.prix > 0 && c.value.ecart === 2 * l.quantite * l.prix
function enRemise(l) {
  Object.assign(l, { texte: l.texte || 'Remise', prix: -l.quantite * l.prix, quantite: 1, doute: false })
}
const enArticle = (l) => (l.prix = -l.prix)
// Une seule ligne ouverte à la fois : le reste se lit comme sur le ticket.
const edite = shallowRef(null)
function ouvrir(l) {
  edite.value = edite.value === l ? null : l
}
// Fermer avec OK, c'est confirmer un prix signalé comme mal lu.
function valider(l) {
  if (l.prix !== null) l.doute = false
  edite.value = null
}
function ajouter() {
  t.lignes.push({ texte: '', lu: '', quantite: 1, prix: null })
  edite.value = t.lignes.at(-1)
}
const erreur = ref('')
const occupe = ref(false)

const ecart = computed(() => {
  if (c.value.manques.length) return `À compléter : ${c.value.manques.join(', ')}.`
  const e = []
  if (c.value.ecart) e.push(`${euros(Math.abs(c.value.ecart))} € de ${c.value.ecart > 0 ? 'trop' : 'moins'} que le total`)
  if (c.value.articles !== t.nbArticles) e.push(`${c.value.articles} articles au lieu de ${t.nbArticles}`)
  return e.length ? `À corriger : ${e.join(', ')}.` : ''
})

function entier(objet, champ, evenement) {
  const n = Number(evenement.target.value)
  objet[champ] = Number.isInteger(n) && n > 0 ? n : null
  evenement.target.value = objet[champ] ?? ''
}
function ignorer() {
  if (confirm('Ignorer ce ticket ? Tes corrections seront perdues.')) emit('abandon')
}
function retirer(i) {
  if (!t.lignes[i].texte || confirm(`Retirer « ${t.lignes[i].texte} » ?`)) t.lignes.splice(i, 1)
}
async function enregistrer() {
  erreur.value = ''
  occupe.value = true
  try {
    if (await dejaImporte(t)) return emit('doublon', t) // reconnu seulement après correction du total ou de la date
    await enregistrerTicket(JSON.parse(JSON.stringify(t)))
    navigator.storage?.persist?.() // demande au navigateur de ne pas effacer les données
    emit('fini')
  } catch (e) {
    erreur.value = e.message
  } finally {
    occupe.value = false
  }
}
</script>

<template>
  <form class="carte" @submit.prevent="enregistrer">
    <h2>{{ t.magasin || 'Magasin à préciser' }}<small v-if="t.date"> · {{ jour(t.date) }}</small></h2>
    <p class="verdict" :class="c.ok ? 'bon' : 'faux'" role="status">
      {{ c.ok ? `Le compte est bon : ${euros(t.total)} €, ${t.nbArticles} article${t.nbArticles > 1 ? 's' : ''}.` : ecart }}
    </p>

    <p v-if="t.nbArticles" class="discret">{{ c.articles }} / {{ t.nbArticles }} articles lus</p>

    <p v-if="t.lignes.some((l) => l.doute)" class="a-verifier">Prix en orange : mal lisibles sur la photo. Compare-les au ticket, et touche la ligne pour corriger.<template v-if="!c.ok"> Si la photo a bougé, mieux vaut la reprendre.</template></p>

    <p v-if="t.dateDoute" class="a-verifier">Année mal lisible sur la photo : vérifie que c'est bien {{ t.date.slice(0, 4) || 'la bonne' }}.
      <button v-if="t.date && plusRecente(t.date)" type="button" @click="t.date = plusRecente(t.date); t.dateDoute = false">C'est {{ plusRecente(t.date).slice(0, 4) }}</button>
    </p>

    <details :open="!c.ok || t.dateDoute || null">
      <summary>Magasin, date et total</summary>
      <div class="entete">
        <label class="large">Magasin <input v-model="t.magasin" /></label>
        <label>Date <input v-model="t.date" type="date" @change="t.dateDoute = false" /></label>
        <label>Total (€) <Montant v-model="t.total" /></label>
        <label>Articles <input :value="t.nbArticles" inputmode="numeric" @change="entier(t, 'nbArticles', $event)" /></label>
      </div>
    </details>

    <ul class="lignes">
      <template v-for="(l, i) in t.lignes" :key="i">
      <li v-if="l.rayon && l.rayon !== t.lignes[i - 1]?.rayon" class="rayon">{{ l.rayon }}</li>
      <li :class="{ remise: l.prix < 0, ouverte: edite === l }">
        <button type="button" class="article" :aria-expanded="edite === l" @click="ouvrir(l)">
          <span>{{ l.prix < 0 ? 'Remise' : l.texte || 'Nom à compléter' }}
            <small v-if="l.prix < 0 && l.texte !== 'Remise'">{{ l.texte }}</small>
            <small v-if="l.quantite > 1">{{ l.quantite }} × {{ euros(l.prix) }} €</small>
          </span>
          <span class="nombre" :class="{ 'a-verifier': l.doute || l.prix === null || !l.quantite }">{{ l.prix === null || !l.quantite ? 'À compléter' : `${euros(l.quantite * l.prix)} €` }}<span v-if="l.doute" class="cache">, à vérifier</span></span>
          <svg class="crayon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
        </button>
        <button v-if="enTrop(l)" type="button" class="propose" @click="enRemise(l)">C'est une remise ?</button>
        <button v-if="!(l.prix < 0) && l.propose && l.texte === l.lu" type="button" class="propose" @click="l.texte = l.propose">C'est « {{ l.propose }} » ?</button>
        <div v-if="edite === l" class="edition">
          <label class="large">Nom <input v-model="l.texte" autocomplete="off" @keydown.enter.prevent="valider(l)" /></label>
          <label v-if="l.prix < 0">Montant (€) <Montant :model-value="-l.prix" class="grand" @update:model-value="(n) => { if (n) l.prix = -n }" @keydown.enter.prevent="valider(l)" /></label>
          <template v-else>
            <div class="champ"><span aria-hidden="true">Quantité</span> <Quantite v-model="l.quantite" :de="`Quantité, ${l.texte}`" /></div>
            <label>{{ l.quantite > 1 ? "Prix d'un seul (€)" : 'Prix (€)' }} <Montant v-model="l.prix" class="grand" @keydown.enter.prevent="valider(l)" /></label>
            <p v-if="l.quantite > 1 && l.prix !== null" class="large calcul">{{ l.quantite }} × {{ euros(l.prix) }} € = <b>{{ euros(l.quantite * l.prix) }} €</b></p>
          </template>
          <div class="large fin">
            <button type="button" @click="retirer(i)">Retirer</button>
            <button v-if="l.prix < 0" type="button" @click="enArticle(l)">Pas une remise</button>
            <button v-else-if="l.prix > 0" type="button" @click="enRemise(l)">C'est une remise</button>
            <button type="button" class="principal" @click="valider(l)">OK</button>
          </div>
        </div>
      </li>
      </template>
    </ul>
    <button type="button" @click="ajouter">Ajouter un article</button>

    <p v-if="erreur" class="verdict faux" role="alert">{{ erreur }}</p>
    <div class="actions">
      <p v-if="!c.ok" class="reste">{{ ecart }}</p>
      <button type="button" @click="ignorer">Ignorer ce ticket</button>
      <button class="principal" :disabled="!c.ok || occupe">Enregistrer</button>
    </div>
  </form>
</template>
