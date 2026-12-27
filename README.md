# Mes tickets

Application web (Vue, PWA) qui lit des tickets Leclerc, en PDF ou en photo, sur l'appareil, sans IA ni serveur.

```bash
npm install
npm run dev      # développement
npm test         # tests
npm run build    # version à publier, dans dist/
npm run preview  # essayer la version construite
```

Sur Android, l'application installée apparaît dans le menu Partager (`public/partage.js`).

Node 24 (`.nvmrc`). Le mode hors ligne demande HTTPS, ou `localhost`.

`public/produits.bin` est un extrait compressé d'[Open Food Facts](https://fr.openfoodfacts.org), distribué sous licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Pour le mettre à jour : `node scripts/construire-produits.mjs <export CSV compressé>`.

`tests/prive/` contient le texte de vrais tickets : il est exclu de git et ne doit pas être publié.
