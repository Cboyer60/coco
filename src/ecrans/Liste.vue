<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { euros, prixDe } from '../controle.js'
import { achetesA, achetesSouvent, db, normaliser, parMagasin, prixChez, produitsConnus } from '../db.js'
import { chargerMagasins, couleurDe, demanderMagasin, magasins as connus } from '../magasins.js'
import { RAYONS, parRayon, rayonDe } from '../rayons.js'
import Fermer from './Fermer.vue'
import Point from './Point.vue'
import ReglageMagasins from './ReglageMagasins.vue'

const emit = defineEmits(['ticket'])
const finies = ref(false) // le bon moment pour demander le ticket : il est dans la main
const produits = ref([])
const liste = ref([])
const saisie = ref('')
const champ = ref(null)
const reglage = ref(null) // article dont on change la quantité
const message = ref('')

// Magasin affiché, '' pour toute la liste. Gardé : l'appli se ferme souvent entre la maison et le magasin.
const magasin = ref(localStorage.getItem('magasin-liste') ?? '')
function voir(m) {
  magasin.value = m
  montres.value = PAGE
  localStorage.setItem('magasin-liste', m)
}
// Un article sans magasin se prend n'importe où : il est dans toutes les listes.
const concerne = (x, m) => !m || !x.magasin || x.magasin === m
const visibles = computed(() => liste.value.filter((x) => concerne(x, magasin.value)))
const magasins = computed(() => {
  const n = (m) => liste.value.filter((x) => !x.coche && x.magasin === m).length
  // Un magasin caché reste visible tant qu'il a des articles : sinon ils se perdraient.
  return connus.value.map((m) => ({ ...m, n: n(m.nom) })).filter((m) => !m.cache || m.n || m.nom === magasin.value).sort((a, b) => b.n - a.n)
})
const caches = computed(() => connus.value.filter((m) => m.cache).map((m) => m.nom))
const reglages = ref(false)
async function reglagesChanges() {
  magasin.value = localStorage.getItem('magasin-liste') ?? '' // renommé
  if (!connus.value.some((m) => m.nom === magasin.value && !m.cache)) voir('') // retiré ou caché
  produits.value = await produitsConnus()
  await charger()
}
async function placer(x, evenement) {
  const choix = evenement.target.value
  const nom = choix === '+' ? demanderMagasin(normaliser) : choix
  if (choix === '+' && !nom) evenement.target.value = x.magasin ?? ''
  else {
    await changer(x, { magasin: nom })
    await chargerMagasins() // peut-être un nouveau
  }
}
const prixDans = (x, m) => {
  const p = parId.value.get(x.produitId)
  const a = p && parMagasin(p).find((y) => y.magasin === m)
  return a ? ` · ${prixDe(p, a.prix)}` : ''
}

const charger = async () => (liste.value = await db.liste.toArray())
onMounted(async () => {
  produits.value = await produitsConnus()
  await chargerMagasins()
  if (magasin.value && !connus.value.some((m) => m.nom === magasin.value)) voir('')
  await charger()
})

const parId = computed(() => new Map(produits.value.map((p) => [p.id, p])))
const infos = (p, m) => (p ? prixChez(p, m, caches.value) : {})
const detail = (x) => infos(parId.value.get(x.produitId), x.magasin || magasin.value)
const prix = (x) => detail(x).paye
const paye = (p) => infos(p, magasin.value).paye
const nom = (x) => parId.value.get(x.produitId)?.nom ?? x.texte
const somme = (l) => l.reduce((s, x) => s + (prix(x) ?? 0) * x.quantite, 0)
const sansPrix = computed(() => visibles.value.filter((x) => prix(x) === undefined).length)
const pris = computed(() => visibles.value.filter((x) => x.coche))
// Dans l'ordre des rayons, pour ne pas revenir sur ses pas.
const groupes = computed(() => parRayon(visibles.value.filter((x) => !x.coche)
  .map((x) => ({ ...x, rayon: parId.value.get(x.produitId)?.rayon ?? rayonDe(x.texte).rayon }))))
const fois = (p) => new Set(p.achats.map((a) => a.ticketId)).size
const dedans = computed(() => new Map(visibles.value.filter((x) => !x.coche).map((x) => [x.produitId, x.quantite])))
// Ce qui s'achète dans le magasin affiché passe devant ; le reste se trouve toujours en le tapant.
const dici = computed(() => new Set(achetesA(produits.value, magasin.value)))
const parFrequence = computed(() => [...produits.value].sort((a, b) => dici.value.has(b) - dici.value.has(a) || fois(b) - fois(a)))
const parHabitude = computed(() => achetesSouvent(produits.value, magasin.value).filter((p) => !dedans.value.has(p.id)))
const PAGE = 8
const montres = ref(PAGE)
const habituels = computed(() => parHabitude.value.slice(0, montres.value))
const suggestions = computed(() => {
  const mots = saisie.value.split(/\s+/).map(normaliser).filter(Boolean)
  return mots.length ? parFrequence.value.filter((p) => mots.every((m) => normaliser(`${p.nom} ${p.ticket}`).includes(m))).slice(0, 5) : []
})

