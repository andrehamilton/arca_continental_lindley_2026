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
  if (!url || !anonKey || !serviceRoleKey || !authorization) return json({ error: 'No se pudo configurar la creación de cuentas.' }, 500);

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const adminClient = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: 'Inicia sesión para continuar.' }, 401);
  const { data: profile } = await adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'admin') return json({ error: 'Solo el administrador puede crear estas cuentas.' }, 403);

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: 'Revisa los datos ingresados.' }, 400); }
  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : '';
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : '';
  const dni = typeof body.dni === 'string' ? body.dni.trim() : '';
  const birthDate = typeof body.birth_date === 'string' ? body.birth_date : '';
  const companyId = typeof body.company_id === 'string' ? body.company_id : '';
  const shift = Number(body.shift);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const today = new Date().toISOString().slice(0, 10);
  if (firstName.length < 1 || firstName.length > 80 || lastName.length < 1 || lastName.length > 120) return json({ error: 'Revisa los nombres y apellidos.' }, 400);
  if (!/^\d{8}$/.test(dni)) return json({ error: 'El DNI debe tener 8 dígitos.' }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > today) return json({ error: 'Ingresa una fecha de nacimiento válida.' }, 400);
  if (!Number.isInteger(shift) || shift < 1 || shift > 3) return json({ error: 'Selecciona un turno válido.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Ingresa un correo válido.' }, 400);
  if (password.length < 8) return json({ error: 'La contraseña inicial debe tener al menos 8 caracteres.' }, 400);

  const { data: company, error: companyError } = await adminClient.from('companies')
    .select('id,name').eq('id', companyId).eq('active', true).maybeSingle();
  if (companyError || !company) return json({ error: 'Selecciona una empresa contratada activa.' }, 400);

  let loginId = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const random = new Uint8Array(12);
    crypto.getRandomValues(random);
    const candidate = `ACL-${Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    const { data: existing } = await adminClient.from('staff').select('id').eq('login_id', candidate).maybeSingle();
    if (!existing) { loginId = candidate; break; }
  }
  if (!loginId) return json({ error: 'No se pudo generar un ID único. Inténtalo de nuevo.' }, 500);

  const fullName = `${firstName} ${lastName}`;
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, login_id: loginId, must_set_password: true },
  });
  if (createError || !created.user) return json({ error: createError?.message ?? 'No se pudo crear la cuenta.' }, 400);

  const { error: staffError } = await userClient.from('staff').insert({
    full_name: fullName,
    first_name: firstName,
    last_name: lastName,
    dni,
    birth_date: birthDate,
    company: company.name,
    company_id: company.id,
    email,
    login_id: loginId,
    auth_user_id: created.user.id,
    shift,
  });
  if (staffError) {
    await adminClient.auth.admin.deleteUser(created.user.id);
    if (staffError.code === '23505') return json({ error: 'El DNI o el correo ya está registrado.' }, 409);
    return json({ error: staffError.message }, 400);
  }

  return json({ login_id: loginId, email });
});
