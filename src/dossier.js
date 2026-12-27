import Dexie from 'dexie'

// Dossier de tickets choisi sur l'appareil. Base à part : un accès à un dossier ne se met pas dans une sauvegarde.
const db = new Dexie('appareil')
db.version(1).stores({ dossiers: 'cle', lus: 'cle' })

export const dossierConnu = async () => (await db.dossiers.get('tickets'))?.acces ?? null

export async function choisirDossier() {
  const acces = await showDirectoryPicker({ id: 'tickets', mode: 'read' })
  await db.dossiers.put({ cle: 'tickets', acces })
  return acces
}

// Android redemande parfois l'autorisation : à appeler pendant un clic.
export const autoriser = async (acces) =>
  (await acces.queryPermission({ mode: 'read' })) === 'granted' || (await acces.requestPermission({ mode: 'read' })) === 'granted'

const cleFichier = (f) => [f.name, f.size, f.lastModified].join('|')

// PDF du dossier (pas des sous-dossiers) que l'on n'a pas encore enregistrés.
export async function nouveauxPdf(acces) {
  const lus = new Set(await db.lus.toCollection().primaryKeys())
  const fichiers = []
  for await (const x of acces.values()) {
    if (x.kind !== 'file' || !/\.pdf$/i.test(x.name)) continue
    const f = await x.getFile()
    if (!lus.has(cleFichier(f))) fichiers.push(f)
  }
  return fichiers.sort((a, b) => a.name.localeCompare(b.name))
}

// Après une restauration, tout le dossier est à relire ; les doublons sont écartés à l'import.
export const oublierLus = () => db.lus.clear()

export const marquerLus = (fichiers) => db.lus.bulkPut(fichiers.map((f) => ({ cle: cleFichier(f) })))
