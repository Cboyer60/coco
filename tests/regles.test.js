import { describe, expect, it } from 'vitest'
import { lireTicket } from '../src/lecture/regles.js'
import { centimes, controler, euros, prixTape } from '../src/controle.js'

const tete = `CENTRE E.LECLERC
RUE DU TEST
95000 VILLE-TEST
TEL:01 00 00 00 00
Caisse 001-0001 5 janvier 2025 09:15
Ticket 05/01/25 0 00AA 00B00
TTC    TVA
`
const lire = (...pages) => lireTicket([tete + pages[0], ...pages.slice(1)])

describe('entête', () => {
  it('lit magasin, date, heure et caisse', () => {
    expect(lire('')).toMatchObject({ enseigne: 'Leclerc', magasin: 'Leclerc Ville-Test', date: '2025-01-05', heure: '09:15', caisse: '001-0001' })
  })
  it.each([
    ["E.Leclerc L'AUTRE TEST\nCaisse Drive 100-1000 — 6 déc. 2025", "Leclerc L'Autre Test Drive", '2025-12-06', '100-1000'],
    ['E.Leclerc Site E.Leclerc\nCaisse 200-2000 —- 9 nov. 2025', 'Leclerc Site', '2025-11-09', '200-2000'],
    ['E. LECLERC AILLEURS\nCaisse 002-0002 1 mars 2025 10:20', 'Leclerc Ailleurs', '2025-03-01', '002-0002'],
    ['E.Leclerc ®@\nE. LECLERC AILLEURS\nCaisse 002-0002 1 mars 2025', 'Leclerc Ailleurs', '2025-03-01', '002-0002'],
    ['E.Leclerc (B)\n95000 VILLE-TEST\nCaisse 002-0002 1 mars 2025', 'Leclerc Ville-Test', '2025-03-01', '002-0002'],
    ['AUTRE\nCaisse 1-2 31 février 2026', '', '', '1-2'],
  ])('%s', (texte, magasin, date, caisse) => {
    expect(lireTicket([texte])).toMatchObject({ magasin, date, caisse })
  })
})

describe('lignes', () => {
  it('lit articles, quantités, codes TVA collés et rayons', () => {
    const t = lire(`>> EPICERIE
SAUCE TEST 30G
3 X 0.60€                1.80   1
SODA TEST, ,4X1.5L                      5.211
x JUS DE POMME 1L         1,47   L
PLAT TEST S,0GM/BIO 450,450G

2x 16.15                                                     12.30
Total 7 articles          20.78
CB 1234                   20.78`)
    expect(t.lignes).toMatchObject([
      { texte: 'SAUCE TEST 30G', quantite: 3, prix: 60 },
      { texte: 'SODA TEST, ,4X1.5L', quantite: 1, prix: 521 },
      { texte: 'JUS DE POMME 1L', quantite: 1, prix: 147 },
      { texte: 'PLAT TEST S,0GM/BIO 450,450G', quantite: 2, prix: 615 },
    ])
    expect(t.lignes.map((l) => l.rayon)).toEqual(Array(4).fill('EPICERIE'))
    expect(controler(t)).toMatchObject({ somme: 2078, articles: 7, ok: true })
  })
  it('tolère une ponctuation parasite autour du prix', () => {
    const t = lire('SAUCE 30G\n3 X 0.60€    1.80: 1\nFROMAGE 125G   1:25\nTotal 4 articles 3.05')
    expect(controler(t).ok).toBe(true)
  })
  it('ignore les signes parasites d’une photo', () => {
    const t = lire('; « SAUCE 30G 2.00\n‘ * PAIN 1.00\n? Total 2 articles 3.00')
    expect(t.lignes.map((l) => l.texte)).toEqual(['SAUCE 30G', 'PAIN'])
    expect(controler(t).ok).toBe(true)
  })
  it('retire la ligne répétée au saut de page', () => {
    const t = lire('A 1.00\nSOUPE 1.30', 'SOUPE 1.30\nB 2.00\nTotal 3 articles 4.30')
    expect(t.lignes.map((l) => l.texte)).toEqual(['A', 'SOUPE', 'B'])
  })
  it('retire une quantité répétée seule au saut de page', () => {
    const t = lire('COURGE 600G\n2x 2.00 4.00', '2x 2.00 4.00\nB 2.00\nTotal 3 articles 6.00')
    expect(controler(t).ok).toBe(true)
  })
  it('garde un vrai doublon au saut de page si le total le demande', () => {
    const t = lire('STEAK 9.30', 'STEAK 9.30\nB 2.00\nTotal 3 articles 20.60')
    expect(controler(t)).toMatchObject({ articles: 3, ok: true })
  })
  it('compte une remise dans la somme, pas dans les articles', () => {
    const t = lire('A 3.00\nREMISE -0.50\nTotal 1 article 2.50')
    expect(controler(t).ok).toBe(true)
  })
  it("s'arrête au paiement si le total est illisible", () => {
    const t = lire('A 3.00\nTot4l l article 3.00 E\nCB WEB 3.00\nCARTE 1234 9.99')
    expect(t.total).toBeNull()
    expect(JSON.stringify(t.lignes)).not.toMatch(/CB|CARTE/)
    expect(controler(t).ok).toBe(false)
  })
  it('accepte un document vide', () => {
    expect(controler(lireTicket([''])).ok).toBe(false)
  })
})

