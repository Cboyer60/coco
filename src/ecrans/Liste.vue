<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { euros, prixDe } from '../controle.js'
import { achetesA, achetesSouvent, db, listeHabituelle, normaliser, ouAcheter, parMagasin, prixChez, produitsConnus, transfert } from '../db.js'
import { chargerMagasins, couleurDe, demanderMagasin, magasins as connus } from '../magasins.js'
import { RAYONS, parRayon, rayonDe } from '../rayons.js'
import Fermer from './Fermer.vue'
import Point from './Point.vue'
import Quantite from './Quantite.vue'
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
  const ici = magasin.value
  const la = ici && p && ouSinon(p, ici)
  if (la && !liste.value.some((x) => !x.coche && x.produitId === p.id && concerne(x, ici))) question.value = { p, ici, la }
  else await mettre(p, texte, ici || (p ? ouAcheter(p, caches.value) : ''))
}
// Produit choisi dans la liste d'un magasin, mais moins cher ailleurs ou jamais acheté ici : on demande où le mettre.
const question = ref(null)
function ouSinon(p, ici) {
  const { ailleurs, mieux } = infos(p, ici)
  if (!ailleurs) return mieux?.magasin
  return ouAcheter(p, caches.value) || (caches.value.includes(ailleurs) ? '' : ailleurs)
}
async function repondre(cible) {
  const { p } = question.value
  question.value = null
  await mettre(p, p.nom, cible)
}
async function mettre(p, texte, cible) {
  const deja = liste.value.find((x) => !x.coche && concerne(x, cible) && (p ? x.produitId === p.id : normaliser(nom(x)) === normaliser(texte)))
  const id = deja?.id ?? await db.liste.add({ produitId: p?.id ?? null, texte, quantite: 1, coche: false, magasin: cible })
  if (deja) await db.liste.update(id, { quantite: deja.quantite + 1 })
  await charger()
  // Rangé dans une autre liste que celle affichée : sans ce message, rien ne bougerait à l'écran.
  if (magasin.value && cible !== magasin.value) annoncer(`${texte} : ajouté à la liste de ${cible}.`, 'Annuler', () => (deja ? db.liste.put({ ...deja }) : db.liste.delete(id)))
}
// Moins cher ailleurs : seulement si on connaît le prix ici, sinon il n'y a rien à comparer.
const mieuxAilleurs = (x) => (detail(x).ailleurs ? null : detail(x).mieux)
const gain = (x) => Math.round(prix(x) * x.quantite * (1 - mieuxAilleurs(x).prix / detail(x).prix))
// Change des articles de magasin. Un produit déjà prévu là-bas ne fait qu'une ligne.
async function deplacer(articles, vers) {
  const avant = []
  await db.transaction('rw', db.liste, async () => {
    for (const { id } of articles) {
      const x = await db.liste.get(id)
      const deja = x.produitId && (await db.liste.filter((y) => y.id !== id && !y.coche && y.produitId === x.produitId && y.magasin === vers).first())
      avant.push(x, ...(deja ? [deja] : []))
      if (deja) await db.liste.delete(deja.id)
      await db.liste.update(id, { magasin: vers, quantite: x.quantite + (deja?.quantite ?? 0) })
    }
  })
  await charger()
  annoncer(`${articles.length > 1 ? `${articles.length} articles transférés` : `${nom(articles[0])} : transféré`} à ${vers}.`, 'Annuler', () => db.liste.bulkPut(avant), 20000)
}
const enPlus = (n) => (n === null ? 'écart inconnu' : n > 0 ? `${euros(n)} € de plus` : n < 0 ? `${euros(-n)} € de moins` : 'même prix')
const aPrendre = (m) => liste.value.filter((x) => !x.coche && x.magasin === m).map((x) => ({ ...x, p: parId.value.get(x.produitId) }))
// Toute la liste du magasin affiché vers un autre.
const versOu = ref(false)
const destinations = computed(() => {
  const articles = magasin.value ? aPrendre(magasin.value) : []
  return connus.value
    .filter((m) => !m.cache && m.nom !== magasin.value)
    .map((m) => ({ nom: m.nom, sur: articles.length, ...transfert(articles, magasin.value, m.nom) }))
    .filter((d) => d.connus.length)
    .sort((a, b) => b.connus.length - a.connus.length || (a.ecart ?? Infinity) - (b.ecart ?? Infinity))
})
async function transfererListe(d) {
  versOu.value = false
  await deplacer(d.connus, d.nom)
}
// Un deuxième magasin pour 3 articles au plus et 2 € au plus : on propose un seul trajet.
const unTrajet = computed(() => {
  const lieux = [...new Set(liste.value.filter((x) => !x.coche && x.magasin).map((x) => x.magasin))].map((m) => ({ m, articles: aPrendre(m) }))
  return lieux
    .filter((l) => l.articles.length <= 3)
    .flatMap((l) => lieux.filter((v) => v !== l && v.articles.length >= l.articles.length).map((v) => ({ de: l.m, vers: v.m, tous: l.articles.length, ...transfert(l.articles, l.m, v.m) })))
    .filter((t) => t.connus.length === t.tous && t.ecart !== null && t.ecart <= 200)
    .sort((a, b) => a.ecart - b.ecart)[0]
})
// Ce qui est déjà dans une liste, ou dans le panier, n'est pas ajouté une deuxième fois.
// Une liste par magasin, d'après les tickets de ce magasin.
const aRemplir = computed(() => {
  const la = new Set(liste.value.map((x) => x.produitId))
  const noms = magasin.value ? [magasin.value] : connus.value.filter((m) => !m.cache).map((m) => m.nom)
  return noms
    .map((lieu) => ({ lieu, articles: listeHabituelle(produits.value, lieu).filter(({ p }) => !la.has(p.id)) }))
    .filter((h) => h.articles.length)
    .sort((a, b) => b.articles.length - a.articles.length)
})
// Rien n'entre dans la liste avant validation : on montre d'abord les articles, magasin par magasin.
const brouillon = ref(null)
const gardes = computed(() => brouillon.value.filter((x) => x.pris))
const parLieu = computed(() => {
  const lieux = [...new Set(brouillon.value.map((x) => x.magasin))]
  return lieux.map((m) => [m, brouillon.value.filter((x) => x.magasin === m)]).sort(([a, l], [b, m]) => !a - !b || m.length - l.length) // sans magasin : à la fin
})
const moinsChers = computed(() => gardes.value.filter(mieuxAilleurs))
function toutTransferer() {
  for (const x of moinsChers.value) x.magasin = mieuxAilleurs(x).magasin
}
function preparer({ lieu, articles: habituels }) {
  reglage.value = null
  const articles = habituels.map(({ p, quantite }) => ({ produitId: p.id, texte: p.nom, quantite, magasin: lieu, rayon: p.rayon, pris: true }))
  brouillon.value = parRayon(articles).flatMap(([, l]) => l)
}
function basculerLieu(l) {
  const pris = !l.some((x) => x.pris)
  for (const x of l) x.pris = pris
}
async function remplir() {
  const articles = gardes.value.map(({ produitId, texte, quantite, magasin }) => ({ produitId, texte, quantite, coche: false, magasin }))
  brouillon.value = null
  const ids = await db.liste.bulkAdd(articles, { allKeys: true })
  await charger()
  annoncer(`${ids.length} article${ids.length > 1 ? 's' : ''} ajouté${ids.length > 1 ? 's' : ''}.`, 'Annuler', () => db.liste.bulkDelete(ids), 20000)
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
// Message au-dessus des onglets, avec de quoi revenir en arrière.
const avis = ref(null)
let minuteur
function annoncer(texte, bouton, action, duree = 8000) {
  clearTimeout(minuteur)
  avis.value = { texte, bouton, action }
  minuteur = setTimeout(() => (avis.value = null), duree)
}
async function revenir() {
  const { action } = avis.value
  avis.value = null
  await action()
  await charger()
}
async function enlever(x) {
  const { rayon, ...article } = x // rayon : ajouté pour l'affichage
  await retirer([x.id])
  annoncer(`${nom(x)} : retiré.`, 'Annuler', () => db.liste.put(article))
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
// Android ferme souvent l'appli dans la poche : on reprend les courses là où elles en étaient, pas celles d'un autre jour.
const DUREE = 4 * 36e5
const courses = ref(Date.now() - localStorage.getItem('courses') < DUREE)
let veille = null
async function garderAllume() {
  if (courses.value && document.visibilityState === 'visible') veille = await navigator.wakeLock?.request('screen').catch(() => null) // refusé si la batterie est faible
}
async function basculer() {
  courses.value = !courses.value
  if (courses.value) localStorage.setItem('courses', Date.now())
  else localStorage.removeItem('courses')
  avis.value = null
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
onMounted(() => {
  document.addEventListener('visibilitychange', garderAllume)
  garderAllume()
}) // le verrou se perd quand on quitte l'appli
onBeforeUnmount(() => {
  clearTimeout(minuteur)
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
      <div v-if="!courses || magasins.some((m) => m.n)" class="puces" role="group" aria-label="Liste par magasin">
        <button :aria-pressed="!magasin" @click="voir('')">Tout <small>{{ liste.filter((x) => !x.coche).length }}</small></button>
        <button v-for="m in magasins.filter((m) => !courses || m.n || m.nom === magasin)" :key="m.nom" :aria-pressed="magasin === m.nom" :style="magasin === m.nom && { background: couleurDe(m.nom), borderColor: couleurDe(m.nom) }" @click="voir(m.nom)"><Point v-if="magasin !== m.nom" :magasin="m.nom" />{{ m.nom }} <small v-if="m.n">{{ m.n }}</small></button>
        <button v-if="!courses" aria-haspopup="dialog" @click="reglages = true">Magasins…</button>
      </div>
    <template v-if="!courses">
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
          <button @click="choisir(p.nom)"><span class="nom">{{ p.nom }}<small v-if="dedans.has(p.id)"> déjà dans la liste, ×{{ dedans.get(p.id) }}</small><small v-else-if="infos(p, magasin).ailleurs" class="origine">jamais acheté ici, prix de {{ infos(p, magasin).ailleurs }}</small></span><span class="nombre">{{ euros(paye(p)) }} €</span></button>
        </li>
      </ul>
      <div v-if="aRemplir.length && !saisie && (magasin || !visibles.length)" class="remplissages">
        <h2 v-if="!magasin">Ma liste habituelle</h2>
        <button v-for="h in aRemplir" :key="h.lieu" class="remplir" :class="{ principal: magasin && !visibles.length }" aria-haspopup="dialog" @click="preparer(h)">
          <span><template v-if="magasin">Ma liste habituelle</template><template v-else><Point :magasin="h.lieu" />{{ h.lieu }}</template><small>{{ h.articles.length }} article{{ h.articles.length > 1 ? 's' : '' }} de tes tickets</small></span> <b aria-hidden="true">+</b>
        </button>
      </div>
      <dialog v-if="question" class="fenetre" aria-labelledby="titre-question" @vue:mounted="({ el }) => el.showModal()" @close="question = null" @click.self="$event.target.close()">
        <div>
          <header class="titre"><h2 id="titre-question">{{ question.p.nom }}</h2><Fermer @click="$event.target.closest('dialog').close()" /></header>
          <p>{{ infos(question.p, question.ici).ailleurs ? `Jamais acheté à ${question.ici} : il n'y est peut-être pas, ou sous un autre nom.` : `Moins cher à ${question.la}.` }} Où l'ajouter ?</p>
          <div class="remplissages">
            <button v-for="m in [question.la, question.ici]" :key="m" class="remplir" :class="{ principal: m === question.la }" @click="repondre(m)">
              <span><Point v-if="m !== question.la" :magasin="m" />{{ m }}<small>{{ m === question.la ? 'le moins cher connu' : infos(question.p, m).ailleurs ? 'prix inconnu ici' : 'le magasin affiché' }}</small></span>
              <b v-if="!infos(question.p, m).ailleurs" class="nombre">{{ euros(infos(question.p, m).paye) }} €</b>
            </button>
          </div>
        </div>
      </dialog>
      <dialog v-if="brouillon" class="fenetre" aria-labelledby="titre-habituelle" @vue:mounted="({ el }) => el.showModal()" @close="brouillon = null" @click.self="$event.target.close()">
        <div>
          <header class="titre"><h2 id="titre-habituelle">Ma liste habituelle</h2><Fermer @click="$event.target.closest('dialog').close()" /></header>
          <p class="discret">Décoche ce que tu as encore à la maison. Touche ×1 pour changer la quantité ou le magasin.</p>
          <p v-if="moinsChers.length" class="ailleurs"><span>{{ moinsChers.length }} article{{ moinsChers.length > 1 ? 's' : '' }} moins cher{{ moinsChers.length > 1 ? 's' : '' }} ailleurs : {{ euros(moinsChers.reduce((s, x) => s + gain(x), 0)) }} € à gagner en tout.</span> <button @click="toutTransferer">Tout transférer</button></p>
          <section v-for="[lieu, l] in parLieu" :key="lieu" class="lieu">
            <h3><Point v-if="lieu" :magasin="lieu" />{{ lieu || "N'importe quel magasin" }}<small>{{ l.filter((x) => x.pris).length }} sur {{ l.length }} · {{ euros(somme(l.filter((x) => x.pris))) }} €</small></h3>
            <button :aria-label="`${l.some((x) => x.pris) ? 'Tout décocher' : 'Tout cocher'}, ${lieu || 'sans magasin'}`" @click="basculerLieu(l)">{{ l.some((x) => x.pris) ? 'Tout décocher' : 'Tout cocher' }}</button>
            <ul class="courses">
              <li v-for="x in l" :key="x.produitId" :class="{ ecarte: !x.pris }">
                <label class="article">
                  <input v-model="x.pris" type="checkbox" />
                  <span class="nom">{{ x.texte }}<small>{{ prix(x) === undefined ? 'prix inconnu' : `${euros(prix(x) * x.quantite)} €` }}{{ detail(x).ailleurs ? `, prix de ${detail(x).ailleurs}` : '' }}</small></span>
                </label>
                <button class="quantite" :aria-expanded="reglage === x" :aria-label="`Quantité ${x.quantite} et magasin, ${x.texte}`" @click="reglage = reglage === x ? null : x">×{{ x.quantite }}</button>
                <button v-if="x.pris && mieuxAilleurs(x)" class="transfert" @click="x.magasin = mieuxAilleurs(x).magasin">{{ prixDe(parId.get(x.produitId), mieuxAilleurs(x).prix) }} à {{ mieuxAilleurs(x).magasin }} <b>Transférer</b></button>
                <div v-if="reglage === x" class="reglage">
                  <select v-model="x.magasin" :aria-label="`Magasin, ${x.texte}`">
                    <option value="">N'importe quel magasin</option>
                    <option v-for="m in magasins" :key="m.nom" :value="m.nom">{{ m.nom }}{{ prixDans(x, m.nom) }}</option>
                  </select>
                  <Quantite v-model="x.quantite" :de="`Quantité, ${x.texte}`" />
                </div>
              </li>
            </ul>
          </section>
          <div class="valider"><button class="principal" :disabled="!gardes.length" @click="remplir">{{ gardes.length ? `Ajouter ${gardes.length} article${gardes.length > 1 ? 's' : ''} · ${euros(somme(gardes))} €` : 'Aucun article choisi' }}</button></div>
        </div>
      </dialog>
      <p v-if="!visibles.length" class="discret">
        {{ produits.length ? `${magasin ? `Rien à prendre chez ${magasin}.` : 'Ta liste est vide.'} ${aRemplir.length || magasin ? 'Touche un produit habituel ou tape un article.' : 'Tape un article. Quand tu auras acheté un produit deux fois, tu pourras remplir la liste d\'un coup.'}` : "Ta liste est vide. Tape un article, ou ajoute d'abord un ticket pour retrouver tes produits." }}
      </p>
    </template>
    <div v-if="courses && !visibles.length" class="carte">
      <p>Plus rien à prendre ici.</p>
      <button class="principal" @click="basculer">Modifier la liste</button>
    </div>
    <template v-if="visibles.length">
      <p v-if="!courses && !magasin && unTrajet" class="ailleurs">
        <span><b>Un seul trajet ?</b> {{ unTrajet.tous > 1 ? `Tes ${unTrajet.tous} articles` : 'Ton article' }} de {{ unTrajet.de }} : {{ enPlus(unTrajet.ecart) }} à {{ unTrajet.vers }}.</span>
        <button @click="deplacer(unTrajet.connus, unTrajet.vers)">Regrouper</button>
      </p>
      <dialog v-if="versOu" class="fenetre" aria-labelledby="titre-vers" @vue:mounted="({ el }) => el.showModal()" @close="versOu = false" @click.self="$event.target.close()">
        <div>
          <header class="titre"><h2 id="titre-vers">Transférer la liste de {{ magasin }}</h2><Fermer @click="$event.target.closest('dialog').close()" /></header>
          <p class="discret">Seuls les produits dont tu connais le prix là-bas sont transférés. Les autres restent ici.</p>
          <div class="remplissages">
            <button v-for="d in destinations" :key="d.nom" class="remplir" @click="transfererListe(d)">
              <span><Point :magasin="d.nom" />{{ d.nom }}<small>{{ d.connus.length }} article{{ d.connus.length > 1 ? 's' : '' }} sur {{ d.sur }} · {{ enPlus(d.ecart) }}</small></span>
            </button>
          </div>
        </div>
      </dialog>
      <div class="carte bilan">
        <p v-if="courses || pris.length"><span><b>{{ pris.length }} sur {{ visibles.length }}</b> dans le panier</span> <span class="nombre">{{ euros(somme(pris)) }} € sur <b>{{ euros(somme(visibles)) }} €</b></span></p>
        <p v-else><b>{{ visibles.length }} article{{ visibles.length > 1 ? 's' : '' }} à prendre</b> <b class="nombre">{{ euros(somme(visibles)) }} €</b></p>
        <progress v-if="courses || pris.length" :value="pris.length" :max="visibles.length" aria-label="Articles pris"></progress>
        <small>{{ magasin ? 'Au prix de ce magasin, sinon au dernier prix connu' : 'Au dernier prix connu' }}{{ sansPrix ? `, ${sansPrix} article${sansPrix > 1 ? 's' : ''} sans prix connu` : '' }}.</small>
        <div class="actions gauche">
          <button :class="{ principal: !courses }" @click="basculer">{{ courses ? 'Modifier la liste' : pris.length ? 'Reprendre les courses' : 'En magasin' }}</button>
          <button v-if="!courses && groupes.length" @click="partager">Partager</button>
          <button v-if="!courses && destinations.length" class="toute" aria-haspopup="dialog" @click="versOu = true">Transférer vers un autre magasin…</button>
        </div>
        <p role="status" class="etat">{{ message }}</p>
      </div>
      <template v-for="[r, articles] in groupes" :key="r">
        <h2>{{ RAYONS[r] }} {{ r === 'À classer' ? 'Autres articles' : r }}</h2>
        <ul class="courses">
          <li v-for="x in articles" :key="x.id">
            <component :is="courses ? 'label' : 'div'" class="article">
              <input v-if="courses" type="checkbox" @change="changer(x, { coche: true })" />
              <span class="nom">{{ nom(x) }}<small>{{ prix(x) === undefined ? 'prix inconnu' : `${euros(prix(x) * x.quantite)} €` }}{{ detail(x).ailleurs ? `, prix de ${detail(x).ailleurs}` : '' }}</small>
                <small v-if="x.magasin && !magasin" class="badge" :style="{ background: couleurDe(x.magasin), color: '#fff' }">{{ x.magasin }}</small>
                <small v-if="courses && mieuxAilleurs(x)" class="moins">Moins cher : {{ detail(x).mieux.magasin }}, {{ prixDe(parId.get(x.produitId), detail(x).mieux.prix) }}</small>
              </span>
            </component>
            <button class="quantite" :aria-expanded="reglage === x.id" :aria-label="`Quantité ${x.quantite} et magasin, ${nom(x)}`" @click="reglage = reglage === x.id ? null : x.id">×{{ x.quantite }}</button>
            <button v-if="!courses" class="enlever" :aria-label="`Retirer ${nom(x)}`" @click="enlever(x)">×</button>
            <button v-if="!courses && mieuxAilleurs(x)" class="transfert" @click="deplacer([x], mieuxAilleurs(x).magasin)">{{ prixDe(parId.get(x.produitId), mieuxAilleurs(x).prix) }} à {{ mieuxAilleurs(x).magasin }} <b>Transférer</b></button>
            <div v-if="reglage === x.id" class="reglage">
              <select :value="x.magasin ?? ''" :aria-label="`Magasin, ${nom(x)}`" @change="placer(x, $event)">
                <option value="">N'importe quel magasin</option>
                <option v-for="m in magasins" :key="m.nom" :value="m.nom">{{ m.nom }}{{ prixDans(x, m.nom) }}</option>
                <option value="+">Autre magasin…</option>
              </select>
              <Quantite :model-value="x.quantite" :de="`Quantité, ${nom(x)}`" @update:model-value="changer(x, { quantite: $event })" />
              <button v-if="courses" @click="enlever(x)">Retirer</button>
            </div>
          </li>
        </ul>
      </template>
      <details v-if="pris.length" class="panier" :open="!groupes.length">
        <summary>Dans le panier ({{ pris.length }})</summary>
        <ul class="courses">
          <li v-for="x in pris" :key="x.id" class="fait">
            <label class="article">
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
    <div role="status">
      <p v-if="avis" class="avis"><span>{{ avis.texte }}</span> <button @click="revenir">{{ avis.bouton }}</button></p>
    </div>
  </section>
</template>
