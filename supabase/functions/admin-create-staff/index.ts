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
  const contactEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const pin = typeof body.pin === 'string' ? body.pin : '';
  const today = new Date().toISOString().slice(0, 10);
  if (firstName.length < 1 || firstName.length > 80 || lastName.length > 120) return json({ error: 'Revisa los nombres ingresados.' }, 400);
  if (dni && !/^\d{8}$/.test(dni)) return json({ error: 'El DNI debe tener 8 digitos.' }, 400);
  if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > today)) return json({ error: 'Ingresa una fecha de nacimiento valida.' }, 400);
  if (!Number.isInteger(shift) || shift < 1 || shift > 3) return json({ error: 'Selecciona un turno valido.' }, 400);
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: 'Ingresa un correo valido.' }, 400);
  if (!/^\d{6}$/.test(pin)) return json({ error: 'El PIN debe tener exactamente 6 numeros.' }, 400);

  const { data: company, error: companyError } = await adminClient.from('companies')
    .select('id,name').eq('id', companyId).eq('active', true).maybeSingle();
  if (companyError || !company) return json({ error: 'Selecciona una empresa contratada activa.' }, 400);

  const initials = (value: string) => {
    const words = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[A-Za-z]+/g) ?? [];
    const usefulWords = words.filter((word) => !['de', 'del', 'la', 'las', 'los', 'y'].includes(word.toLowerCase()));
    const result = usefulWords.length > 1
      ? usefulWords.slice(0, 2).map((word) => word[0]).join('')
      : (usefulWords[0] ?? '').slice(0, 2);
    return result.toUpperCase().padEnd(2, 'X').slice(0, 2);
  };
  const surnameInitials = initials(lastName || firstName);
  const givenNameInitials = initials(firstName);
  let loginId = '';
  for (let attempt = 0; attempt < 40; attempt++) {
    const random = new Uint16Array(1);
    crypto.getRandomValues(random);
    const candidate = `ACL-${surnameInitials}-${givenNameInitials}-${100 + (random[0] % 900)}`;
    const { data: existing } = await adminClient.from('staff').select('id').eq('login_id', candidate).maybeSingle();
    if (!existing) { loginId = candidate; break; }
  }
  if (!loginId) return json({ error: 'No se pudo generar un ID único. Inténtalo de nuevo.' }, 500);

  const fullName = `${firstName} ${lastName}`.trim();
  const email = contactEmail || `${loginId.toLowerCase()}@acceso.arca-continental.invalid`;
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password: pin,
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
    contact_email: contactEmail || null,
    login_id: loginId,
    auth_user_id: created.user.id,
    shift,
  });
  if (staffError) {
    await adminClient.auth.admin.deleteUser(created.user.id);
    if (staffError.code === '23505') return json({ error: 'El DNI o el correo ya está registrado.' }, 409);
    return json({ error: staffError.message }, 400);
  }

  return json({ login_id: loginId, email: contactEmail || null });
});
