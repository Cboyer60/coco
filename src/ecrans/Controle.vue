<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { centimes, controler, euros, jour, plusRecente } from '../controle.js'
import { dejaImporte, enregistrerTicket } from '../db.js'
import { compterArticles } from '../lecture/regles.js'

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
function remise(l, evenement) {
  const n = centimes(evenement.target.value)
  l.prix = n === null ? null : -Math.abs(n)
  if (l.prix) evenement.target.value = euros(-l.prix)
  l.doute = false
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

function prix(objet, champ, evenement) {
  objet[champ] = centimes(evenement.target.value)
  evenement.target.value = euros(objet[champ])
  objet.doute = false
}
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

    <p v-if="t.lignes.some((l) => l.doute)" class="a-verifier">Prix en orange : mal lisibles sur la photo, compare-les au ticket.<template v-if="!c.ok"> Si la photo a bougé, mieux vaut la reprendre.</template></p>

    <p v-if="t.dateDoute" class="a-verifier">Année mal lisible sur la photo : vérifie que c'est bien {{ t.date.slice(0, 4) || 'la bonne' }}.
      <button v-if="t.date && plusRecente(t.date)" type="button" @click="t.date = plusRecente(t.date); t.dateDoute = false">C'est {{ plusRecente(t.date).slice(0, 4) }}</button>
    </p>

    <details :open="!c.ok || t.dateDoute || null">
      <summary>Magasin, date et total</summary>
      <div class="entete">
        <label class="large">Magasin <input v-model="t.magasin" /></label>
        <label>Date <input v-model="t.date" type="date" @change="t.dateDoute = false" /></label>
        <label>Total (€) <input :value="euros(t.total)" inputmode="decimal" @change="prix(t, 'total', $event)" /></label>
        <label>Articles <input :value="t.nbArticles" inputmode="numeric" @change="entier(t, 'nbArticles', $event)" /></label>
      </div>
    </details>

    <ul class="lignes">
      <template v-for="(l, i) in t.lignes" :key="i">
      <li v-if="l.rayon && l.rayon !== t.lignes[i - 1]?.rayon" class="rayon">{{ l.rayon }}</li>
      <li v-if="l.prix < 0" class="remise">
        <span class="intitule">Remise<small v-if="l.texte !== 'Remise'">{{ l.texte }}</small></span>
        <span aria-hidden="true">−</span>
        <input :value="euros(-l.prix)" inputmode="decimal" class="nombre" :class="{ 'a-verifier': l.doute }" :aria-label="`Montant de la remise, ${l.texte}`" @change="remise(l, $event)" />
        <button type="button" class="retirer" :aria-label="`Retirer la remise ${l.texte}`" @click="retirer(i)">×</button>
      </li>
      <li v-else>
        <input v-model="l.texte" :aria-label="`Nom de l'article ${i + 1}`" class="nom" />
        <input :value="l.quantite" inputmode="numeric" class="nombre quantite" :aria-label="`Quantité, ${l.texte}`" @change="entier(l, 'quantite', $event)" />
        <span aria-hidden="true">×</span>
        <input :value="euros(l.prix)" inputmode="decimal" class="nombre" :class="{ 'a-verifier': l.doute }" :aria-label="`Prix unitaire${l.doute ? ' à vérifier' : ''}, ${l.texte}`" @change="prix(l, 'prix', $event)" />
        <span class="nombre montant">{{ euros(l.quantite * l.prix) }}</span>
        <button type="button" class="retirer" :aria-label="`Retirer ${l.texte}`" @click="retirer(i)">×</button>
        <button v-if="enTrop(l)" type="button" class="propose" @click="enRemise(l)">C'est une remise ?</button>
        <button v-if="l.propose && l.texte === l.lu" type="button" class="propose" @click="l.texte = l.propose">C'est « {{ l.propose }} » ?</button>
      </li>
      </template>
    </ul>
    <button type="button" @click="t.lignes.push({ texte: '', lu: '', quantite: 1, prix: null })">Ajouter une ligne</button>

    <p v-if="erreur" class="verdict faux" role="alert">{{ erreur }}</p>
    <div class="actions">
      <button type="button" @click="ignorer">Ignorer ce ticket</button>
      <button class="principal" :disabled="!c.ok || occupe">Enregistrer</button>
    </div>
  </form>
</template>
