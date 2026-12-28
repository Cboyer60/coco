import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerPdf from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { createWorker } from 'tesseract.js'
import { mettreEnLignes } from './texte.js'

GlobalWorkerOptions.workerSrc = workerPdf
// Largeurs d'image en pixels. L'OCR ne bute pas sur les mêmes lignes selon la taille.
export const LARGEURS = [1786, 1488, 1637]

export function creerOcr(parametres, logger = () => {}) {
  const dossier = new URL('ocr/', document.baseURI).href
  return createWorker('fra', 1, {
    workerPath: `${dossier}worker.min.js`,
    corePath: `${dossier}tesseract-core-simd-lstm.wasm.js`,
    langPath: dossier.slice(0, -1),
    workerBlobURL: false,
    cacheMethod: 'none', // déjà gardé par le service worker
    logger,
  }).then(async (w) => {
    await w.setParameters(parametres)
    return w
  })
}

let ocr = null
let avancer = () => {}
const ouvrirOcr = () => {
  ocr ??= creerOcr({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }, (m) => m.status === 'recognizing text' && avancer(m.progress))
    .catch((e) => {
      ocr = null
      throw e
    })
  return ocr
}

// avance reçoit la part lue de l'image, de 0 à 1. Le résultat contient le texte, et avec blocks la place de chaque mot.
export async function reconnaitre(canvas, avance, sorties) {
  const w = await ouvrirOcr()
  avancer = avance
  return (await w.recognize(canvas, {}, sorties)).data
}

export async function fermerOcr() {
  const w = ocr
  ocr = null
  await (await w?.catch(() => null))?.terminate()
}

// Renvoie le texte de chaque page ; exact : tout vient du PDF, rien de l'OCR. progression(page, total, part lue de la page).
export async function lirePdf(fichier, largeur, progression = () => {}) {
  const tache = getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) })
  try {
    const pdf = await tache.promise
    const textes = []
    let exact = true
    for (let i = 1; i <= pdf.numPages; i++) {
      progression(i, pdf.numPages, 0)
      const page = await pdf.getPage(i)
      // Le texte du PDF est exact. Aux relectures, on l'ignore : c'est qu'il n'a pas suffi.
      const texte = largeur === LARGEURS[0] && mettreEnLignes((await page.getTextContent()).items)
      if (texte) {
        textes.push(texte)
        continue
      }
      exact = false
      const viewport = page.getViewport({ scale: largeur / page.getViewport({ scale: 1 }).width })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvas, viewport }).promise
      textes.push((await reconnaitre(canvas, (part) => progression(i, pdf.numPages, part))).text)
      canvas.width = canvas.height = 0 // Safari libère mal la mémoire des canvas
    }
    return { textes, exact }
  } finally {
    await tache.destroy()
  }
}
