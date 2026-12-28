import 'fake-indexeddb/auto'
import { plusRecente } from '../src/controle.js'
import { beforeEach, expect, it } from 'vitest'
import { achetesSouvent, classer, codesDe, db, dejaImporte, enregistrerTicket, exporter, fixerLot, fusionner, importerCorrespondances, lignesDe, listeHabituelle, magasinsConnus, meilleurPrix, mouvements, nommer, normaliser, noterNouveau, noterReleve, ouAcheter, prixChez, produitsConnus, reglerMagasin, relierCode, renommer, renommerMagasin, restaurer, retirerMagasin, retirerReleve, supprimerTicket, tousLesPrix, transfert } from '../src/db.js'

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
  expect(await dejaImporte({ ...t, date: '2026-01-07' })).toBe(true) // date mal lue
  expect(await dejaImporte({ ...t, date: '2026-01-07', heure: '11:30' })).toBe(false)
  expect(await db.lignes.count()).toBe(1)
})

it('retient une correction de libellé', async () => {
  const t = await nommer(ticket('2026-01-01', 'A', ['RAV1OL0', 200]))
  t.lignes[0].texte = 'Ravioli'
  await enregistrerTicket(t)
  const suivant = await nommer(ticket('2026-01-08', 'A', ['RAV1OLO', 210]))
  expect(suivant.lignes[0].texte).toBe('Ravioli')
  await enregistrerTicket(suivant)
  const [p, ...reste] = await produitsConnus()
  expect(reste).toEqual([])
  expect(p.achats.map((a) => a.prix)).toEqual([210, 200])
})

it('reconnaît un produit lu à une lettre près sur une photo, jamais à un chiffre près', async () => {
  await importer(ticket('2026-01-01', 'A', ['PIEMONTAISE PLET 320G', 300], ['MOZZARELLA STE COLOMBE 140G', 200]))
  const [p, m] = await db.produits.toArray()
  await renommer(p.id, 'Piémontaise')
  await renommer(m.id, 'Mozzarella')
  const photo = ticket('2026-01-08', 'A', ['PIEHONTAISE PLET 320G', 300], ['PIEMONTAISE PLET 520G', 400], ['MOZZARELLA STE COLOMBE 440G', 500])
  const noms = async (t) => (await nommer(t)).lignes.map((l) => l.texte)
  expect(await noms(photo)).toEqual(['Piémontaise', 'PIEMONTAISE PLET 520G', 'MOZZARELLA STE COLOMBE 440G'])
  expect((await noms({ ...photo, exact: true }))[0]).toBe('PIEHONTAISE PLET 320G')
  await importer(ticket('2026-01-09', 'Leclerc Chambly', ['X', 100]))
  expect((await nommer({ ...photo, magasin: 'Leclerc Chamely' })).magasin).toBe('Leclerc Chambly')
  expect((await nommer({ ...photo, magasin: 'Leclerc Persan' })).magasin).toBe('Leclerc Persan')
})

it('retrouve un produit renommé au ticket suivant', async () => {
  await importer(ticket('2026-01-01', 'A', ['CAROTTES EF 1/2', 93]))
  await renommer((await db.produits.toArray())[0].id, 'Carottes Notre Jardin 265 g')
  await importer(ticket('2026-01-08', 'A', ['CAROTTES EF 1/2', 95]))
  const produits = await produitsConnus()
  expect(produits.map((p) => [p.nom, p.achats.length])).toEqual([['Carottes Notre Jardin 265 g', 2]])
})

it('compare dans le même magasin avant un autre', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100]))
  await importer(ticket('2026-01-05', 'B', ['X', 90]))
  await importer(ticket('2026-01-09', 'A', ['X', 110]))
  expect(mouvements(await produitsConnus()).hausses).toMatchObject([{ ecart: 10 }])
  await importer(ticket('2026-01-10', 'C', ['X', 120]))
  expect(mouvements(await produitsConnus()).hausses).toMatchObject([{ ecart: 10, dernier: { magasin: 'A' } }]) // C est un autre magasin, pas une hausse
})

