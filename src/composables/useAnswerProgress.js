import { ref, onBeforeUnmount } from 'vue'
import { createProgress } from '../utils/answerProgress.js'

/**
 * Reactive progress for a streamed answer: the step now, the steps done and
 * the seconds since it started. `start` with each new turn, feed it every
 * event, `stop` when the stream ends.
 */
export function useAnswerProgress() {
  const current = ref(null)
  const done = ref([])
  const seconds = ref(0)
  let progress = null
  let timer = null
  let began = 0

  function sync() {
    current.value = progress ? { ...progress.state.current } : null
    done.value = progress ? [...progress.state.done] : []
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  function start(first) {
    stop()
    progress = createProgress(first)
    began = Date.now()
    seconds.value = 0
    timer = setInterval(() => { seconds.value = Math.floor((Date.now() - began) / 1000) }, 1000)
    sync()
  }

  function onEvent(name, data) {
    if (!progress) return
    progress.onEvent(name, data)
    sync()
  }

  onBeforeUnmount(stop)
  return { current, done, seconds, start, onEvent, stop }
}
