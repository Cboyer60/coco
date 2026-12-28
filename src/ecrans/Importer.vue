<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { controler, euros, jour } from '../controle.js'
import { dejaImporte, enregistrerTicket, nommer, supprimerTicket } from '../db.js'
import { autoriser, choisirDossier, dossierConnu, marquerLus, nouveauxPdf } from '../dossier.js'
import { enteteSur, lireEntetes, plusProbable, recouper } from '../lecture/recouper.js'
import { lireTicket } from '../lecture/regles.js'
import { fichiersPartages } from '../partage.js'
import { lexique } from '../suggestions.js'
import Appareil from './Appareil.vue'
import Controle from './Controle.vue'
import Fermer from './Fermer.vue'
import Icone from './Icone.vue'

const emit = defineEmits(['enregistre'])
const aControler = ref([])
const enregistres = ref([]) // enregistrés sans contrôle, encore annulables
const dossier = ref(null)
const avecDossier = 'showDirectoryPicker' in window // Chrome, pas Safari ni Firefox
const info = ref('')
const dejaLa = ref([]) // tickets déjà enregistrés, montrés dans une fenêtre
const etat = ref('')
const avancement = ref(0) // part lue de tous les tickets choisis, de 0 à 1
const messages = ref([])
let numero = 0
const prises = ref([]) // photos du ticket en cours, de haut en bas

// Le contrôle dit si la lecture est juste : sinon, on relit avec un autre réglage, on recoupe, et à défaut on garde le plus probable.
// lirePages reçoit de quoi convertir l'avancement d'une lecture en avancement du ticket.
// secours : réglages essayés en plus quand la ville ou la date reste incertaine.
async function lire(reglages, lirePages, { abandonner = () => false, secours = [] } = {}) {
  const lectures = []
  let trouve
  for (const [essai, reglage] of reglages.entries()) {
    // La première lecture suffit le plus souvent : elle remplit 80 % de la barre, les relectures se partagent le reste.
    const part = (x) => (essai ? 0.8 + (0.2 * (essai - 1 + x)) / (reglages.length - 1) : 0.8 * x)
    const { textes, exact } = await lirePages(reglage, essai ? ', vérification' : '', part)
    const ticket = { ...lireTicket(textes), exact }
    const { ok } = controler(ticket)
    lectures.push(ticket)
    if ((ok && !essai && (enteteSur(ticket) || !secours.length)) || abandonner(ticket)) return ticket
    const recoupe = recouper(lectures) // même si le compte est bon : les noms y gagnent
    trouve = recoupe ?? (ok ? ticket : null)
    if (trouve) break
  }
  if (trouve && (enteteSur(trouve) || !secours.length)) return trouve
  for (const [i, reglage] of secours.entries()) {
    const { textes } = await lirePages(reglage, ', magasin et date', (x) => (i + x) / secours.length)
    lectures.push(lireTicket(textes))
    if (i % 2 && enteteSur(lireEntetes(lectures))) break // ils vont par deux : une date se confirme
  }
  const { enseigne, magasin, date, dateDoute, heure, caisse, ...reste } = recouper(lectures) ?? plusProbable(lectures)
  return { ...(trouve ?? reste), enseigne, magasin, date, dateDoute, heure, caisse }
}

function choisir(evenement, enPhoto) {
  const fichiers = [...evenement.target.files]
  evenement.target.value = '' // permet de rechoisir le même fichier
  vider()
  return importer(fichiers, enPhoto)
}
// L'appareil photo ne rend qu'une image à la fois : on les garde jusqu'à ce que le ticket soit entier.
const appareil = ref(false)
function prendre(photo) {
  prises.value.push(photo)
  appareil.value = false
}
function lirePrises() {
  const fichiers = prises.value
  prises.value = []
  vider()
  return importer(fichiers, true)
}
function vider() {
  messages.value = []
  enregistres.value = []
  dejaLa.value = []
  info.value = ''
}

// Ajoute les nouveaux PDF du dossier. Ceux qui ne sont pas enregistrés seront reproposés la fois suivante.
async function synchroniser(changer) {
  vider()
  try {
    if (changer || !dossier.value) dossier.value = await choisirDossier()
    if (!(await autoriser(dossier.value))) {
      messages.value.push("L'accès au dossier est refusé. Touche à nouveau « Chercher les nouveaux tickets » pour l'autoriser.")
      return
    }
    const fichiers = await nouveauxPdf(dossier.value)
    if (!fichiers.length) info.value = `Aucun nouveau ticket dans « ${dossier.value.name} ». Pour relire un ticket supprimé, utilise « Choisir des tickets PDF ».`
    await marquerLus(await importer(fichiers, false))
  } catch (e) {
    if (e.name === 'AbortError') return // choix du dossier annulé
    console.error(e)
    messages.value.push('Dossier illisible. Choisis-le à nouveau avec « Changer de dossier ».')
  }
}

