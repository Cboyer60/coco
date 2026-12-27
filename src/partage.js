// Fichiers laissés par public/partage.js. Ils sont retirés du cache dès qu'ils sont lus.
export async function fichiersPartages() {
  if (!globalThis.caches || !(await caches.has('partage'))) return []
  const cache = await caches.open('partage')
  const fichiers = await Promise.all((await cache.keys()).map(async (cle) => {
    const r = await cache.match(cle)
    return { url: cle.url, fichier: new File([await r.blob()], decodeURIComponent(r.headers.get('x-nom')), { type: r.headers.get('content-type') }) }
  }))
  await caches.delete('partage')
  return fichiers.sort((a, b) => a.url.localeCompare(b.url)).map((x) => x.fichier)
}
