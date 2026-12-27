// Chargé par le service worker : garde les fichiers reçus du menu Partager d'Android, puis ouvre l'appli.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'POST' || e.request.url !== `${self.registration.scope}partager`) return
  e.respondWith((async () => {
    try {
      const fichiers = (await e.request.formData()).getAll('tickets')
      const cache = await caches.open('partage')
      const lot = Date.now() // deux partages de suite ne s'écrasent pas
      await Promise.all(fichiers.map((f, i) => cache.put(`${self.registration.scope}partage/${lot}-${String(i).padStart(3, '0')}`,
        new Response(f, { headers: { 'content-type': f.type, 'x-nom': encodeURIComponent(f.name) } }))))
    } catch (erreur) {
      console.error(erreur) // l'appli s'ouvre et dit qu'elle n'a rien reçu
    }
    return Response.redirect(`${self.registration.scope}?partage`, 303)
  })())
})