it('refuse un écart de prix ou de nombre d’articles', () => {
  const t = lire('A 1.00\nTotal 1 article 1.00')
  expect(controler(t).ok).toBe(true)
  expect(controler({ ...t, total: 101 }).ok).toBe(false)
  expect(controler({ ...t, nbArticles: 2 }).ok).toBe(false)
  expect(controler({ ...t, lignes: [{ texte: 'A', quantite: 1, prix: null }] }).ok).toBe(false)
})

it('convertit les montants', () => {
  expect(centimes('6,86')).toBe(686)
  expect(centimes('6.8 €')).toBe(680)
  expect(centimes('-0,50')).toBe(-50)
  expect(centimes('')).toBeNull()
  expect(centimes('abc')).toBeNull()
  expect(euros(680)).toBe('6,80')
})

it('lit une quantité dont le X devient % et le € devient 6', () => {
  const t = lireTicket(['E.LECLERC VILLE\nCaisse 001-0001 01 janvier 2026 10:00\nLESSIVE\n2% 2.106 4.20 4\nCHOCOLAT\n2 X 3.506 1.00 1\nTotal 4 articles 11.20'])
  expect(t.lignes.map(({ texte, quantite, prix, unitaire }) => [texte, quantite, prix, unitaire])).toEqual([['LESSIVE', 2, 210, undefined], ['CHOCOLAT', 2, 50, 350]])
})

it('relève le montant payé par carte', () => {
  const lire = (cb) => lireTicket([`E.LECLERC VILLE\nCaisse 001-0001 01 janvier 2026 10:00\nLESSIVE 4.20 4\nTotal 1 article 4.80\n${cb}`]).paye
  expect([lire('CB 4.20'), lire('Bon imm 4.20')]).toEqual([420, undefined])
})

it('lit un ticket Auchan', () => {
  const t = lireTicket([`Ruchal
AUCHAN VILLE
Téléphone : 01.02,03.04.05
www. auchan. fr
Vous avez été accueilli par SCO
Le 02 janvier 2026 à 09:10:11
Caisse : 12 Ticket ; 345
Hôte(sse) : 67 _
*AUCHAN COMPOTE POI.. 1,50
*MARQUE PLAT ….. 2,00
*SODA ZERO PET 1,5L 1,25
Total 4,75 €
TVA% TVA Net Brut
5,50 0,25 4,50 4,75
Reçu CARTE BANCAIRE 4,75
TOT. ARTICLES ELIGIBLES TR 4,75
3 Articles
vous auriez cagnotté :0,10 Euros`])
  expect(t).toMatchObject({ enseigne: 'Auchan', magasin: 'Auchan Ville', date: '2026-01-02', heure: '09:10', caisse: '12-345', total: 475, paye: 475, nbArticles: 3 })
  expect(t.lignes.map((l) => [l.texte, l.prix])).toEqual([['AUCHAN COMPOTE POI', 150], ['MARQUE PLAT', 200], ['SODA ZERO PET 1,5L', 125]])
  expect(controler(t).ok).toBe(true)
})

it('refuse une date à venir, mal lue', () => {
  expect(lireTicket(['E.LECLERC VILLE\nCaisse 001-0001 01 janvier 2076 10:00']).date).toBe('')
})

it("reconnaît l'enseigne en bas du ticket quand le haut est illisible", () => {
  const t = lireTicket([`cha
Caisse : 12 Ticket : 345
*MARQUE PLAT .. 2,00
Total 2,00 €
1 Articles
www. auchan. fr`])
  expect(t).toMatchObject({ enseigne: 'Auchan', magasin: 'Auchan', total: 200, nbArticles: 1 })
})

it("ne prend pas le bloc TVA pour des articles quand le total n'est pas lu", () => {
  const t = lireTicket([`AUCHAN VILLE
Caisse : 12 Ticket : 345
*MARQUE PLAT .. 2,00
TVA% TVA Net Brut
5,50 0,10 1,90 2,00
Reçu CARTE BANCAIRE 2,00
1 Articles`])
  expect(t).toMatchObject({ total: null, paye: 200, nbArticles: 1 })
  expect(t.lignes).toHaveLength(1)
})

