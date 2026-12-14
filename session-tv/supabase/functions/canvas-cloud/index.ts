import { readCloudSnapshot } from './snapshot.mjs';

const respond = (status: number, result: string) => Response.json({ result }, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return respond(405, 'method_not_allowed');
  const cronKey = request.headers.get('x-sessiontv-cron');
  if (!cronKey || !/^[a-f0-9]{64}$/.test(cronKey)) return respond(401, 'unauthorized');

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return respond(503, 'backend_not_configured');

  async function rpc(name: string, body: object) {
    const response = await fetch(new URL('/rest/v1/rpc/' + name, url), {
      method: 'POST',
      headers: { apikey: serviceKey!, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('database_request_failed');
    return await response.json();
  }

  let lease: string | undefined;
  let result = 'database_error';
  try {
    const claim = await rpc('sessiontv_canvas_claim', { cron_key: cronKey });
    if (!claim) return respond(401, 'unauthorized');
    if (!claim.lease) return respond(200, 'skipped');
    lease = claim.lease;

    const token = Deno.env.get('SESSIONTV_CANVAS_ACCESS_TOKEN')?.trim();
    if (!token) {
      await rpc('sessiontv_canvas_finish', { claim: lease, data: null, result: 'credential_missing' });
      return respond(200, 'credential_missing');
    }

    result = 'canvas_unavailable';
    const data = await readCloudSnapshot(token, AbortSignal.timeout(95000));
    result = 'database_error';
    if (!await rpc('sessiontv_canvas_finish', { claim: lease, data, result: 'success' })) {
      return respond(409, 'snapshot_not_committed');
    }
    return respond(200, 'success');
  } catch (error) {
    if (result === 'canvas_unavailable' && error && typeof error === 'object' && 'status' in error) {
      if (error.status === 424) result = 'credential_rejected';
      if (error.status === 403) result = 'canvas_permission_denied';
      if (error.status === 429) result = 'canvas_rate_limited';
    }
    if (lease) await rpc('sessiontv_canvas_finish', { claim: lease, data: null, result }).catch(() => undefined);
    return respond(503, result);
  }
});
