// Partie de l'image de la caméra à garder pour ce qui est vu dans le cadre.
// L'image remplit la vue en débordant (object-fit: cover). image et vue : { l, h } ; cadre : { x, y, l, h } dans la vue.
const MARGE = 0.03 // un ticket qui dépasse un peu du cadre n'est pas coupé

export function zoneDuCadre(image, vue, cadre) {
  const echelle = Math.max(vue.l / image.l, vue.h / image.h)
  const borner = (v, max) => Math.min(max, Math.max(0, v))
  const x = (v) => borner((v - vue.l / 2) / echelle + image.l / 2, image.l)
  const y = (v) => borner((v - vue.h / 2) / echelle + image.h / 2, image.h)
  const [mx, my] = [cadre.l * MARGE, cadre.h * MARGE]
  const [x0, x1] = [x(cadre.x - mx), x(cadre.x + cadre.l + mx)].map(Math.round)
  const [y0, y1] = [y(cadre.y - my), y(cadre.y + cadre.h + my)].map(Math.round)
  return { x: x0, y: y0, l: x1 - x0, h: y1 - y0 }
}
