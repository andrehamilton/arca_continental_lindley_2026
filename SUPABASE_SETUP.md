# Configuración de Supabase

## 1. Conectar el cliente

La URL del proyecto ya está configurada. Copia la clave **Publishable** (o la clave heredada `anon`) desde Supabase → Project Settings → API Keys al campo `supabasePublishableKey` de `src/environments/environment.ts` y `src/environments/environment.prod.ts`. Nunca uses una clave `service_role` o `secret` en Angular.

## 2. Crear datos y políticas

Ejecuta todo el contenido actualizado de `supabase/schema.sql` en el SQL Editor del proyecto. El script puede volver a ejecutarse para aplicar columnas y permisos nuevos. Crea una cuenta inicial de administrador desde Authentication → Users y ejecuta la consulta comentada al final del archivo SQL para asignarle el rol `admin`.

## 3. Cerrar el registro público

En Authentication → Settings → User Signups, desactiva **Allow new users to sign up**. Las cuentas se crean desde el panel de administración.

## 4. Desplegar las funciones seguras

Desde la raíz del proyecto, despliega las funciones con Supabase CLI:

```sh
supabase functions deploy admin-create-user
supabase functions deploy admin-create-staff
supabase functions deploy resolve-staff-login
supabase functions deploy admin-update-staff

To create an employee account, only the name, company, six-digit numeric PIN, and shift are required. Surname, DNI, birth date, and contact email are optional. If no email is supplied, the person signs in with the generated ID and PIN, then sets a personal password on first access.

In **Personal por turno**, administrators can edit employee details, enable or disable access, and change shifts. Shift changes are recorded in `staff_shift_history` and shown in the employee history. Re-run `supabase/schema.sql` after applying schema changes, then deploy `admin-update-staff`.
```

`admin-create-user` y `admin-create-staff` validan la sesión y el rol de administrador. `resolve-staff-login` permite resolver un ID aleatorio de personal al correo de acceso; `supabase/config.toml` configura esa función para aceptar solicitudes antes del inicio de sesión.

Las funciones usan `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` del entorno de Edge Functions. La clave `service_role` debe permanecer solo en el servidor. La contraseña inicial se envía a Supabase Auth y no se guarda en la tabla de personal.

## Funciones incluidas

- Cuentas: el administrador puede invitar usuarios o crear cuentas para el personal con correo y contraseña inicial. Cada cuenta de personal recibe un ID aleatorio único y puede iniciar sesión con ese ID o con su correo.
- Personal: el administrador registra nombres, apellidos, DNI, fecha de nacimiento, empresa y turno. El DNI, la fecha de nacimiento, el correo y el ID solo se muestran en la vista administrativa.
- Panel de usuario: cada persona solo ve su turno y puede registrar su propia asistencia; la base de datos rechaza registros para otros miembros.
- Asistencia: el administrador puede consultar por fecha, turno y persona quién registró asistencia y quién está pendiente.
- Empresas: el administrador mantiene el catálogo de empresas contratadas. El formulario de personal muestra las empresas activas; las empresas se pueden desactivar sin borrar los registros asociados.
- Servicios y avances: el administrador puede mantener los servicios, suspenderlos o reactivarlos, publicar novedades y actualizar el progreso.
- Seguridad: RLS limita las operaciones de base de datos a los roles autorizados.

Antes de producción, configura Authentication → URL Configuration con los dominios de la aplicación.

Generated staff IDs use `ACL-` followed by two surname initials, two given-name initials, and a three-digit random number (for example, `ACL-AGBA289`).

### Confirmaci�n administrativa de asistencia

Aplica la migraci�n supabase/migrations/20261215020000_attendance_confirmation.sql en el SQL Editor de Supabase, o vuelve a ejecutar supabase/schema.sql. Desde Administraci�n ? Asistencia, el administrador ver� los registros del d�a y podr� confirmar cada uno. Los registros anteriores quedan pendientes de confirmaci�n.



### Ubicaci�n de asistencia

Aplica supabase/migrations/20261225010000_attendance_location.sql en el SQL Editor de Supabase. Al registrar asistencia, el navegador pedir� permiso de ubicaci�n y guardar� latitud, longitud y precisi�n; el registro no se enviar� si no se obtiene la ubicaci�n. La ubicaci�n se muestra al administrador como enlace a Google Maps. El navegador requiere HTTPS (o localhost) y permisos de ubicaci�n habilitados.


### Acceso de personal con PIN

Aplica supabase/migrations/20261225020000_pin_user_selection.sql y vuelve a desplegar la función admin-create-staff. En el ingreso, cada persona selecciona su turno y usuario, e ingresa el PIN de seis dígitos asignado al crear su cuenta. Las cuentas existentes que ya cambiaron el PIN inicial por una contraseña deben recibir un PIN nuevo antes de usar este flujo.


El administrador puede asignar o restablecer el PIN desde la ficha de cada persona en Personal. Para habilitar esa acción, despliega también supabase/functions/admin-update-staff. Cada usuario puede cambiar su PIN desde Mi cuenta → Información → PIN de acceso.