// Tickets envoyés par le menu Partager d'Android.
async function recevoir() {
  const fichiers = await fichiersPartages()
  const demande = location.search === '?partage'
  if (demande) history.replaceState(null, '', location.pathname) // recharger la page ne redemande rien
  if (demande && !fichiers.length) messages.value.push("Aucun fichier reçu. Enregistre le ticket sur le téléphone, puis choisis-le ici.")
  const estPhoto = (f) => f.type.startsWith('image/')
  await importer(fichiers.filter((f) => !estPhoto(f)), false)
  await importer(fichiers.filter(estPhoto), true)
}

// Renvoie les fichiers dont le ticket est enregistré, maintenant ou déjà avant.
async function importer(fichiers, enPhoto) {
  const faits = []
  if (!fichiers.length) return faits
  etat.value = 'Préparation…'
  avancement.value = 0
  let pdf
  try {
    pdf = await import('../lecture/pdf.js')
    const photo = enPhoto && await import('../lecture/photo.js')
    // Un PDF est un ticket ; plusieurs photos choisies ensemble sont les morceaux d'un seul ticket.
    const tickets = enPhoto
      ? [['Photo', () => lire(photo.REGLAGES, (r, suite, part) => photo.lirePhotos(fichiers, r, (p, n, x) => {
          etat.value = `Photo ${p} sur ${n}${suite}`
          avancement.value = part((p - 1 + x) / n)
        }), { secours: photo.SECOURS })]]
      : fichiers.map((f, i) => [f.name, () => lire(pdf.LARGEURS, (l, suite, part) => pdf.lirePdf(f, l, (p, n, x) => {
          avancement.value = (i + part((p - 1 + x) / n)) / fichiers.length
          etat.value = `Ticket ${i + 1} sur ${fichiers.length}, page ${p} sur ${n}${suite}`
        }), { abandonner: (t) => !t.enseigne })])
    for (const [i, [nom, lireUn]] of tickets.entries()) {
      try {
        const ticket = await lireUn()
        if (await dejaImporte(ticket)) {
          dejaLa.value.push(await nommer(ticket))
          faits.push(fichiers[i])
        } else if ((!ticket.enseigne && controler(ticket).ecart !== 0) || !ticket.lignes.length) { // compte juste sans le haut du ticket : l'écran demande le magasin
          messages.value.push(`${nom} : ticket non reconnu : l'appli lit ceux de Leclerc, d'Auchan, de Lidl et de Marché Frais.${enPhoto ? ' Reprends la photo à plat, bien éclairée, avec le haut du ticket visible.' : ''}`)
        } else if (ticket.exact && controler(ticket).ok) {
          // Texte exact et compte bon : rien à vérifier. Après OCR, un nom peut être faux : on demande.
          const id = await enregistrerTicket(await nommer(ticket))
          navigator.storage?.persist?.() // demande au navigateur de ne pas effacer les données
          enregistres.value.push({ id, ticket })
          faits.push(fichiers[i])
        } else aControler.value.push({ cle: ++numero, ticket: await nommer(ticket, enPhoto && await lexique().catch(console.error)) }) // sans lexique, on perd seulement des propositions
      } catch (e) {
        console.error(e)
        messages.value.push(`${nom} : lecture impossible.`)
      }
    }
  } catch (e) {
    console.error(e)
    messages.value.push("L'outil de lecture n'a pas pu se charger. Ouvre l'application une fois avec du réseau.")
  } finally {
    await pdf?.fermerOcr()
    etat.value = ''
  }
  return faits
}

async function annuler(x) {
  await supprimerTicket(x.id)
  enregistres.value = enregistres.value.filter((y) => y.id !== x.id)
}

function retirer(cle, enregistre) {
  aControler.value = aControler.value.filter((x) => x.cle !== cle)
  if (enregistre && !aControler.value.length && !etat.value) emit('enregistre')
}

// Les tickets en attente ne sont pas encore enregistrés : prévenir avant de fermer.
const prevenir = (e) => aControler.value.length && e.preventDefault()

onMounted(() => {
  addEventListener('beforeunload', prevenir)
  if (avecDossier) dossierConnu().then((d) => (dossier.value = d)).catch(console.error)
  recevoir().catch((e) => {
    console.error(e)
    messages.value.push('Le ticket partagé est illisible. Choisis-le ici.')
  })
})
onBeforeUnmount(() => {
  removeEventListener('beforeunload', prevenir)
})
</script>