it('ignore les articles au poids et les remises', async () => {
  await importer(ticket('2026-01-01', 'A', ['STEAK', 800], ['STEAK', 1000], ['REMISE', -100]))
  await importer(ticket('2026-01-09', 'A', ['STEAK', 1200]))
  const p = await produitsConnus()
  expect(p.map((x) => x.nom)).toEqual(['STEAK'])
  expect(mouvements(p)).toEqual({ hausses: [], baisses: [], ecarts: [] })
})

it('fusionne deux libellés et suit les suivants', async () => {
  await importer(ticket('2026-01-01', 'A', ['PATES TEST', 150]))
  await importer(ticket('2026-01-02', 'B', ['PATES TES', 160]))
  const [a, b] = await produitsConnus()
  await db.liste.add({ produitId: a.id, texte: a.nom, quantite: 1, coche: false })
  await fusionner(a.id, b.id)
  await importer(ticket('2026-01-03', 'B', ['PATES TES', 170], ['PATES TEST', 170]))
  const p = await produitsConnus()
  expect(p).toHaveLength(1)
  expect(p[0].achats).toHaveLength(4)
  expect((await db.liste.toArray())[0].produitId).toBe(b.id)
})

it('supprime un ticket et permet de le réimporter', async () => {
  const t = ticket('2026-01-01', 'A', ['X', 100])
  await supprimerTicket(await importer(t))
  expect(await produitsConnus()).toEqual([])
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

it('garde un code-barres sur un seul produit, même après une réunion', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100], ['Y', 50], ['Z', 30]))
  const codes = async () => Object.fromEntries((await produitsConnus()).map((p) => [p.nom, p.code || '']))
  const id = async (nom) => (await produitsConnus()).find((p) => p.nom === nom).id
  await relierCode(await id('X'), '4006381333931')
  await relierCode(await id('Y'), '4006381333931')
  expect(await codes()).toEqual({ X: '', Y: '4006381333931', Z: '' })
  await fusionner(await id('Y'), await id('Z'))
  expect(await codes()).toEqual({ X: '', Z: '4006381333931' })
})

it('trouve le meilleur prix des 30 derniers jours, sinon de tout l’historique', () => {
  const achats = [['2026-03-30', 'A', 120], ['2026-03-10', 'B', 110], ['2026-03-01', 'C', 110], ['2026-01-05', 'D', 90]]
    .map(([date, magasin, prix]) => ({ date, magasin, prix }))
  expect(meilleurPrix(achats, new Date(2026, 2, 31))).toMatchObject({ achat: { magasin: 'B', prix: 110 }, recent: true })
  expect(meilleurPrix(achats, new Date(2026, 5, 1))).toMatchObject({ achat: { magasin: 'D', prix: 90 }, recent: false })
})

it('garde les prix vus en rayon, sans les compter comme des achats', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100], ['Y', 50]))
  const produit = async (nom) => (await produitsConnus()).find((p) => p.nom === nom)
  const { id } = await produit('X')
  await noterReleve(id, { date: '2026-01-09', magasin: 'Lidl', prix: 95 })
  await noterReleve(id, { date: '2026-01-09', magasin: ' Lidl ', prix: 90 }) // corrigé le jour même
  const p = await produit('X')
  expect(p.achats).toHaveLength(1)
  expect(tousLesPrix(p).map((x) => [x.magasin, x.prix, !!x.vu])).toEqual([['Lidl', 90, true], ['A', 100, false]])
  expect(meilleurPrix(tousLesPrix(p), new Date(2026, 0, 10)).achat).toMatchObject({ magasin: 'Lidl', prix: 90 })
  expect(mouvements(await produitsConnus())).toMatchObject({ hausses: [], ecarts: [{ ecart: 10 }] }) // moins cher chez Lidl
  for (const faux of [{ magasin: ' ', prix: 90 }, { magasin: 'Lidl', prix: null }, { magasin: 'Lidl', prix: 0 }])
    await expect(noterReleve(id, { date: '2026-01-09', ...faux })).rejects.toThrow('manque')

  const avant = await exporter()
  await restaurer(JSON.stringify(avant))
  expect(await exporter()).toEqual(avant)
  avant.donnees.produits.find((x) => x.id === id).releves = [{ prix: 'x' }]
  await expect(restaurer(JSON.stringify(avant))).rejects.toThrow()

  await fusionner(id, (await produit('Y')).id)
  const y = await produit('Y')
  expect(y.releves).toHaveLength(1)
  await retirerReleve(y.id, y.releves[0])
  expect((await produit('Y')).releves).toEqual([])
})

