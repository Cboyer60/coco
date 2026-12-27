import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { db, dejaImporte, enregistrerTicket, exporter, fusionner, hausses, nommer, normaliser, produitsAvecAchats, restaurer, supprimerTicket } from '../src/db.js'

let n = 0
const ticket = (date, magasin, ...lignes) => ({
  enseigne: 'Leclerc', magasin, date, heure: '10:00', caisse: `001-${++n}`,
  total: lignes.reduce((s, [, prix, q = 1]) => s + prix * q, 0),
  nbArticles: lignes.reduce((s, [, prix, q = 1]) => s + (prix < 0 ? 0 : q), 0),
  lignes: lignes.map(([texte, prix, quantite = 1]) => ({ texte, prix, quantite })),
})
const importer = async (t) => enregistrerTicket(await nommer(t))
beforeEach(() => Promise.all(db.tables.map((t) => t.clear())))

it('assimile 0 et O, espaces et ponctuation', () => {
  expect(normaliser('PLAT S,0GM/BIO 450')).toBe(normaliser('plat S,OGM / BIO 45O'))
})

it('refuse un ticket faux, sans rien écrire', async () => {
  await expect(enregistrerTicket({ ...ticket('2026-01-01', 'A', ['X', 100]), total: 999 })).rejects.toThrow('total')
  expect(await db.produits.count()).toBe(0)
})

it('refuse deux fois le même ticket, même si le magasin ou la caisse sont mal lus', async () => {
  const t = ticket('2026-01-01', 'A', ['X', 100])
  await importer(t)
  expect(await dejaImporte({ ...t, magasin: 'B', caisse: '' })).toBe(true)
  await expect(importer({ ...t, magasin: 'B' })).rejects.toThrow('déjà')
  expect(await db.lignes.count()).toBe(1)
})

it('retient une correction de libellé', async () => {
  const t = await nommer(ticket('2026-01-01', 'A', ['RAV1OL0', 200]))
  t.lignes[0].texte = 'Ravioli'
  await enregistrerTicket(t)
  const suivant = await nommer(ticket('2026-01-08', 'A', ['RAV1OLO', 210]))
  expect(suivant.lignes[0].texte).toBe('Ravioli')
  await enregistrerTicket(suivant)
  const [p, ...reste] = await produitsAvecAchats()
  expect(reste).toEqual([])
  expect(p.achats.map((a) => a.prix)).toEqual([210, 200])
})

it('compare dans le même magasin avant un autre', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100]))
  await importer(ticket('2026-01-05', 'B', ['X', 90]))
  await importer(ticket('2026-01-09', 'A', ['X', 110]))
  expect(hausses(await produitsAvecAchats())).toMatchObject([{ ecart: 10, autreMagasin: false }])
  await importer(ticket('2026-01-10', 'C', ['X', 120]))
  expect(hausses(await produitsAvecAchats())).toMatchObject([{ ecart: 10, autreMagasin: true }])
})

it('ignore les articles au poids et les remises', async () => {
  await importer(ticket('2026-01-01', 'A', ['STEAK', 800], ['STEAK', 1000], ['REMISE', -100]))
  await importer(ticket('2026-01-09', 'A', ['STEAK', 1200]))
  const p = await produitsAvecAchats()
  expect(p.map((x) => x.nom)).toEqual(['STEAK'])
  expect(hausses(p)).toEqual([])
})

it('fusionne deux libellés et suit les suivants', async () => {
  await importer(ticket('2026-01-01', 'A', ['PATES TEST', 150]))
  await importer(ticket('2026-01-02', 'B', ['PATES TES', 160]))
  const [a, b] = await produitsAvecAchats()
  await db.liste.add({ produitId: a.id, texte: a.nom, quantite: 1, coche: false })
  await fusionner(a.id, b.id)
  await importer(ticket('2026-01-03', 'B', ['PATES TES', 170], ['PATES TEST', 170]))
  const p = await produitsAvecAchats()
  expect(p).toHaveLength(1)
  expect(p[0].achats).toHaveLength(4)
  expect((await db.liste.toArray())[0].produitId).toBe(b.id)
})

it('supprime un ticket et permet de le réimporter', async () => {
  const t = ticket('2026-01-01', 'A', ['X', 100])
  await supprimerTicket(await importer(t))
  expect(await produitsAvecAchats()).toEqual([])
  await importer(t)
  expect(await db.tickets.count()).toBe(1)
})

it('sauvegarde puis restaure à l’identique', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100, 2], ['Y', 50]))
  const avant = await exporter()
  await Promise.all(db.tables.map((t) => t.clear()))
  await restaurer(JSON.stringify(avant))
  expect(await exporter()).toEqual(avant)
})

it('refuse une sauvegarde abîmée sans rien effacer', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100]))
  const avant = await exporter()
  const casse = structuredClone(avant)
  casse.donnees.lignes[0].ticketId = 999
  const doublon = structuredClone(avant)
  doublon.donnees.tickets.push(doublon.donnees.tickets[0])
  for (const s of ['', '{}', 'null', '{"application":"tickets","version":1,"donnees":{}}', JSON.stringify(casse), JSON.stringify(doublon)])
    await expect(restaurer(s)).rejects.toThrow()
  expect(await exporter()).toEqual(avant)
})
