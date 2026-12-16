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

export async function onRequestGet({ env, params }) {
  if (!env || !env.TRIPS_KV) {
    return jsonResponse({ error: 'TRIPS_KV binding is not configured' }, 503);
  }

  const tripId = decodeURIComponent(String(params.id || ''));
  const trip = await env.TRIPS_KV.get(`${PREFIX}${tripId}`, 'json');
  if (!trip) {
    return jsonResponse({ error: 'Trip not found' }, 404);
  }
  return jsonResponse({ trip });
}

export async function onRequestPut({ env, params, request }) {
  if (!env || !env.TRIPS_KV) {
    return jsonResponse({ error: 'TRIPS_KV binding is not configured' }, 503);
  }

  const tripId = decodeURIComponent(String(params.id || ''));
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  if (!body || typeof body !== 'object' || !body.trip) {
    return jsonResponse({ error: 'Missing trip object' }, 400);
  }

  const now = new Date().toISOString();
  const editor = body.editor || body.trip.updatedBy || '旅伴';
  const savedTrip = {
    ...body.trip,
    id: tripId,
    updatedAt: now,
    updatedBy: editor
  };

  await env.TRIPS_KV.put(`${PREFIX}${tripId}`, JSON.stringify(savedTrip));
  return jsonResponse({ trip: savedTrip });
}

export async function onRequestDelete({ env, params }) {
  if (!env || !env.TRIPS_KV) {
    return jsonResponse({ error: 'TRIPS_KV binding is not configured' }, 503);
  }

  const tripId = decodeURIComponent(String(params.id || ''));
  await env.TRIPS_KV.delete(`${PREFIX}${tripId}`);
  return jsonResponse({ ok: true, tripId });
}
