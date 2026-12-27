import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerPdf from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { createWorker } from 'tesseract.js'
import { mettreEnLignes } from './texte.js'

GlobalWorkerOptions.workerSrc = workerPdf
// Largeurs d'image en pixels. L'OCR ne bute pas sur les mêmes lignes selon la taille.
export const LARGEURS = [1786, 1488, 1637]

let ocr = null
export const ouvrirOcr = () => {
  const dossier = new URL('ocr/', document.baseURI).href
  ocr ??= createWorker('fra', 1, {
    workerPath: `${dossier}worker.min.js`,
    corePath: `${dossier}tesseract-core-simd-lstm.wasm.js`,
    langPath: dossier.slice(0, -1),
    workerBlobURL: false,
    cacheMethod: 'none', // déjà gardé par le service worker
  }).then(async (w) => {
    await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' })
    return w
  }).catch((e) => {
    ocr = null
    throw e
  })
  return ocr
}

export async function fermerOcr() {
  const w = ocr
  ocr = null
  await (await w?.catch(() => null))?.terminate()
}

// Renvoie le texte de chaque page. progression(page, total) avant chaque page.
export async function lirePdf(fichier, largeur, progression = () => {}) {
  const tache = getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) })
  try {
    const pdf = await tache.promise
    const textes = []
    for (let i = 1; i <= pdf.numPages; i++) {
      progression(i, pdf.numPages)
      const page = await pdf.getPage(i)
      // Le texte du PDF est exact. Aux relectures, on l'ignore : c'est qu'il n'a pas suffi.
      const texte = largeur === LARGEURS[0] && mettreEnLignes((await page.getTextContent()).items)
      if (texte) {
        textes.push(texte)
        continue
      }
      const w = await ouvrirOcr()
      const viewport = page.getViewport({ scale: largeur / page.getViewport({ scale: 1 }).width })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvas, viewport }).promise
      textes.push((await w.recognize(canvas)).data.text)
      canvas.width = canvas.height = 0 // Safari libère mal la mémoire des canvas
    }
    return textes
  } finally {
    await tache.destroy()
  }
}
