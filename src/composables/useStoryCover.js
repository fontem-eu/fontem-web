/**
 * A story's cover: an image of one of its own charts, which its cards show.
 *
 * The story page provides { canSet, coverFrom } under STORY_COVER; a chart's
 * actions menu (PocketButton) injects it and, for the story's author, offers
 * "Use as story cover". Anywhere else nothing is provided and the menu does
 * not offer it.
 *
 *   canSet     Ref<boolean>  the reader may choose the cover (its author)
 *   coverFrom  (el) => Promise  make the chart drawn in `el` the cover
 */
export const STORY_COVER = Symbol('story-cover')

/**
 * The first chart in `root` once it has been drawn: a chart's figure is
 * only worth keeping after its data arrived. Null when none is drawn within
 * `timeoutMs`.
 *
 * @param {() => Element|null} root
 * @param {number} timeoutMs
 * @param {number} [everyMs]
 */
export async function firstDrawnChart(root, timeoutMs, everyMs = 500) {
  const drawn = (body) => {
    const canvas = body.querySelector('canvas')
    if (canvas && canvas.width > 0 && canvas.height > 0) return true
    const svg = body.querySelector('svg')
    return Boolean(svg && svg.querySelectorAll('path, rect, circle, line').length >= 3)
  }
  // Look, wait, look again: one look after the other, so this recurses
  // rather than awaiting in a loop.
  const look = async (waited) => {
    if (waited > timeoutMs) return null
    const body = Array.from(root()?.querySelectorAll('.shareable-chart .sc-body') || []).find(drawn)
    if (body) return body
    await new Promise((resolve) => setTimeout(resolve, everyMs))
    return look(waited + everyMs)
  }
  return look(0)
}
