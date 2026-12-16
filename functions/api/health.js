export async function onRequestGet({ env }) {
  const hasKv = Boolean(env && env.TRIPS_KV);
  return Response.json(
    {
      ok: hasKv,
      mode: hasKv ? 'cloudflare' : 'static',
      timestamp: new Date().toISOString()
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store'
      }
    }
  );
}
