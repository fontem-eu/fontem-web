/**
 * Count, in a downloaded image, the pixels painted in each of `fills`: a
 * colour laid at `alpha` (1 = as is) over the figure's background, which is
 * read from the image's top-left corner. Drawn in the page, so the browser
 * decodes the file as a reader's would. Returns { n: all pixels, counts }.
 */
export async function painted(page, bytes, fills) {
  const src = `data:image/png;base64,${bytes.toString('base64')}`
  return page.evaluate(async ({ url, fills }) => {
    const img = new Image()
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url })
    const c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, c.width, c.height).data
    const bg = [px[0], px[1], px[2]]
    const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
    const want = fills.map(({ hex, alpha = 1 }) => rgb(hex).map((v, k) => alpha * v + (1 - alpha) * bg[k]))
    const counts = fills.map(() => 0)
    for (let i = 0; i < px.length; i += 4) {
      want.forEach((w, j) => {
        if (Math.abs(px[i] - w[0]) <= 6 && Math.abs(px[i + 1] - w[1]) <= 6 && Math.abs(px[i + 2] - w[2]) <= 6) counts[j]++
      })
    }
    return { n: px.length / 4, counts }
  }, { url: src, fills })
}