it('garde le rayon choisi à la main, aussi après une fusion', async () => {
  await importer(ticket('2026-01-01', 'A', ['PAIN DE MIE', 100], ['Y', 50]))
  const produit = async (nom) => (await produitsConnus()).find((p) => p.nom === nom)
  const p = await produit('PAIN DE MIE')
  expect(p).toMatchObject({ rayon: 'Boulangerie', devine: true })
  await classer(p.id, 'Épicerie sucrée')
  expect(await produit('PAIN DE MIE')).toMatchObject({ rayon: 'Épicerie sucrée', devine: false })
  await fusionner(p.id, (await produit('Y')).id)
  expect((await produit('Y')).rayon).toBe('Épicerie sucrée')
})

it('sépare hausses, baisses et écarts entre magasins', async () => {
  await importer(ticket('2026-01-01', 'A', ['MONTE', 100], ['BAISSE', 200], ['STABLE', 50]))
  await importer(ticket('2026-01-08', 'A', ['MONTE', 110], ['BAISSE', 150], ['STABLE', 50]))
  await importer(ticket('2026-01-05', 'B', ['STABLE', 40]))
  const m = mouvements(await produitsConnus())
  expect(m.hausses.map((x) => [x.produit.nom, x.ecart])).toEqual([['MONTE', 10]])
  expect(m.baisses.map((x) => [x.produit.nom, x.ecart])).toEqual([['BAISSE', -50]])
  expect(m.ecarts.map((x) => [x.produit.nom, x.ecart, x.magasins.map((y) => y.magasin)])).toEqual([['STABLE', 10, ['B', 'A']]])
})

it('garde le dernier changement après un rachat au même prix', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 149]))
  await importer(ticket('2026-01-15', 'A', ['X', 139]))
  await importer(ticket('2026-01-22', 'A', ['X', 139]))
  expect(mouvements(await produitsConnus()).baisses).toMatchObject([
    { ecart: -10, precedent: { date: '2026-01-01' }, dernier: { date: '2026-01-15' } },
  ])
})

it('importe des correspondances sans toucher à ce qui est déjà relié', async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100], ['Y', 100], ['Z', 100]))
  const [x] = await db.produits.toArray()
  await relierCode(x.id, '4006381333931')
  const fichier = (correspondances) => JSON.stringify({ application: 'tickets', correspondances })
  expect(await importerCorrespondances(fichier({ x: ['3564700004883'], Y: ['4006381333931', 'faux', '3274080005003'], ABSENT: ['59032823'] }))).toEqual({ relies: 2, renommes: 0 })
  const codes = Object.fromEntries((await db.produits.toArray()).map((p) => [p.nom, codesDe(p)]))
  expect(codes).toEqual({ X: ['4006381333931', '3564700004883'], Y: ['3274080005003'], Z: [] })
  await expect(importerCorrespondances('{}')).rejects.toThrow('correspondances')
  await expect(importerCorrespondances(fichier({ X: 'a' }))).rejects.toThrow('correspondances')
})

