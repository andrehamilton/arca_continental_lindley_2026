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
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('Authorization');
  if (!url || !anonKey || !serviceRoleKey || !authorization) return json({ error: 'No se pudo configurar la actualización.' }, 500);

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const adminClient = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: 'Inicia sesión para continuar.' }, 401);
  const { data: profile } = await adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'admin') return json({ error: 'Solo el administrador puede modificar personal.' }, 403);

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: 'Revisa los datos ingresados.' }, 400); }
  const action = body.action === 'set_active' ? 'set_active' : 'update';
  const staffId = typeof body.staff_id === 'string' ? body.staff_id : '';
  if (!staffId) return json({ error: 'No se indic? a la persona.' }, 400);
  const { data: current, error: currentError } = await adminClient.from('staff')
    .select('id,auth_user_id,email').eq('id', staffId).maybeSingle();
  if (currentError || !current) return json({ error: 'No se encontr? a la persona.' }, 404);
  const active = body.active === true;
  if (action === 'set_active') {
    if (typeof body.active !== 'boolean') return json({ error: 'Indica el estado de acceso.' }, 400);
    if (current.auth_user_id) {
      const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(current.auth_user_id, {
        ban_duration: active ? 'none' : '876000h',
      });
      if (authUpdateError) return json({ error: `No se pudo actualizar el acceso: ${authUpdateError.message}` }, 400);
    }
    const { error: statusError } = await userClient.from('staff').update({ active }).eq('id', staffId);
    if (statusError) return json({ error: statusError.message }, 400);
    return json({ ok: true, access_linked: Boolean(current.auth_user_id) });
  }
  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : '';
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : '';
  const dni = typeof body.dni === 'string' ? body.dni.trim() : '';
  const birthDate = typeof body.birth_date === 'string' ? body.birth_date : '';
  const companyId = typeof body.company_id === 'string' ? body.company_id : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const shift = Number(body.shift);
  const today = new Date().toISOString().slice(0, 10);
  if (firstName.length < 1 || firstName.length > 80 || lastName.length < 1 || lastName.length > 120) return json({ error: 'Revisa los nombres y apellidos.' }, 400);
  if (!/^\d{8}$/.test(dni)) return json({ error: 'El DNI debe tener 8 dígitos.' }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > today) return json({ error: 'Ingresa una fecha de nacimiento válida.' }, 400);
  if (!Number.isInteger(shift) || shift < 1 || shift > 3) return json({ error: 'Selecciona un turno válido.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Ingresa un correo válido.' }, 400);

  const { data: current, error: currentError } = await adminClient.from('staff')
    .select('id,auth_user_id,email').eq('id', staffId).maybeSingle();
  if (currentError || !current) return json({ error: 'No se encontró a la persona.' }, 404);
  const [{ data: sameDni }, { data: sameEmail }] = await Promise.all([
    adminClient.from('staff').select('id').eq('dni', dni).neq('id', staffId).maybeSingle(),
    adminClient.from('staff').select('id').ilike('email', email).neq('id', staffId).maybeSingle(),
  ]);
  if (sameDni || sameEmail) return json({ error: 'El DNI o el correo ya está registrado.' }, 409);
  const { data: company, error: companyError } = await adminClient.from('companies')
    .select('id,name').eq('id', companyId).eq('active', true).maybeSingle();
  if (companyError || !company) return json({ error: 'Selecciona una empresa contratada activa.' }, 400);

  if (current.auth_user_id) {
    const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(current.auth_user_id, {
      email,
      email_confirm: true,
      ban_duration: active ? 'none' : '876000h',
      user_metadata: { full_name: `${firstName} ${lastName}` },
    });
    if (authUpdateError) return json({ error: `No se pudo actualizar el acceso: ${authUpdateError.message}` }, 400);
  }
  await adminClient.from('profiles').update({ full_name: `${firstName} ${lastName}` }).eq('id', current.auth_user_id);

  const { error: updateError } = await userClient.from('staff').update({
    full_name: `${firstName} ${lastName}`,
    first_name: firstName,
    last_name: lastName,
    dni,
    birth_date: birthDate,
    company: company.name,
    company_id: company.id,
    email,
    shift,
    active,
  }).eq('id', staffId);
  if (updateError) {
    if (updateError.code === '23505') return json({ error: 'El DNI o el correo ya está registrado.' }, 409);
    return json({ error: updateError.message }, 400);
  }
  return json({ ok: true });
});
