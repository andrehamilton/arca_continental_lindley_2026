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
  const staffId = typeof body.staff_id === 'string' ? body.staff_id : '';
  if (!staffId) return json({ error: 'No se indico a la persona.' }, 400);
  const { data: current, error: currentError } = await adminClient.from('staff')
    .select('id,full_name,login_id,auth_user_id,email,contact_email,active').eq('id', staffId).maybeSingle();
  if (currentError || !current) return json({ error: 'No se encontro a la persona.' }, 404);

  if (body.action === 'set_pin') {
    const pin = typeof body.pin === 'string' ? body.pin : '';
    if (!/^\d{6}$/.test(pin)) return json({ error: 'El PIN debe tener exactamente 6 digitos.' }, 400);
    if (current.active !== true) return json({ error: 'Habilita el acceso de esta persona antes de asignar un PIN.' }, 400);
    if (typeof current.email !== 'string' || !current.email) return json({ error: 'La ficha no tiene un correo de acceso asociado.' }, 400);
    const loginId = current.login_id || `ACL-${crypto.randomUUID().replaceAll('-', '').slice(0, 24).toUpperCase()}`;
    let authUserId = current.auth_user_id as string | null;
    let createdUserId: string | null = null;
    if (!authUserId) {
      for (let page = 1; ; page++) {
        const { data: usersPage, error: usersError } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
        if (usersError) return json({ error: `No se pudo buscar la cuenta: ${usersError.message}` }, 400);
        const matchingUser = usersPage.users.find((authUser) => authUser.email?.toLowerCase() === current.email.toLowerCase());
        if (matchingUser) { authUserId = matchingUser.id; break; }
        if (usersPage.users.length < 1000) break;
      }
    }
    if (authUserId) {
      const { error: pinError } = await adminClient.auth.admin.updateUserById(authUserId, {
        password: pin,
        ban_duration: 'none',
        user_metadata: { full_name: current.full_name, login_id: loginId, must_set_password: false },
      });
      if (pinError) return json({ error: `No se pudo actualizar el PIN: ${pinError.message}` }, 400);
    } else {
      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email: current.email,
        password: pin,
        email_confirm: true,
        user_metadata: { full_name: current.full_name, login_id: loginId, must_set_password: false },
      });
      if (createError || !created.user) return json({ error: `No se pudo crear el acceso: ${createError?.message ?? 'Error inesperado.'}` }, 400);
      authUserId = created.user.id;
      createdUserId = created.user.id;
    }
    const { error: linkError } = await adminClient.from('staff')
      .update({ auth_user_id: authUserId, login_id: loginId }).eq('id', staffId);
    if (linkError) {
      if (createdUserId) await adminClient.auth.admin.deleteUser(createdUserId);
      return json({ error: `No se pudo vincular el acceso: ${linkError.message}` }, 400);
    }
    return json({ ok: true, access_created: Boolean(createdUserId) });
  }

  if (body.action === 'set_location_required') {
    if (typeof body.location_required !== 'boolean') return json({ error: 'Indica si se debe solicitar ubicación.' }, 400);
    const { error: locationError } = await adminClient.from('staff')
      .update({ location_required: body.location_required }).eq('id', staffId);
    if (locationError) return json({ error: locationError.message }, 400);
    return json({ ok: true, location_required: body.location_required });
  }

  if (body.action === 'set_active') {
    if (typeof body.active !== 'boolean') return json({ error: 'Indica el estado de acceso.' }, 400);
    if (current.auth_user_id) {
      const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(current.auth_user_id, {
        ban_duration: body.active ? 'none' : '876000h',
      });
      if (authUpdateError) return json({ error: `No se pudo actualizar el acceso: ${authUpdateError.message}` }, 400);
    }
    const { error: statusError } = await adminClient.from('staff').update({ active: body.active }).eq('id', staffId);
    if (statusError) return json({ error: statusError.message }, 400);
    return json({ ok: true, access_linked: Boolean(current.auth_user_id) });
  }

  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : '';
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : '';
  const dni = typeof body.dni === 'string' ? body.dni.trim() : '';
  const birthDate = typeof body.birth_date === 'string' ? body.birth_date : '';
  const companyId = typeof body.company_id === 'string' ? body.company_id : '';
  const contactEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const shift = Number(body.shift);
  const active = body.active === true;
  const today = new Date().toISOString().slice(0, 10);
  if (firstName.length < 1 || firstName.length > 80 || lastName.length > 120) return json({ error: 'Revisa los nombres ingresados.' }, 400);
  if (dni && !/^\d{8}$/.test(dni)) return json({ error: 'El DNI debe tener 8 digitos.' }, 400);
  if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > today)) return json({ error: 'Ingresa una fecha de nacimiento valida.' }, 400);
  if (!Number.isInteger(shift) || shift < 1 || shift > 3) return json({ error: 'Selecciona un turno valido.' }, 400);
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: 'Ingresa un correo valido.' }, 400);
  if (!companyId) return json({ error: 'Selecciona una empresa contratada activa.' }, 400);

  if (dni) {
    const { data: duplicateDni } = await adminClient.from('staff').select('id').eq('dni', dni).neq('id', staffId).maybeSingle();
    if (duplicateDni) return json({ error: 'El DNI ya esta registrado.' }, 409);
  }
  if (contactEmail) {
    const { data: duplicateEmail } = await adminClient.from('staff').select('id').ilike('contact_email', contactEmail).neq('id', staffId).maybeSingle();
    if (duplicateEmail) return json({ error: 'El correo ya esta registrado.' }, 409);
  }
  const { data: company, error: companyError } = await adminClient.from('companies')
    .select('id,name').eq('id', companyId).eq('active', true).maybeSingle();
  if (companyError || !company) return json({ error: 'Selecciona una empresa contratada activa.' }, 400);

  const fullName = `${firstName} ${lastName}`.trim();
  const loginEmail = contactEmail || current.email;
  if (current.auth_user_id) {
    const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(current.auth_user_id, {
      email: loginEmail,
      ...(contactEmail ? { email_confirm: true } : {}),
      ban_duration: active ? 'none' : '876000h',
      user_metadata: { full_name: fullName },
    });
    if (authUpdateError) return json({ error: `No se pudo actualizar el acceso: ${authUpdateError.message}` }, 400);
    await adminClient.from('profiles').update({ full_name: fullName }).eq('id', current.auth_user_id);
  }

  const { error: updateError } = await adminClient.from('staff').update({
    full_name: fullName,
    first_name: firstName,
    last_name: lastName || null,
    dni: dni || null,
    birth_date: birthDate || null,
    company: company.name,
    company_id: company.id,
    email: loginEmail,
    contact_email: contactEmail || null,
    shift,
    active,
  }).eq('id', staffId);
  if (updateError) {
    if (updateError.code === '23505') return json({ error: 'El DNI o el correo ya esta registrado.' }, 409);
    return json({ error: updateError.message }, 400);
  }
  return json({ ok: true });
});
