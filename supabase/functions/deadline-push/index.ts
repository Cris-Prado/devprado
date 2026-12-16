import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import webpush from 'npm:web-push@3.6.7';

const labels: Record<string, string> = { agenda: 'Agenda', kanban: 'Kanban', chamados: 'Chamados' };
const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const subject = 'https://devprado.com/';

interface Delivery {
  delivery_id: string;
  device_id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  source: string;
}

function allowedEndpoint(value: string): boolean {
  try {
    const endpoint = new URL(value);
    const host = endpoint.hostname;
    return endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password && !endpoint.port
      && (host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com'
        || host === 'web.push.apple.com' || host.endsWith('.push.apple.com')
        || host.endsWith('.notify.windows.com'));
  } catch {
    return false;
  }
}

interface SigningKeys {
  public_key: string | null;
  private_key: string | null;
}

async function generateSigningKeys() {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const [rawPublicKey, privateKey] = await Promise.all([
    crypto.subtle.exportKey('raw', keys.publicKey),
    crypto.subtle.exportKey('jwk', keys.privateKey),
  ]);
  const publicKey = btoa(String.fromCharCode(...new Uint8Array(rawPublicKey)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (!privateKey.d) throw new Error('Missing signing key');
  return { p_public_key: publicKey, p_private_key: privateKey.d };
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const jobSecret = request.headers.get('x-devprado-job') ?? '';
  if (!/^[a-f0-9]{64}$/.test(jobSecret)) return new Response(null, { status: 401 });
  if (!url || !serviceKey) return new Response(null, { status: 503 });

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: existingKeys, error: signingError } = await supabase
    .rpc('deadline_push_signing_keys', { p_job_secret: jobSecret });
  if (signingError) {
    console.error('Unable to read deadline signing keys', signingError.code);
    return new Response(null, { status: 500 });
  }
  if (!existingKeys) return new Response(null, { status: 401 });

  try {
    let keys = existingKeys as SigningKeys;
    if (!keys.public_key || !keys.private_key) {
      const { data: initializedKeys, error: initializationError } = await supabase
        .rpc('deadline_push_signing_keys', { p_job_secret: jobSecret, ...await generateSigningKeys() });
      if (initializationError || !initializedKeys) throw new Error('Unable to initialize signing keys');
      keys = initializedKeys as SigningKeys;
    }
    if (!keys.public_key || !keys.private_key) throw new Error('Missing signing keys');
    webpush.setVapidDetails(subject, keys.public_key, keys.private_key);
  } catch {
    console.error('Unable to configure deadline push signing');
    return new Response(null, { status: 500 });
  }
  const { data, error } = await supabase.rpc('claim_deadline_push_deliveries');
  if (error) {
    console.error('Unable to claim deadline deliveries', error.code);
    return new Response(null, { status: 500 });
  }

  const results = await Promise.allSettled((data as Delivery[]).map(async delivery => {
    let expired = !allowedEndpoint(delivery.endpoint);
    let delivered = false;
    if (!expired) {
      try {
        await webpush.sendNotification({
          endpoint: delivery.endpoint, keys: { p256dh: delivery.p256dh, auth: delivery.auth_key },
        }, JSON.stringify({ module: delivery.source, label: labels[delivery.source], tag: delivery.delivery_id }),
        { TTL: 3600, timeout: 6000 });
        delivered = true;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        expired = status === 404 || status === 410;
      }
    }

    const { error: updateError } = await supabase.rpc('finish_deadline_push_delivery', {
      p_delivery_id: delivery.delivery_id,
      p_device_id: delivery.device_id,
      p_delivered: delivered,
      p_expired: expired,
    });
    if (updateError) throw updateError.code;
  }));
  if (results.some(result => result.status === 'rejected')) {
    console.error('Unable to record one or more deadline deliveries');
    return new Response(null, { status: 500 });
  }
  return Response.json({ processed: results.length });
});
