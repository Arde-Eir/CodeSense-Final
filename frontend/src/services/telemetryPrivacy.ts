import type { ErrorEvent } from '@sentry/react'

/** Recovery tokens live in URL fragments, which query-string filtering alone does not remove. */
export function redactTelemetryRequest(event: ErrorEvent): ErrorEvent {
  return {
    ...event,
    user: undefined,
    request: event.request ? {
      ...event.request,
      url: event.request.url?.split(/[?#]/, 1)[0],
      query_string: undefined,
      data: undefined,
      cookies: undefined,
      headers: undefined,
    } : undefined,
  }
}