it('importe des noms lisibles, sans toucher aux noms choisis ni mélanger deux produits', async () => {
  await importer(ticket('2026-01-01', 'A', ['BLC DINDE X4', 170], ['PH BLANC X 12', 475], ['PH BLANC,12P', 475], ['LAIT', 100]))
  const [, , , lait] = await db.produits.toArray()
  await renommer(lait.id, 'Mon lait')
  const fichier = JSON.stringify({
    application: 'tickets', correspondances: { LAIT: ['3274080005003'] },
    noms: { 'BLC DINDE X4': 'Blanc de dinde', 'PH BLANC X 12': 'Papier toilette', 'PH BLANC,12P': 'Papier toilette', LAIT: 'Lait demi-écrémé' },
  })
  expect(await importerCorrespondances(fichier)).toEqual({ relies: 1, renommes: 2 })
  expect(await importerCorrespondances(fichier)).toEqual({ relies: 0, renommes: 0 })
  await importer(ticket('2026-01-08', 'A', ['BLC DINDE X4', 180])) // le ticket suivant retrouve le produit renommé
  const produits = await produitsConnus()
  expect(produits.map((p) => [p.nom, p.ticket, p.rayon])).toEqual([
    ['Blanc de dinde', 'BLC DINDE X4', 'Charcuterie et traiteur'], ['Mon lait', 'LAIT', 'Crèmerie et frais'],
    ['Papier toilette', 'PH BLANC X 12', 'Hygiène et beauté'], ['PH BLANC,12P', 'PH BLANC,12P', 'Hygiène et beauté'],
  ])
  expect(produits[0].achats).toHaveLength(2)
  await expect(importerCorrespondances(JSON.stringify({ application: 'tickets', correspondances: {}, noms: { LAIT: 3 } }))).rejects.toThrow('correspondances')
})

it("donne le détail d'un ticket : ordre imprimé, nom corrigé, remise", async () => {
  const id = await importer(ticket('2026-01-01', 'A', ['ZESTE', 100, 2], ['AIL', 50], ['REMISE AIL', -10]))
  await importer(ticket('2026-01-02', 'A', ['AUTRE', 300]))
  await renommer((await db.produits.where('cle').equals('ZESTE').first()).id, 'Zeste de citron')
  expect((await lignesDe(id)).map((l) => [l.nom, l.lu, l.quantite, l.prix])).toEqual([['Zeste de citron', 'ZESTE', 2, 100], ['AIL', 'AIL', 1, 50], ['REMISE AIL', 'REMISE AIL', 1, -10]])
})

it("note le prix d'un produit jamais acheté, retrouvé par son code", async () => {
  await noterNouveau('Compote 4 x 90 g', '3000000000001', { date: '2026-01-05', magasin: 'B', prix: 150, lot: 4 })
  const [p] = await produitsConnus()
  expect([p.nom, codesDe(p), p.achats, p.lot]).toEqual(['Compote 4 x 90 g', ['3000000000001'], [], 4])
  expect(p.dernier).toMatchObject({ prix: 150, magasin: 'B', vu: true })
  expect(mouvements([p])).toEqual({ hausses: [], baisses: [], ecarts: [] })
  await restaurer(JSON.stringify(await exporter()))
  await retirerReleve(p.id, p.releves[0])
  expect(await produitsConnus()).toEqual([]) // plus aucun prix : il disparaît
  await noterNouveau('Compote 4 x 90 g', '3000000000001', { date: '2026-01-06', magasin: 'B', prix: 140, lot: 4 })
  expect(await db.produits.count()).toBe(1)
})

it("compare une bouteille seule au pack, et suit le nombre d'unités corrigé", async () => {
  await importer(ticket('2026-01-01', 'A', ['EAU 6X1L5', 300]))
  const [{ id, lot }] = await produitsConnus()
  expect(lot).toBe(6)
  await noterReleve(id, { date: '2026-01-02', magasin: 'B', prix: 60, lot, seul: true })
  const vu = async () => (await produitsConnus())[0].releves[0].prix
  expect(await vu()).toBe(360)
  await fixerLot(id, 8)
  expect(await vu()).toBe(480)
})

