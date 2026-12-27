// Livre l'OCR avec l'application, pour qu'elle marche hors ligne et n'appelle aucun serveur.
import { cpSync, mkdirSync } from 'node:fs'
mkdirSync('public/ocr', { recursive: true })
for (const [de, vers] of [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz', 'fra.traineddata.gz'],
]) cpSync(`node_modules/${de}`, `public/ocr/${vers}`)
