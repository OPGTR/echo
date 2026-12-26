'use strict'
// Runs `task` again right away when it fails for a reason that may pass (a source's
// service that answers 503 one moment and works the next), a few times, then gives up.

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason || new Error('aborted'))
  const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
  const onAbort = () => { clearTimeout(timer); reject(signal.reason || new Error('aborted')) }
  signal?.addEventListener('abort', onAbort, { once: true })
})

/**
 * @param {(attempt:number)=>Promise<any>} task  attempt starts at 1
 * @param {{delays?:number[], retryable?:(e:Error)=>boolean, onRetry?:(attempt:number,e:Error)=>void, signal?:AbortSignal}} options
 *   delays: the wait before each new try (its length = the number of new tries)
 */
async function retrying(task, { delays = [3000, 8000], retryable = () => true, onRetry, signal } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task(attempt)
    } catch (error) {
      if (signal?.aborted || attempt > delays.length || !retryable(error)) throw error
      onRetry?.(attempt + 1, error)
      await sleep(delays[attempt - 1], signal)
    }
  }
}

module.exports = { retrying, sleep }