it('suit le prix au kilo d\'un produit pesé, pas son montant', async () => {
  const peser = (date, poids, kilo, prix) => { const t = ticket(date, 'A', ['NAVET', prix]); Object.assign(t.lignes[0], { poids, kilo }); return importer(t) }
  await peser('2026-01-01', 500, 200, 100)
  const id = await peser('2026-01-02', 1500, 200, 300)
  await peser('2026-01-03', 500, 800, 110) // poids ou kilo mal lu : ignoré
  const [p] = await produitsConnus()
  expect([p.parKilo, p.achats.map((a) => a.prix), p.dernier.montant, p.lot]).toEqual([true, [200, 200], 300, 1])
  expect(mouvements([p]).hausses).toEqual([])
  expect(await lignesDe(id)).toMatchObject([{ prix: 300, poids: 1500, kilo: 200 }])
  await restaurer(JSON.stringify(await exporter()))
  await peser('2026-01-04', 1000, 220, 220)
  expect(mouvements(await produitsConnus()).hausses[0].ecart).toBe(20)
})

it('propose un produit déjà acheté quand le nom lu est trop abîmé, sans le remplacer', async () => {
  await importer(ticket('2026-01-01', 'A', ['SALADE VERTE KILO', 129], ['PLAT TEST 100G', 200]))
  const lire = async (...noms) => (await nommer(ticket('2026-01-08', 'A', ...noms.map((x) => [x, 100])))).lignes
  const [salade, plat, autre] = await lire('3ALADE XERTE KILO', 'PLAT TEST 400G', 'AUTRE CHOSE')
  expect(salade).toMatchObject({ texte: '3ALADE XERTE KILO', propose: 'SALADE VERTE KILO' })
  expect([plat.propose, autre.propose]).toEqual([undefined, undefined])
  // Validé une fois, il est reconnu ensuite.
  await enregistrerTicket({ ...ticket('2026-01-08', 'A', ['', 129]), lignes: [{ ...salade, prix: 129, texte: salade.propose }] })
  expect((await lire('3ALADE XERTE KILO'))[0].texte).toBe('SALADE VERTE KILO')
  expect(await db.produits.count()).toBe(2)
})

it("propose un produit d'après la meilleure des lectures de la photo", async () => {
  await importer(ticket('2026-01-01', 'A', ['SALADE VERTE', 129]))
  const t = ticket('2026-01-08', 'A', ['3A_ DE <ERTE', 129])
  expect((await nommer(t)).lignes[0].propose).toBeUndefined()
  t.lignes[0].variantes = ['3A_ DE <ERTE', 'SALADE XERTE']
  expect((await nommer(t)).lignes[0]).toMatchObject({ texte: '3A_ DE <ERTE', propose: 'SALADE VERTE' })
})

it("propose l'année la plus récente qui n'est pas à venir", () => {
  const le = new Date('2026-12-28T12:00:00Z')
  expect(['2025-11-09', '2020-12-30', '2026-11-09'].map((d) => plusRecente(d, le))).toEqual(['2026-11-09', '2025-12-30', ''])
})

it('retrouve un nom très abîmé sans proposer un autre produit', async () => {
  await importer(ticket('2026-01-01', 'A', ['TOMATE GRISETTE', 129], ['TOMATE CERISE VRAC', 200]))
  const lignes = (await nommer(ticket('2026-01-08', 'A', ['HONATE 4PISETTE', 100], ['TOMME NOIRE', 100]))).lignes
  expect(lignes.map((l) => l.propose)).toEqual(['TOMATE GRISETTE', undefined])
})

it('propose le nom corrigé à la main, même si le premier ticket était très mal lu', async () => {
  const premier = await nommer(ticket('2026-01-01', 'A', ['3A_ DE <ERTE GRISE', 129]))
  premier.lignes[0].texte = 'SALADE VERTE GRISE'
  await enregistrerTicket(premier)
  const [l] = (await nommer(ticket('2026-01-08', 'A', ['ALADE 4ERTE GRISE', 149]))).lignes
  expect(l).toMatchObject({ texte: 'ALADE 4ERTE GRISE', propose: 'SALADE VERTE GRISE' })
})