async function ajouter(brut) {
  const texte = brut.trim()
  if (!texte) return
  const p = produits.value.find((x) => x.nom === texte) ?? produits.value.find((x) => normaliser(x.nom) === normaliser(texte))
  const deja = visibles.value.find((x) => !x.coche && (p ? x.produitId === p.id : normaliser(nom(x)) === normaliser(texte)))
  if (deja) await db.liste.update(deja.id, { quantite: deja.quantite + 1 })
  else await db.liste.add({ produitId: p?.id ?? null, texte, quantite: 1, coche: false, magasin: magasin.value })
  await charger()
}
async function choisir(texte) {
  saisie.value = ''
  champ.value.focus() // le clavier reste ouvert pour l'article suivant
  await ajouter(texte)
}
async function changer(x, modif) {
  await db.liste.update(x.id, modif)
  await charger()
}
async function retirer(ids) {
  await db.liste.bulkDelete(ids)
  await charger()
}

async function partager() {
  const ou = (x) => (x.magasin && !magasin.value ? ` (${x.magasin})` : '')
  const text = (magasin.value ? `${magasin.value}\n\n` : '') + groupes.value.map(([r, l]) => [`${RAYONS[r]} ${r}`, ...l.map((x) => `- ${nom(x)}${x.quantite > 1 ? ` x${x.quantite}` : ''}${ou(x)}`)].join('\n')).join('\n\n')
  message.value = ''
  try {
    if (navigator.share) await navigator.share({ text })
    else {
      await navigator.clipboard.writeText(text)
      message.value = 'Liste copiée.'
    }
  } catch (e) {
    if (e.name === 'AbortError') return // menu refermé
    console.error(e)
    message.value = "Le partage n'a pas marché."
  }
}

// En magasin : l'écran reste allumé et seule la liste reste à l'écran.
const courses = ref(false)
let veille = null
async function garderAllume() {
  if (courses.value && document.visibilityState === 'visible') veille = await navigator.wakeLock?.request('screen').catch(() => null) // refusé si la batterie est faible
}
async function basculer() {
  courses.value = !courses.value
  scrollTo(0, 0)
  if (courses.value) await garderAllume()
  else await veille?.release()
}
async function terminer() {
  await retirer(pris.value.map((x) => x.id))
  finies.value = true
  if (courses.value) await basculer()
  scrollTo(0, 0)
}
onMounted(() => document.addEventListener('visibilitychange', garderAllume)) // le verrou se perd quand on quitte l'appli
onBeforeUnmount(() => {
  courses.value = false
  document.removeEventListener('visibilitychange', garderAllume)
  veille?.release()
})
</script>

