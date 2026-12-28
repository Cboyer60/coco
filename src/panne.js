// Sans ces messages, une base qui ne s'ouvre pas donne un écran vide : on croit ses tickets perdus.
import { ref } from 'vue'
import { db } from './db.js'

export const bloquee = ref(false) // une ancienne fenêtre, endormie par Android, retient la base pendant un changement de format
export const erreur = ref('')
export const signaler = (e) => {
  console.error(e)
  erreur.value = [e?.name, e?.message].filter(Boolean).join(' : ') || String(e)
}
// Chrome n'émet pas « blocked » tant que l'autre fenêtre dort : on se fie au temps d'ouverture.
const attente = setTimeout(() => (bloquee.value = true), 3000)
db.open().catch(signaler).finally(() => {
  clearTimeout(attente)
  bloquee.value = false
})
addEventListener('unhandledrejection', (e) => signaler(e.reason))