it('renomme un magasin partout, et pour les tickets suivants', async () => {
  await importer(ticket('2026-01-01', 'Leclerc Pesran', ['X', 100]))
  await importer(ticket('2026-01-02', 'Leclerc Persan', ['X', 120]))
  const [{ id }] = await produitsConnus()
  await noterReleve(id, { date: '2026-01-03', magasin: 'Leclerc Persan', prix: 90 })
  await noterReleve(id, { date: '2026-01-03', magasin: 'Leclerc Pesran', prix: 95 })
  await db.liste.add({ texte: 'X', quantite: 1, coche: false, magasin: 'Leclerc Pesran' })
  await renommerMagasin('Leclerc Pesran', ' Leclerc Persan ')
  expect((await db.liste.toArray())[0].magasin).toBe('Leclerc Persan')
  expect(await magasinsConnus()).toMatchObject([{ nom: 'Leclerc Persan', tickets: 2 }])
  const [p] = await produitsConnus()
  expect(p.releves).toMatchObject([{ prix: 95 }]) // le dernier noté ce jour-là
  expect(mouvements([p]).hausses).toMatchObject([{ ecart: 20 }])
  for (const exact of [true, false]) expect((await nommer({ ...ticket('2026-01-08', 'Leclerc Pesran', ['X', 100]), exact })).magasin).toBe('Leclerc Persan')
  await expect(renommerMagasin('Leclerc Persan', ' ')).rejects.toThrow('nom')
})

it("ne devine pas la ville d'un ticket qui ne dit que l'enseigne", async () => {
  await importer(ticket('2026-01-01', 'Leclerc', ['X', 100]))
  await renommerMagasin('Leclerc', 'Leclerc Persan')
  expect((await nommer(ticket('2026-01-08', 'Leclerc', ['X', 100]))).magasin).toBe('Leclerc')
})

it('classe les achats fréquents sans le Drive, sauf si tout vient du Drive', async () => {
  for (const jour of ['01', '02', '03']) await importer(ticket(`2026-01-${jour}`, 'Leclerc Persan Drive', ['LAIT', 100], ['RIZ', 200]))
  const noms = async () => achetesSouvent(await produitsConnus()).map((p) => p.nom)
  expect(await noms()).toEqual(['LAIT', 'RIZ'])
  await importer(ticket('2026-01-04', 'Leclerc Persan', ['PAIN', 90], ['RIZ', 200]))
  await importer(ticket('2026-01-05', 'Leclerc Persan', ['PAIN', 90]))
  expect(await noms()).toEqual(['PAIN', 'RIZ'])
})

it("propose ce qu'on achète dans le magasin choisi, ou partout s'il n'a pas de ticket", async () => {
  for (const jour of ['01', '02']) await importer(ticket(`2026-01-${jour}`, 'A', ['LAIT', 100], ['RIZ', 200]))
  await importer(ticket('2026-01-03', 'B', ['RIZ', 190], ['PAIN', 90]))
  await importer(ticket('2026-01-04', 'B', ['PAIN', 90]))
  await importer(ticket('2026-01-05', 'C Drive', ['SEL', 50]))
  const noms = async (m) => achetesSouvent(await produitsConnus(), m).map((p) => p.nom)
  expect(await noms('B')).toEqual(['PAIN', 'RIZ'])
  expect(await noms('C Drive')).toEqual(['SEL']) // choisi exprès : le Drive compte
  expect(await noms('Lidl')).toEqual(await noms(''))
  expect(await noms('')).toEqual(['RIZ', 'PAIN', 'LAIT']) // à égalité, le plus récent
})

