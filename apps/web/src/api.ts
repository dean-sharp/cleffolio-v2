/** Long enough for a slow server, and shorter than a browser waits for one that is switched off. */
const timeLimit = 15_000;

const unreachable = { status: 'unreachable', data: { code: 'unreachable' } } as const;

/**
 * Sends a request made with a function of `@cleffolio/api-client`. Without an answer from the API, it
 * gives the status `unreachable` instead of throwing.
 */
export async function ask<Response extends { status: number; data: unknown }>(
  send: (options: RequestInit) => Promise<Response>,
): Promise<Response | typeof unreachable> {
  try {
    const response = await send({ signal: AbortSignal.timeout(timeLimit) });
    // Every error of the API has a code. One without comes from a proxy whose server is down.
    return response.status >= 500 && !codeOf(response) ? unreachable : response;
  } catch (error) {
    // No connection, or an answer that isn't JSON, such as a proxy's own error page.
    if (error instanceof TypeError || error instanceof SyntaxError) return unreachable;
    if (error instanceof DOMException && error.name === 'TimeoutError') return unreachable;
    throw error;
  }
}

export function codeOf({ data }: { data?: unknown }): string | undefined {
  if (typeof data !== 'object' || data === null || !('code' in data)) return undefined;
  return typeof data.code === 'string' ? data.code : undefined;
}
