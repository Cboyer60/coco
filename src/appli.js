// Installation et mise à jour de l'appli. Chargé avant l'affichage : le navigateur n'annonce chaque événement qu'une fois.
import { shallowRef } from 'vue'

export const installation = shallowRef(null) // invite d'installation gardée pour le bouton (Chrome, Edge) ; null si impossible ou déjà fait
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installation.value = e
})
addEventListener('appinstalled', () => (installation.value = null))
export async function installer() {
  const invite = installation.value
  installation.value = null // une invite ne sert qu'une fois ; le navigateur en redonne une s'il le peut
  await invite.prompt()
}

export const nouvelleVersion = shallowRef(false)
const sw = navigator.serviceWorker // absent hors HTTPS
let dejaInstallee = !!sw?.controller
sw?.addEventListener('controllerchange', () => {
  if (dejaInstallee) nouvelleVersion.value = true // au premier passage, c'est la version affichée
  dejaInstallee = true
})
// Une appli installée reste ouverte des jours : on cherche une version à chaque retour à l'écran.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible') (await sw?.getRegistration())?.update().catch(() => {}) // hors ligne : la prochaine fois
})
export const mettreAJour = () => location.reload()
