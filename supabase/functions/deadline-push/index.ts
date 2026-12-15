import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import webpush from 'npm:web-push@3.6.7';

const labels: Record<string, string> = { agenda: 'Agenda', kanban: 'Kanban', chamados: 'Chamados' };
const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const publicKey = Deno.env.get('DEADLINE_VAPID_PUBLIC_KEY') ?? '';
const privateKey = Deno.env.get('DEADLINE_VAPID_PRIVATE_KEY') ?? '';
const jobSecret = Deno.env.get('DEADLINE_JOB_SECRET') ?? '';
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

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!jobSecret || request.headers.get('x-devprado-job') !== jobSecret) {
    return new Response(null, { status: 401 });
  }
  if (!url || !serviceKey || !publicKey || !privateKey) return new Response(null, { status: 503 });
  webpush.setVapidDetails(subject, publicKey, privateKey);
  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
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