<template>
  <section>
    <div v-show="!aControler.length || etat" class="entrees">
      <template v-if="dossier">
        <button class="principal" :disabled="!!etat || aControler.length > 0" @click="synchroniser(false)">Chercher les nouveaux tickets</button>
        <p class="discret">Dossier « {{ dossier.name }} » <button class="lien" :disabled="!!etat || aControler.length > 0" @click="synchroniser(true)">Changer de dossier</button></p>
      </template>
      <button class="tuile" :class="{ principal: !dossier && !prises.length }" :disabled="!!etat" @click="appareil = true"><Icone nom="photo" />{{ prises.length ? 'Photographier la suite' : 'Photographier un ticket' }}</button>
      <div class="deux">
        <label class="bouton tuile" :class="{ inactif: etat }">
          <Icone nom="pdf" />Choisir des tickets PDF
          <input type="file" accept="application/pdf,.pdf" multiple class="cache" :disabled="!!etat" @change="choisir($event, false)" />
        </label>
        <label v-if="!prises.length" class="bouton tuile" :class="{ inactif: etat }">
          <Icone nom="images" />Choisir des photos
          <input type="file" accept="image/jpeg,image/png" multiple class="cache" :disabled="!!etat" @change="choisir($event, true)" />
        </label>
        <button v-else class="tuile" :disabled="!!etat" @click="prises = []">Recommencer</button>
      </div>
      <template v-if="prises.length">
        <button class="principal" :disabled="!!etat" @click="lirePrises">Lire le ticket ({{ prises.length }} photo{{ prises.length > 1 ? 's' : '' }})</button>
        <p class="discret">Ticket long : photographie la suite, sans répéter de ligne.</p>
      </template>
      <button v-if="avecDossier && !dossier" :disabled="!!etat || aControler.length > 0" @click="synchroniser(false)">Choisir un dossier à synchroniser</button>
    </div>
    <Appareil v-if="appareil" forme="ticket" @photo="prendre" @fermer="appareil = false" />
    <p role="status" class="etat">{{ etat || info }}</p>
    <p v-if="etat" class="avancement">
      <progress :value="avancement" aria-label="Lecture des tickets"></progress> {{ Math.round(avancement * 100) }} %
    </p>
    <ul v-if="messages.length" class="messages" role="alert">
      <li v-for="m in messages" :key="m">{{ m }}</li>
    </ul>
    <dialog v-if="dejaLa.length && !etat" class="fenetre" aria-labelledby="titre-doublon" @vue:mounted="({ el }) => el.showModal()" @close="dejaLa = []" @click.self="$event.target.close()">
      <div>
        <header class="titre">
          <h2 id="titre-doublon">{{ dejaLa.length > 1 ? `${dejaLa.length} tickets déjà enregistrés` : 'Ticket déjà enregistré' }}</h2>
          <Fermer @click="$event.target.closest('dialog').close()" />
        </header>
        <p>{{ dejaLa.length > 1 ? 'Ils ne sont pas ajoutés' : "Il n'est pas ajouté" }} une deuxième fois : tes prix restent justes.</p>
        <ul class="doublons">
          <li v-for="(t, i) in dejaLa" :key="i">
            <span><b>{{ t.magasin }}</b><small>{{ jour(t.date) }}, {{ t.nbArticles }} article{{ t.nbArticles > 1 ? 's' : '' }}</small></span>
            <b class="nombre">{{ euros(t.total) }} €</b>
          </li>
        </ul>
        <button class="principal compris" autofocus @click="$event.target.closest('dialog').close()">J'ai compris</button>
      </div>
    </dialog>
    <ul v-if="enregistres.length" class="enregistres" role="status">
      <li v-for="x in enregistres" :key="x.id">
        <span>Enregistré : <b>{{ x.ticket.magasin }}</b>, {{ jour(x.ticket.date) }}
          <small>{{ euros(x.ticket.total) }} €, {{ x.ticket.nbArticles }} article{{ x.ticket.nbArticles > 1 ? 's' : '' }}, le compte est bon</small>
        </span>
        <button :aria-label="`Annuler l'enregistrement du ticket ${x.ticket.magasin} du ${jour(x.ticket.date)}`" @click="annuler(x)">Annuler</button>
      </li>
    </ul>
    <div v-if="!aControler.length && !etat" class="discret">
      <p>Le plus simple : ouvre le ticket PDF, touche Partager, puis Tickets. Tout est lu et gardé sur ce téléphone.</p>
      <details>
        <summary>Réussir la photo</summary>
        Ticket à plat, sans ombre, bords du ticket sur le cadre. Ticket long : plusieurs photos de haut en bas, sans répéter de ligne.
      </details>
    </div>
    <template v-if="aControler.length">
      <p class="discret">{{ aControler.length }} à contrôler</p>
      <Controle v-for="x in aControler.slice(0, 1)" :key="x.cle" :ticket="x.ticket"
        @fini="retirer(x.cle, true)" @abandon="retirer(x.cle, false)" @doublon="(t) => { retirer(x.cle, false); dejaLa.push(t) }" />
    </template>
  </section>
</template>