it('garde le quotidien et attend 3 mois pour un achat de fête', async () => {
  const noms = async () => achetesSouvent(await produitsConnus()).map((p) => p.nom)
  await importer(ticket('2026-11-24', 'Leclerc Persan', ['BALLOTIN LAIT', 876], ['BANANE', 100], ['POMME', 100], ['LESSIVE', 500], ['JAMBON', 300]))
  expect(await noms()).toEqual(['BANANE', 'JAMBON', 'POMME', 'LESSIVE']) // les rayons alternent, puis l'entretien
  await importer(ticket('2026-12-01', 'Leclerc Persan', ['BALLOTIN LAIT', 876]))
  await importer(ticket('2026-12-24', 'Leclerc Persan', ['BALLOTIN LAIT', 876]))
  expect(await noms()).not.toContain('BALLOTIN LAIT') // trois fois, mais sur deux mois : Noël
  await importer(ticket('2027-01-24', 'Leclerc Persan', ['BALLOTIN LAIT', 876]))
  expect((await noms())[0]).toBe('BALLOTIN LAIT')
})

it('donne le prix du magasin choisi et signale moins cher ailleurs', async () => {
  await importer(ticket('2026-03-01', 'B', ['X', 100]))
  await importer(ticket('2026-03-10', 'A', ['X', 120]))
  const [p] = await produitsConnus()
  const le = new Date(2026, 2, 15)
  expect(prixChez(p, 'A', [], le)).toMatchObject({ paye: 120, ailleurs: '', mieux: { magasin: 'B', prix: 100 } })
  expect(prixChez(p, 'B', [], le)).toMatchObject({ paye: 100, ailleurs: '', mieux: null })
  expect(prixChez(p, 'C', [], le)).toMatchObject({ paye: 120, ailleurs: 'A' }) // jamais acheté là : dernier prix, en disant d'où il vient
  expect(prixChez(p, '', [], le)).toMatchObject({ paye: 120, ailleurs: '' })
  expect(prixChez(p, 'A', ['B'], le).mieux).toBe(null) // B est caché
  expect(prixChez(p, 'A', [], new Date(2026, 8, 1)).mieux).toBe(null) // trop vieux pour y croire
})

it('donne à chaque magasin une couleur stable, gardée au renommage et dans la sauvegarde', async () => {
  await importer(ticket('2026-01-01', 'B', ['X', 100]))
  const [b] = await magasinsConnus()
  await importer(ticket('2026-01-02', 'A', ['X', 100]))
  const [a, encore] = await magasinsConnus()
  expect(encore.couleur).toBe(b.couleur) // A arrive avant dans l'alphabet, B ne change pas
  expect(a.couleur).not.toBe(b.couleur)
  await reglerMagasin('B', { couleur: 'rose', cache: true })
  await renommerMagasin('B', 'C')
  await restaurer(JSON.stringify(await exporter()))
  expect(await magasinsConnus()).toMatchObject([{ nom: 'A' }, { nom: 'C', couleur: 'rose', cache: true, tickets: 1, utilise: true }])
  await reglerMagasin('Lidl', { cache: false }) // ajouté à la main
  expect((await magasinsConnus())[2]).toMatchObject({ nom: 'Lidl', utilise: false })
  await retirerMagasin('Lidl')
  expect(await magasinsConnus()).toHaveLength(2)
})

it("restaure une sauvegarde d'avant les réglages de magasin", async () => {
  await importer(ticket('2026-01-01', 'A', ['X', 100]))
  const s = await exporter()
  delete s.donnees.magasins
  await restaurer(JSON.stringify(s))
  expect(await magasinsConnus()).toMatchObject([{ nom: 'A', tickets: 1 }])
})

it('ne cherche pas de nom de produit à une remise', async () => {
  await importer(ticket('2026-01-01', 'A', ['RADIS ROSE', 100]))
  const t = await nommer({ ...ticket('2026-01-02', 'A', ['X', 500], ['RADIS ROSF', -100]) }, { noms: [], marques: [] })
  expect(t.lignes[1]).toEqual({ texte: 'RADIS ROSF', lu: 'RADIS ROSF', prix: -100, quantite: 1 })
})

