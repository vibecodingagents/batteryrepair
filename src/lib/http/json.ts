export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      ...init.headers,
    },
  });
}

export function problem(status: number, code: string, requestId: string): Response {
  return json({ error: { code, requestId } }, { status });
}
