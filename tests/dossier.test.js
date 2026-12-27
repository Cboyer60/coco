import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { marquerLus, nouveauxPdf } from '../src/dossier.js'

const dossier = (...fichiers) => ({
  async *values() {
    yield { kind: 'directory', name: 'ancien.pdf' }
    for (const f of fichiers) yield { kind: 'file', name: f.name, getFile: async () => f }
  },
})
const pdf = (nom, contenu = 'a') => new File([contenu], nom, { lastModified: 1 })
const noms = async (d) => (await nouveauxPdf(d)).map((f) => f.name)

it('ne rend que les PDF pas encore enregistrés', async () => {
  const [a, b, note] = [pdf('a.pdf'), pdf('B.PDF'), pdf('note.txt')]
  expect(await noms(dossier(b, note, a))).toEqual(['a.pdf', 'B.PDF'])
  await marquerLus([a])
  expect(await noms(dossier(a, b))).toEqual(['B.PDF'])
  expect(await noms(dossier(pdf('a.pdf', 'autre contenu')))).toEqual(['a.pdf']) // même nom, autre ticket
})