it('lit un ticket Marché Frais : quantité, prix unitaire et montant sur la même ligne', () => {
  const t = lireTicket([`MARCHE FRAIS \\
Av. du Test
95000 Ville
TVA intracom
02/01/2026 10:11:12 N° Ticket vente 123456
Caissier 1 Test *
B0000 0000 3,0.15 Caisse 001
T Qt Description PU TTC
D 1x *250G PAIN TEST 0,80 € 0,80 €
D 4x +TOMATE GROS. 1,20 € 4,80 €
D Ix *YAOURT X4 340G 2,00 € 2,00 &€
3 LIGNES 6 ARTICLES
TVA Taux Mt.HT Mt.TVA Mt.TTC
D 5,5% 7,20 € 0,40 € 7,60 €
TOTAL HT 7,20 €
NET TTC 7,60 €
CB SSC 7,60 €`])
  expect(t).toMatchObject({ enseigne: 'Marché Frais', magasin: 'Marché Frais Ville', date: '2026-01-02', heure: '10:11', caisse: '123456', total: 760, paye: 760, nbArticles: 6 })
  expect(t.lignes.map((l) => [l.texte, l.quantite, l.prix])).toEqual([['250G PAIN TEST', 1, 80], ['TOMATE GROS.', 4, 120], ['YAOURT X4 340G', 1, 200]])
  expect(controler(t).ok).toBe(true)
})

it('lit un produit pesé : son nom, son poids et son prix au kilo', () => {
  const t = lireTicket([`MARCHE FRAIS
95000 Ville
02/01/2026 10:11:12 N° Ticket vente 1234
B0000 Caisse 001
T Qt Description PU TTC
D 2x *PAIN TEST 0,80 € 1,60 €
D) xNAVET VRAC.
NET 0,500 kg x 2,10 €/ka 1,05 €
PT 0,004 kg
2 LIGNES 3 ARTICLES
NET TIC 2,65 €
CB SSC 2,65 €`])
  expect(t.lignes[1]).toMatchObject({ texte: 'NAVET VRAC.', quantite: 1, prix: 105, poids: 500, kilo: 210 })
  expect([t.lignes.length, t.total, controler(t).ok]).toEqual([2, 265, true])
})

it("garde le bon modèle quand le nom du magasin est illisible, sans l'inventer", () => {
  const t = lireTicket([`T Qt Description PU TTC
D 2x *PAIN TEST 0,80 € 1,60 €
2 LIGHES 2 ARTICLES
VA Taux Mt.HT Mt.TVA Mt.TTC
0 5,5% 1,50 € 0,10 € 1,60 €
NET TTC 1,60 €`])
  expect(t).toMatchObject({ enseigne: '', magasin: '', total: 160, nbArticles: 2 })
  expect(t.lignes).toEqual([expect.objectContaining({ texte: 'PAIN TEST', quantite: 2, prix: 80 })])
})

it('ne prend pas la fin du Siret pour un code postal', () => {
  const t = lireTicket([`MARCHE FRAIS
Siret 111 222 333 00020 - NAF 0000Z
02/01/2026 10:11:12 N° Ticket vente 1234
T Qt Description PU TTC`])
  expect(t.magasin).toBe('Marché Frais')
})

it('lit un Marché Frais à l\'encre usée', () => {
  const t = lireTicket([`WA20HE FRAIS
95000 Ville
02/01/2026 10:11:12 N° Ticket vente 1234
T Ut D:sc-iption PJ TTC
D 7x *PAIN TEST 0,80 € 1,60 € :
DO x2AVET VRAC KILO
NET 0,500 K3 x 2,10 €/<g 1,05 € -
2 LIGN:S 3 ART-CLES
NET TTZ 2,65 €
CB SSC 2,65 €`])
  expect(t).toMatchObject({ magasin: 'Marché Frais Ville', date: '2026-01-02', total: 265, nbArticles: 3 })
  expect(t.lignes).toMatchObject([{ texte: 'PAIN TEST', quantite: 2, prix: 80 }, { texte: '2AVET VRAC KILO', prix: 105, poids: 500 }])
})

it("découpe une ligne même avec un signe parasite après le prix, et l'étoile lue X", () => {
  const t = lireTicket([`MARCHE FRAIS
95000 Ville
02/01/2026 10:11:12 N° Ticket vente 1234
T Qt Description PU TTC
D 2X XHAVET 4ERT 0,80) € 1,60 €
1 LIGNES 2 ARTICLES
NET TTC 1,60 €`])
  expect(t.lignes).toMatchObject([{ texte: 'HAVET 4ERT', quantite: 2, prix: 80 }])
})

