import { config } from '../shared/config'
export async function getJson(
  url: URL,
  headers: Record<string, string> = {},
  fetcher = fetch,
): Promise<unknown> {
  for (let i = 0; ; i++) {
    let response: Response | undefined
    try {
      response = await fetcher(url, {
        headers,
        signal: AbortSignal.timeout(config.timeout),
        redirect: 'error',
      })
      if (response.ok) return await response.json()
    } catch {
      /* Omit the request URL and headers from all errors. */
    }
    const status = response?.status
    if (i >= config.retryCount || (status && status < 500 && status !== 429 && status !== 408))
      throw new Error(
        url.hostname + ' ' + (status ? 'HTTP ' + status : 'timed out or returned invalid data'),
      )
    await new Promise((resolve) => setTimeout(resolve, config.baseDelay * 2 ** i))
  }
}
