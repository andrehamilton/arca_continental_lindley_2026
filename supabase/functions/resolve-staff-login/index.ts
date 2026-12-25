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

  let body: { login_id?: unknown; staff_id?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'No se encontró la cuenta.' }, 404); }
  const loginId = typeof body.login_id === 'string' ? body.login_id.trim().toUpperCase() : '';
  const staffId = typeof body.staff_id === 'string' ? body.staff_id.trim() : '';
  const validLoginId = /^ACL-(?:[0-9A-F]{24}|[A-Z]{4}[0-9]{3})$/.test(loginId);
  const validStaffId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(staffId);
  if (!validLoginId && !validStaffId) return json({ error: 'No se encontró la cuenta.' }, 404);

  const adminClient = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  let query = adminClient.from('staff').select('email,auth_user_id').eq('active', true);
  query = validStaffId ? query.eq('id', staffId) : query.eq('login_id', loginId);
  const { data, error } = await query.maybeSingle();
  if (error || !data?.email || !data.auth_user_id) return json({ error: 'Esta persona no tiene una cuenta de acceso vinculada.' }, 404);
  return json({ email: data.email });
});
