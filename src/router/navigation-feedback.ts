import { ref } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

export function trackNavigation(router: Router) {
  const showProgress = ref(false)
  const failedPath = ref('')
  let pending: RouteLocationNormalized | undefined
  let timer: number | undefined

  router.beforeEach((to) => {
    pending = to
    failedPath.value = ''
    window.clearTimeout(timer)
    if (!showProgress.value) {
      timer = window.setTimeout(() => { showProgress.value = true }, 250)
    }
  })

  function finish(to: RouteLocationNormalized) {
    if (pending !== to) return false
    pending = undefined
    window.clearTimeout(timer)
    showProgress.value = false
    return true
  }

  router.afterEach((to) => { finish(to) })
  router.onError((_, to) => {
    if (finish(to)) failedPath.value = to.fullPath
  })

  function retry() {
    if (failedPath.value) void router.push(failedPath.value).catch(() => { /* Reported by onError. */ })
  }

  return { showProgress, failedPath, retry }
}