<template>
  <section>
    <h2 v-if="courses">{{ magasin || 'En magasin' }}</h2>
    <div v-if="finies && !courses" class="carte bilan" role="status">
      <p>Courses finies ! Ajoute le ticket : tes prix restent à jour pour la prochaine liste.</p>
      <div class="actions gauche">
        <button class="principal" @click="emit('ticket')">Ajouter le ticket</button>
        <button @click="finies = false">Plus tard</button>
      </div>
    </div>
    <template v-if="!courses">
      <div class="puces" role="group" aria-label="Liste par magasin">
        <button :aria-pressed="!magasin" @click="voir('')">Tout <small>{{ liste.filter((x) => !x.coche).length }}</small></button>
        <button v-for="m in magasins" :key="m.nom" :aria-pressed="magasin === m.nom" :style="magasin === m.nom && { background: couleurDe(m.nom), borderColor: couleurDe(m.nom) }" @click="voir(m.nom)"><Point v-if="magasin !== m.nom" :magasin="m.nom" />{{ m.nom }} <small v-if="m.n">{{ m.n }}</small></button>
        <button aria-haspopup="dialog" @click="reglages = true">Magasins…</button>
      </div>
      <dialog v-if="reglages" class="fenetre" aria-labelledby="titre-magasins" @vue:mounted="({ el }) => el.showModal()" @close="reglages = false" @click.self="$event.target.close()">
        <div>
          <header class="titre"><h2 id="titre-magasins">Tes magasins</h2><Fermer @click="$event.target.closest('dialog').close()" /></header>
          <ReglageMagasins @change="reglagesChanges" />
        </div>
      </dialog>
      <form class="ajout" @submit.prevent="choisir(saisie)">
        <input ref="champ" v-model="saisie" placeholder="Ajouter un article" aria-label="Ajouter un article" autocomplete="off" enterkeyhint="done" />
        <button class="principal" :disabled="!saisie.trim()">Ajouter</button>
      </form>
      <ul v-if="suggestions.length" class="propositions" aria-label="Tes produits">
        <li v-for="p in suggestions" :key="p.id">
          <button @click="choisir(p.nom)"><span class="nom">{{ p.nom }}<small v-if="dedans.has(p.id)"> déjà dans la liste, ×{{ dedans.get(p.id) }}</small></span><span class="nombre">{{ euros(paye(p)) }} €</span></button>
        </li>
      </ul>
      <p v-if="!visibles.length" class="discret">
        {{ produits.length ? `${magasin ? `Rien à prendre chez ${magasin}.` : 'Ta liste est vide.'} Touche un produit habituel ou tape un article.` : "Ta liste est vide. Tape un article, ou ajoute d'abord un ticket pour retrouver tes produits." }}
      </p>
    </template>
    <template v-if="visibles.length">
      <div class="carte bilan">
        <p><span><b>{{ pris.length }} sur {{ visibles.length }}</b> dans le panier</span> <span class="nombre">{{ euros(somme(pris)) }} € sur <b>{{ euros(somme(visibles)) }} €</b></span></p>
        <progress :value="pris.length" :max="visibles.length" aria-label="Articles pris"></progress>
        <small>{{ magasin ? 'Au prix de ce magasin, sinon au dernier prix connu' : 'Au dernier prix connu' }}{{ sansPrix ? `, ${sansPrix} article${sansPrix > 1 ? 's' : ''} sans prix connu` : '' }}.</small>
        <div class="actions gauche">
          <button :class="{ principal: !courses }" @click="basculer">{{ courses ? 'Quitter le mode magasin' : 'En magasin' }}</button>
          <button v-if="!courses && groupes.length" @click="partager">Partager</button>
        </div>
        <p role="status" class="etat">{{ message }}</p>
      </div>
      <template v-for="[r, articles] in groupes" :key="r">
        <h2>{{ RAYONS[r] }} {{ r === 'À classer' ? 'Autres articles' : r }}</h2>
        <ul class="courses">
          <li v-for="x in articles" :key="x.id">
            <label>
              <input type="checkbox" @change="changer(x, { coche: true })" />
              <span class="nom">{{ nom(x) }}<small>{{ prix(x) === undefined ? 'prix inconnu' : `${euros(prix(x) * x.quantite)} €` }}{{ detail(x).ailleurs ? `, prix de ${detail(x).ailleurs}` : '' }}</small>
                <small v-if="x.magasin && !magasin" class="badge" :style="{ background: couleurDe(x.magasin), color: '#fff' }">{{ x.magasin }}</small>
                <small v-if="detail(x).mieux" class="moins">Moins cher : {{ detail(x).mieux.magasin }}, {{ prixDe(parId.get(x.produitId), detail(x).mieux.prix) }}</small>
              </span>
            </label>
            <button class="quantite" :aria-expanded="reglage === x.id" :aria-label="`Quantité ${x.quantite} et magasin, ${nom(x)}`" @click="reglage = reglage === x.id ? null : x.id">×{{ x.quantite }}</button>
            <div v-if="reglage === x.id" class="reglage">
              <select :value="x.magasin ?? ''" :aria-label="`Magasin, ${nom(x)}`" @change="placer(x, $event)">
                <option value="">N'importe quel magasin</option>
                <option v-for="m in magasins" :key="m.nom" :value="m.nom">{{ m.nom }}{{ prixDans(x, m.nom) }}</option>
                <option value="+">Autre magasin…</option>
              </select>
              <button :disabled="x.quantite < 2" :aria-label="`Un de moins, ${nom(x)}`" @click="changer(x, { quantite: x.quantite - 1 })">−</button>
              <button :aria-label="`Un de plus, ${nom(x)}`" @click="changer(x, { quantite: x.quantite + 1 })">+</button>
              <button @click="retirer([x.id])">Retirer</button>
            </div>
          </li>
        </ul>
      </template>
      <details v-if="pris.length" class="panier" :open="!groupes.length">
        <summary>Dans le panier ({{ pris.length }})</summary>
        <ul class="courses">
          <li v-for="x in pris" :key="x.id" class="fait">
            <label>
              <input type="checkbox" checked @change="changer(x, { coche: false })" />
              <span class="nom">{{ nom(x) }}{{ x.quantite > 1 ? ` ×${x.quantite}` : '' }}</span>
            </label>
          </li>
        </ul>
      </details>
      <button v-if="pris.length" class="suite" :class="{ principal: !groupes.length }" @click="terminer">Courses finies : retirer les articles pris</button>
    </template>
    <template v-if="!courses && habituels.length">
      <h2>Achetés souvent{{ dici.size ? ` : ${magasin}` : '' }}</h2>
      <p v-if="magasin && !dici.size" class="discret">Pas encore de ticket de {{ magasin }} : voici tes achats dans tous tes magasins.</p>
      <div class="habituels">
        <button v-for="p in habituels" :key="p.id" :aria-label="`Ajouter ${p.nom}`" @click="ajouter(p.nom)">
          <span class="nom">{{ p.nom }}</span><small>{{ euros(paye(p)) }} €</small>
        </button>
      </div>
      <button v-if="parHabitude.length > montres" class="suite" @click="montres += PAGE">Voir plus</button>
    </template>
  </section>
</template>