it('lit un Marché Frais dont la photo coupe le bord gauche', () => {
  const t = lireTicket([`Qt Description PU TTC
*NAVET VRAC.
ET 0,500 kg x 2,10 €/kg 1,05 €
T 0,004 kg
2X *PAIN TEST 0,80 € 1,60 €
x *YAOURT TEST 1,20 € 3,60 €
4X125G FROMAGE TEST 2,00 € 2,00 €
IGNES 7 ARTICLES
Taux Mt.HT Mt.TVA Mt.TTC
5,5% 7,82€ 0,43€ 8,25€
AT 7,82 €
TTC 8,25 €
SSC 8,03 €`])
  expect(t.lignes.map((l) => [l.texte, l.quantite, l.prix])).toEqual([['NAVET VRAC.', 1, 105], ['PAIN TEST', 2, 80], ['YAOURT TEST', 3, 120], ['4X125G FROMAGE TEST', 1, 200]])
  expect(t).toMatchObject({ total: 825, nbArticles: 7, magasin: '' })
})

it('retrouve le total par la TVA quand la ligne du total est perdue', () => {
  const t = lireTicket([`MARCHE FRAIS
T Qt Description PU TTC
D 1x *PAIN TEST 8,25 € 8,25 €
D 5,5% 7,82 € 0,43 € 8,25 €`])
  expect(t.lignes).toHaveLength(1)
  expect(t.total).toBe(825)
})

const LIDL = `~ LeDL
Avenue du Test
FR95000LA VILLE.EN TEST
Ticket de vente
Article P.U.EUR Qté EUR
54 Gaufre test T5 / 4,00 1 4,00 À
Rabais 20% -0,80
“A Compote pom. test 1,10 4 440AT
À Tarte test 5,00 GG AT
Prix en baisse -1,00
Lait UHT 1L “1,05 2 2,10 A T
Nombre de lignes: 4
A payer 13,70
12,99 HT
Total éligible TR (T) : 9,10
Carte 13,70
TVA Taux MONT.TTC MONT.TVA TOTAL HT
A 5,5 % 13,70 0,71 12,99
Total Promotion 1,80
4200 123456/01/09/01 02.01.26 10:11:12
GKR12.08.10.01-SP03
Disponibles sur lidl.fr`

it('lit un ticket Lidl : prix unitaire et quantité, rabais, date en bas', () => {
  const t = lireTicket([LIDL])
  expect(t).toMatchObject({ enseigne: 'Lidl', magasin: 'Lidl La Ville En Test', date: '2026-01-02', heure: '10:11', caisse: '123456', total: 1370, paye: 1370, nbArticles: 8 })
  expect(t.lignes.map((l) => [l.texte, l.quantite, l.prix])).toEqual([
    ['54 Gaufre test T5', 1, 400], ['Rabais 20%', 1, -80], ['Compote pom. test', 4, 110], ['Tarte test', 1, 500], ['Prix en baisse', 1, -100], ['Lait UHT 1L', 2, 105],
  ])
  expect(controler(t).ok).toBe(true)
})

it("ne compte pas les articles d'un ticket Lidl s'il manque une ligne", () => {
  expect(lireTicket([LIDL.replace(/À Tarte.*\n/, '')])).toMatchObject({ nbArticles: null, nbLignes: 4 })
})

it('reconnaît une ligne Lidl sûre : prix × quantité redonne le montant, même collé à ses codes', () => {
  const [a, b, c] = lireTicket([LIDL]).lignes.filter((l) => l.prix > 0)
  expect([a.sur, b.sur, c.sur]).toEqual([true, true, undefined])
})

it('lit un rabais Lidl au nom abîmé et sans signe comme une remise, pas un article à 20 %', () => {
  const lignes = (l) => lireTicket([LIDL.replace('Rabais 20% -0,80', l)]).lignes.slice(1, 2)
  expect(lignes('Rabals 20% 0,80')).toMatchObject([{ prix: -80 }])
  expect(lignes('Rabais 20% —0,80')).toMatchObject([{ prix: -80 }])
  expect(lignes('Fromage 20% 0,80 1 0,80 A T')).toMatchObject([{ texte: 'Fromage 20%', prix: 80 }])
})

it('comprend un prix tapé avec ou sans virgule', () => {
  expect(['4,79', '4.79', '479', '4,7', '5', '5,', '12', '17090', ' 4,79 €'].map(prixTape)).toEqual([479, 479, 479, 470, 500, 500, 1200, 17090, 479])
  expect(['', ',', '4,799', 'abc'].map(prixTape)).toEqual([null, null, null, null])
})
