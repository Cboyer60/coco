<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { euros } from '../controle.js'
import { achetesSouvent, db, normaliser, produitsConnus } from '../db.js'
import { RAYONS, parRayon, rayonDe } from '../rayons.js'

const emit = defineEmits(['ticket'])
const finies = ref(false) // le bon moment pour demander le ticket : il est dans la main
const produits = ref([])
const liste = ref([])
const saisie = ref('')
const champ = ref(null)
const reglage = ref(null) // article dont on change la quantité
const message = ref('')

const charger = async () => (liste.value = await db.liste.toArray())
onMounted(async () => {
  produits.value = await produitsConnus()
  await charger()
})

const parId = computed(() => new Map(produits.value.map((p) => [p.id, p])))
const prix = (x) => paye(parId.value.get(x.produitId))
const paye = (p) => p?.dernier.montant ?? p?.dernier.prix // un produit pesé : ce qu'il a coûté, pas son prix au kilo
const nom = (x) => parId.value.get(x.produitId)?.nom ?? x.texte
const somme = (l) => l.reduce((s, x) => s + (prix(x) ?? 0) * x.quantite, 0)
const sansPrix = computed(() => liste.value.filter((x) => prix(x) === undefined).length)
const pris = computed(() => liste.value.filter((x) => x.coche))
// Dans l'ordre des rayons, pour ne pas revenir sur ses pas.
const groupes = computed(() => parRayon(liste.value.filter((x) => !x.coche)
  .map((x) => ({ ...x, rayon: parId.value.get(x.produitId)?.rayon ?? rayonDe(x.texte).rayon }))))
const fois = (p) => new Set(p.achats.map((a) => a.ticketId)).size
const dedans = computed(() => new Map(liste.value.filter((x) => !x.coche).map((x) => [x.produitId, x.quantite])))
const parFrequence = computed(() => [...produits.value].sort((a, b) => fois(b) - fois(a)))
const parHabitude = computed(() => achetesSouvent(produits.value).filter((p) => !dedans.value.has(p.id)))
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
  const deja = liste.value.find((x) => !x.coche && (p ? x.produitId === p.id : normaliser(nom(x)) === normaliser(texte)))
  if (deja) await db.liste.update(deja.id, { quantite: deja.quantite + 1 })
  else await db.liste.add({ produitId: p?.id ?? null, texte, quantite: 1, coche: false })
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
  const text = groupes.value.map(([r, l]) => [`${RAYONS[r]} ${r}`, ...l.map((x) => `- ${nom(x)}${x.quantite > 1 ? ` x${x.quantite}` : ''}`)].join('\n')).join('\n\n')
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
    <h2 v-if="courses">En magasin</h2>
    <div v-if="finies && !courses" class="carte bilan" role="status">
      <p>Courses finies ! Ajoute le ticket : tes prix restent à jour pour la prochaine liste.</p>
      <div class="actions gauche">
        <button class="principal" @click="emit('ticket')">Ajouter le ticket</button>
        <button @click="finies = false">Plus tard</button>
      </div>
    </div>
    <template v-if="!courses">
      <form class="ajout" @submit.prevent="choisir(saisie)">
        <input ref="champ" v-model="saisie" placeholder="Ajouter un article" aria-label="Ajouter un article" autocomplete="off" enterkeyhint="done" />
        <button class="principal" :disabled="!saisie.trim()">Ajouter</button>
      </form>
      <ul v-if="suggestions.length" class="propositions" aria-label="Tes produits">
        <li v-for="p in suggestions" :key="p.id">
          <button @click="choisir(p.nom)"><span class="nom">{{ p.nom }}<small v-if="dedans.has(p.id)"> déjà dans la liste, ×{{ dedans.get(p.id) }}</small></span><span class="nombre">{{ euros(paye(p)) }} €</span></button>
        </li>
      </ul>
      <p v-if="!liste.length" class="discret">
        {{ produits.length ? 'Ta liste est vide. Touche un produit habituel ou tape un article.' : "Ta liste est vide. Tape un article, ou ajoute d'abord un ticket pour retrouver tes produits." }}
      </p>
    </template>
    <template v-if="liste.length">
      <div class="carte bilan">
        <p><span><b>{{ pris.length }} sur {{ liste.length }}</b> dans le panier</span> <span class="nombre">{{ euros(somme(pris)) }} € sur <b>{{ euros(somme(liste)) }} €</b></span></p>
        <progress :value="pris.length" :max="liste.length" aria-label="Articles pris"></progress>
        <small>Au prix de ton dernier achat, sinon vu en rayon{{ sansPrix ? `, ${sansPrix} article${sansPrix > 1 ? 's' : ''} sans prix connu` : '' }}.</small>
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
              <span class="nom">{{ nom(x) }}<small>{{ prix(x) === undefined ? 'prix inconnu' : `${euros(prix(x) * x.quantite)} €` }}</small></span>
            </label>
            <button class="quantite" :aria-expanded="reglage === x.id" :aria-label="`Quantité ${x.quantite}, ${nom(x)}`" @click="reglage = reglage === x.id ? null : x.id">×{{ x.quantite }}</button>
            <div v-if="reglage === x.id" class="reglage">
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
      <h2>Achetés souvent</h2>
      <div class="habituels">
        <button v-for="p in habituels" :key="p.id" :aria-label="`Ajouter ${p.nom}`" @click="ajouter(p.nom)">
          <span class="nom">{{ p.nom }}</span><small>{{ euros(paye(p)) }} €</small>
        </button>
      </div>
      <button v-if="parHabitude.length > montres" class="suite" @click="montres += PAGE">Voir plus</button>
    </template>
  </section>
</template>