it("range un article ajouté dans le magasin le moins cher, sans deviner un prix inconnu", async () => {
  await importer(ticket('2026-03-01', 'B', ['X', 100], ['STEAK', 500], ['STEAK', 600]))
  await importer(ticket('2026-03-10', 'A', ['X', 120], ['STEAK', 900], ['STEAK', 800], ['Y', 50]))
  const [steak, x, y] = await produitsConnus()
  const le = new Date(2026, 2, 15)
  expect(ouAcheter(x, [], le)).toBe('B')
  expect(ouAcheter(x, ['B'], le)).toBe('A') // B est caché
  expect(ouAcheter(y, [], le)).toBe('A')
  expect(ouAcheter(steak, [], le)).toBe('A') // au poids : le dernier magasin
  expect(ouAcheter(x, [], new Date(2026, 8, 1))).toBe('') // prix trop vieux
})

it("remplit la liste habituelle, Drive compris, avec la quantité habituelle", async () => {
  const le = new Date(2026, 11, 28)
  await importer(ticket('2026-06-01', 'A', ['SEL', 50]))
  await importer(ticket('2026-11-10', 'A Drive', ['LAIT', 100, 3], ['PAIN', 90], ['BALLOTIN LAIT', 800]))
  await importer(ticket('2026-11-24', 'A Drive', ['LAIT', 100, 3], ['RIZ', 200]))
  await importer(ticket('2026-12-24', 'B', ['LAIT', 110, 9], ['PAIN', 90, 2], ['SEL', 50], ['RIZ', 200, 2], ['RIZ', 200], ['BALLOTIN LAIT', 800]))
  await importer(ticket('2026-12-24', 'A Drive', ['EAU', 300]))
  await importer(ticket('2026-12-24', 'B', ['EAU', 310]))
  const produits = await produitsConnus()
  const noms = (m) => listeHabituelle(produits, m, le).map(({ p, quantite }) => [p.nom, quantite])
  // SEL : une fois en 3 mois. EAU : deux tickets le même jour. BALLOTIN : achat de fête.
  expect(noms('A Drive')).toEqual([['LAIT', 3], ['PAIN', 1], ['RIZ', 1]])
  expect(noms('B')).toEqual([['LAIT', 3], ['PAIN', 1], ['RIZ', 1]])
  expect(noms('C')).toEqual([])
})

it("n'envoie pas vers un prix seulement vu en rayon quand on connaît moins cher, même dans un magasin caché", async () => {
  for (const jour of ['01', '08']) await importer(ticket(`2026-03-${jour}`, 'A Drive', ['EAU', 100]))
  const [{ id }] = await produitsConnus()
  await noterReleve(id, { date: '2026-03-09', magasin: 'B', prix: 105 })
  const [eau] = await produitsConnus()
  expect(ouAcheter(eau, ['A Drive'], new Date(2026, 2, 15))).toBe('')
  expect(ouAcheter(eau, [], new Date(2026, 2, 15))).toBe('A Drive')
  expect(listeHabituelle([eau], 'B', new Date(2026, 2, 15))).toEqual([]) // jamais acheté là
})

it("calcule ce que coûte un transfert vers un autre magasin", async () => {
  await importer(ticket('2026-03-01', 'A', ['LAIT', 100], ['RIZ', 200], ['SEL', 50]))
  await importer(ticket('2026-03-02', 'B', ['LAIT', 110], ['RIZ', 190], ['EAU', 30]))
  const le = new Date(2026, 2, 15)
  const p = Object.fromEntries((await produitsConnus()).map((x) => [x.nom, x]))
  const [lait, riz, sel, eau] = [{ p: p.LAIT, quantite: 3 }, { p: p.RIZ, quantite: 1 }, { p: p.SEL, quantite: 1 }, { p: p.EAU, quantite: 1 }]
  expect(transfert([lait, riz], 'A', 'B', le)).toEqual({ connus: [lait, riz], ecart: 20 })
  expect(transfert([lait, sel, { quantite: 1 }], 'A', 'B', le)).toEqual({ connus: [lait], ecart: 30 }) // sel : prix inconnu là-bas
  expect(transfert([eau, lait], 'A', 'B', le)).toEqual({ connus: [eau, lait], ecart: null }) // eau : prix inconnu ici
  expect(transfert([lait], 'A', 'B', new Date(2026, 8, 1)).connus).toEqual([]) // trop vieux
})
