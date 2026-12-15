import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request: Request) => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return json({ error: 'No se pudo completar el acceso.' }, 500);

  let body: { login_id?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'No se encontró la cuenta.' }, 404); }
  const loginId = typeof body.login_id === 'string' ? body.login_id.trim().toUpperCase() : '';
  if (!/^ACL-(?:[0-9A-F]{24}|[A-Z]{2}-[A-Z]{2}-[0-9]{3})$/.test(loginId)) return json({ error: 'No se encontró la cuenta.' }, 404);

  const adminClient = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const { data, error } = await adminClient.from('staff').select('email')
    .eq('login_id', loginId).eq('active', true).maybeSingle();
  if (error || !data?.email) return json({ error: 'No se encontró la cuenta.' }, 404);
  return json({ email: data.email });
});
