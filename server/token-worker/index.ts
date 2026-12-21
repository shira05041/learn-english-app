/** Hands out short-lived Azure Speech tokens, so the key never reaches the browser. */
export interface Env {
  AZURE_SPEECH_KEY: string;
  AZURE_SPEECH_REGION: string;
  /** Comma-separated origins of the game. */
  ALLOWED_ORIGINS: string;
  RATE_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return new Response('Forbidden', { status: 403 });

    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers });

    // The address is only a counting key and is not stored.
    const { success } = await env.RATE_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return new Response('Too many requests', { status: 429, headers });

    const issued = await fetch(
      `https://${env.AZURE_SPEECH_REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      { method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY } },
    );
    if (!issued.ok) {
      console.error(`Azure refused to issue a token: ${issued.status}`);
      return new Response('Speech service unavailable', { status: 502, headers });
    }
    return Response.json({ token: await issued.text(), region: env.AZURE_SPEECH_REGION }, { headers });
  },
};
