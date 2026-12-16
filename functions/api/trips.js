const PREFIX = 'trip:';

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestGet({ env }) {
  if (!env || !env.TRIPS_KV) {
    return jsonResponse({ error: 'TRIPS_KV binding is not configured' }, 503);
  }

  const listResult = await env.TRIPS_KV.list({ prefix: PREFIX });
  const trips = [];

  for (const key of listResult.keys) {
    const raw = await env.TRIPS_KV.get(key.name, 'json');
    if (raw && typeof raw === 'object') {
      trips.push(raw);
    }
  }

  trips.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return jsonResponse({ trips });
}
