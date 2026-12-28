// Magasins et leurs réglages, partagés par les écrans.
import { ref } from 'vue'
import { magasinsConnus } from './db.js'

// Assez foncées pour un texte blanc.
export const COULEURS = {
  vert: '#0d7355', bleu: '#1c5fb8', rouge: '#c0262d', orange: '#a85200', violet: '#7a3fb0', rose: '#b8297a', turquoise: '#00768a', gris: '#55606b',
}
export const magasins = ref([])
export const chargerMagasins = async () => (magasins.value = await magasinsConnus())
export const couleurDe = (nom) => COULEURS[magasins.value.find((m) => m.nom === nom)?.couleur] ?? COULEURS.gris

// Demande un nom et renvoie le magasin déjà connu sous ce nom, sinon le nom saisi. Vide si l'utilisateur renonce.
export function demanderMagasin(normaliser) {
  const nom = prompt('Nom du magasin ?')?.trim() ?? ''
  return magasins.value.find((m) => normaliser(m.nom) === normaliser(nom))?.nom ?? nom
}
