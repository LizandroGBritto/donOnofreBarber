# Relevamiento — Tarjeta de sellos por cliente

**Fecha:** 2026-12-19. **Actualizado:** 2026-12-23. **Estado:** relevamiento cerrado; plan en `docs/plan-tarjeta-sellos.md`, reglas
de negocio definidas y los dos previos hechos (sin desplegar). Listo para el plan.

## Pedido

Cada cliente puede tener una tarjeta del local con 5 sellos. El barbero los marca desde el
panel y, con la tarjeta completa, el cliente tiene un corte gratis. Es opcional: para tener
tarjeta hace falta una cuenta, y la invitación a crearla aparece en el ticket que se muestra
al terminar la reserva, contando los beneficios.

## Reglas de negocio (definidas el 2026-12-19)

| Tema | Regla |
|---|---|
| Cuenta | Con Google (lo principal, por rapidez) o con email y contraseña. |
| Qué suma sello | Cualquier servicio. |
| Premio | Solo el corte (no el combo ni la ceja). |
| Canje | Automático: si reserva con la sesión iniciada y tiene la tarjeta completa, el corte le sale gratis. |
| Alcance | Una tarjeta del local, sin importar el barbero. |
| Vencimiento | Cada sello vence a los 90 días. |
| Retroactivo | No: cuenta desde el lanzamiento. |
| Olvido de contraseña | La resetea el admin desde el panel. |
| Turno de corte gratis | **No** suma sello. |
| Vencimiento del premio | El corte gratis vence a los 90 días de completar la tarjeta (confirmado). |
| Reserva sin corte | El premio queda guardado para un corte o un combo que lo incluya. |
| Canje con otro servicio | Si reserva un combo con la tarjeta completa, se descuenta el precio del corte. |
| Google Cloud | OAuth Client ID creado el 2026-12-23 (Aplicación web; orígenes `https://alonzostyle.com` y `http://localhost:5173`). Cargado en los `.env` locales y en `client/.env.production`; **falta en el `server/.env` de producción**, que se carga al desplegar la tarjeta. El secreto no se usa. |

## Datos de producción que condicionan el diseño

Medido el 2026-12-19 en la base de producción (solo conteos, sin datos personales):

| Dato | Valor | Qué implica |
|---|---|---|
| Turnos con cliente | 507 (jul–dic 2026) | — |
| Turnos en `completado` | **0** | Los barberos no cierran los turnos. |
| Turnos pasados que siguen `reservado` | 478 | El sello **no puede** colgarse de "el turno se completó": es una acción propia. |
| Celulares distintos | 191; 28 con 5 turnos o más | Volumen esperable de cortes gratis. |
| Turnos con email | 0 | No hay canal de email: una cuenta con email y contraseña no se puede verificar. |
| Servicios | Corte + asesoramiento ₲50.000, Combo ₲80.000, Ceja ₲20.000 | El "corte" del premio es el primero. |

También hay estados fuera del `enum` (`cancelado` ×2, `sin Pagar` ×1) y 290 turnos `pagado`
sin cliente (2026-08-14 a 2026-09-30), restos de la migración: los reportes sobre `estado`
tienen que tolerarlos. WhatsApp **no funciona en producción** (Evolution API no instalada).

## Qué hay hoy y qué se reutiliza

| Pieza | Hoy | Para la tarjeta |
|---|---|---|
| `User` + cookie `usertoken` | Solo panel; **sin `rol` lo trata como admin** (S-19) | No se reutiliza para clientes (decisión 1). |
| `Agenda.numeroCliente` / `nombreCliente` | Datos sueltos del turno | Se suma `cliente: ObjectId` opcional. |
| `editToken` | Prueba de que el dispositivo hizo esa reserva | Reclamar el turno recién reservado al crear la cuenta desde el ticket. |
| `requireTurnoPropio`, `requireAdmin` | Barbero solo sobre sus turnos | Sellar pasa por acá. |
| `Agenda.descuento` + `calcularCostoTotal()` | Existe, sin uso desde la landing | El canje es un descuento igual al precio del corte. |
| `precios.service.js` | Precio por barbero (`PrecioBarbero`) | El valor del corte gratis es el del barbero elegido. |
| `Servicio` | `nombre`, `precio`, `activo` | Falta marcar cuál es "el corte" del premio. |
| `Ticket.jsx`, `Reserva.jsx`, `dominio/reserva.js` | Asistente y ticket | Invitación, sesión y aviso de corte gratis. |
| `navItems.js` + `components/panel/` | Menú por rol | Sellar, ver tarjetas, resetear contraseñas. |
| Nginx | `limit_req` 5r/m solo en `^/api/(auth|user)/login$` | Login y alta de clientes necesitan su regla, en producción. |

## Decisiones técnicas propuestas

1. **Modelo y sesión propios para clientes.** Colección `Cliente` (`nombre`, `email` único en
   minúsculas, `googleSub` único y opcional, `passwordHash` opcional, `celular` opcional para
   precargar la reserva, `emailVerificado`) y cookie aparte (`clientetoken`) con su middleware
   `authenticateCliente`. Una cookie de cliente nunca abre el panel, y S-19 queda intacto.

2. **Google con Google Identity Services, sin secreto.** El botón de Google entrega un ID
   token; el server lo verifica con `google-auth-library` (`verifyIdToken`, `aud` = nuestro
   client ID, `email_verified` true) y crea o abre la cuenta por `sub`. Solo hace falta un
   **OAuth Client ID** (público), que se crea en Google Cloud Console con los orígenes
   `https://alonzostyle.com` y `http://localhost:5173`. Va en `GOOGLE_CLIENT_ID` (server) y
   `VITE_GOOGLE_CLIENT_ID` (cliente), en los `.env.example`. Sin la variable el botón no se
   muestra y queda solo email y contraseña.

3. **Email y contraseña sin verificar, y qué pasa cuando aparece Google.** No hay forma de
   mandar un email, así que una cuenta con contraseña tiene el email sin verificar. Si después
   alguien entra con Google con ese mismo email (verificado por Google), **la cuenta pasa a
   ser suya**: se le vincula el `googleSub` y se borra la contraseña. Así nadie puede ocupar el
   email de otro con una contraseña y quedarse con su tarjeta. El dueño puede volver a
   ponerse contraseña desde su cuenta.

4. **Sellos como documentos con fecha.** Colección `Sello` `{ cliente, turno (único), barbero,
   fecha, otorgadoPor, canje }`:
   - Un turno da **un solo sello** (índice único en `turno`): reintentar no duplica.
   - Vigentes = los de los últimos 90 días que no se usaron en un canje. La tarjeta está
     completa con 5 vigentes. El cálculo es de consulta, sin cron.
   - El canje marca los 5 sellos más viejos como usados (`canje: turnoId`).
   - Las fechas van con `utils/paraguayDate.js`.

5. **Sellar desde el panel.** `POST /api/agenda/:id/sello` con `authenticate` +
   `requireTurnoPropio`. El turno tiene que tener `cliente`. Puede dejar el turno en
   `completado` de paso, que hoy nadie marca.

6. **Canje automático al reservar.** En `reservar-con-barbero`, si hay sesión de cliente y la
   tarjeta está completa, el turno lleva el corte gratis: `descuento` = precio del corte con
   ese barbero (`precios.service.js`) y se reservan los 5 sellos con `canje: turnoId`, todo
   condicionado para que dos reservas simultáneas no usen la misma tarjeta. El ticket y el
   panel muestran "Corte gratis". El servicio del premio se marca en `Servicio`
   (`esCorteDePremio`, uno solo), editable por el admin.
   - **Si el turno se libera, el canje vuelve.** Hay que cubrir todos los caminos que hoy
     liberan o cambian un turno: `liberar-mi-turno`, `editar-mi-turno` (puede cambiar
     servicios o barbero), `PUT /:id` con `estado: "disponible"`, `delete-and-create` y
     `DELETE /:id`. Lo más seguro es centralizarlo en un servicio (`tarjeta.service.js`) y
     llamarlo desde cada uno.

7. **Vincular turnos a la cuenta.**
   - Reservar con sesión → el turno nace con `cliente`, y nombre y celular se precargan.
   - Crear la cuenta (o iniciar sesión) desde el ticket → se manda el `editToken` del turno
     recién reservado y el server lo vincula si el hash coincide.
   - No se vinculan turnos viejos por celular ni por email.

8. **Invitación en el ticket.** Bloque en `Ticket.jsx` con los beneficios ("5 visitas = 1
   corte gratis") y los dos caminos: botón de Google y email y contraseña. Con sesión iniciada
   muestra "Este turno suma a tu tarjeta (n/5)".

9. **Pantalla de la tarjeta.** `/mi-tarjeta` en la landing, lazy, con CSS Modules y los tokens
   de `estilos/tokens.css`: los sellos vigentes, cuándo vence cada uno, el canje pendiente y
   cerrar sesión. Un acceso en el encabezado de la landing.

10. **Panel.** Sección "Clientes" para barbero y admin: en la lista de turnos, "Sellar"
    (deshabilitado si el turno no tiene cuenta) y la marca "Corte gratis"; una vista para
    buscar una tarjeta. Solo el admin: resetear contraseña (genera una temporal, se muestra
    una vez). Componentes nuevos en `components/panel/`, no dentro de `AdminDashboard.jsx`.

## Previo obligatorio (hecho el 2026-12-23, sin desplegar)

- **S-09 de `GET /api/agenda/:id`, cerrado**: pide el `editToken` o sesión del panel con el
  turno propio. Ver `CLAUDE.md` y el caso T-20 de `docs/casos-de-uso/05-ticket-y-edicion.md`.
- **Política de privacidad** en `/privacidad`, enlazada desde el pie de la landing. Describe
  lo que el sitio hace hoy; **la sección de cuentas (Google, email, tarjeta) se agrega en el
  mismo cambio que las cuentas**, y se actualiza la fecha.

## Consecuencias de las respuestas para el diseño

- **Corte gratis y sellos (decisión 4):** el turno canjeado no admite `POST /:id/sello`.
- **Vencimiento del premio:** la tarjeta completa guarda `completadaEn`; el canje automático
  solo aplica si `ahora < completadaEn + 90 días`. Mientras está completa y vigente, los sellos
  que la completaron ya no vencen uno por uno: el premio queda fijo hasta canjearse o vencer.
- **Canje con combo:** `descuento` = precio del corte de premio con ese barbero, aunque el
  servicio reservado sea otro que lo incluya.
- **Reserva sin corte (por ejemplo, solo ceja):** el premio no se aplica y queda guardado
  (confirmado el 2026-12-23). Se marca en `Servicio` cuáles incluyen corte.

## Riesgos

- **Sin email no hay verificación ni aviso.** La decisión 3 cubre la toma de cuentas; el resto
  (avisar "sumaste un sello") puede ir por push, que ya existe.
- **El canje toca muchos caminos del turno.** Es el punto con más chance de bug: un camino que
  libere el turno sin devolver el canje deja al cliente sin su corte gratis.
- **Dependencia nueva** en el server: `google-auth-library`. En el cliente, el script de
  Google se carga solo donde aparece el botón (ticket, login, `/mi-tarjeta`).

## Fuera de alcance

Pagos online, cuenta obligatoria para reservar, ver los turnos propios desde la cuenta en
lugar del `localStorage` (se suma después con poco costo) y WhatsApp.

## Tamaño estimado

| Bloque | Tamaño |
|---|---|
| Previo: cerrar S-09 de `GET /api/agenda/:id` | S |
| Server: `Cliente`, Google, email y contraseña, sesión, rate limits | M |
| Server: `Sello`, sellar, vencimiento, canje automático y su devolución | M–L |
| Landing: invitación en el ticket, login, `/mi-tarjeta`, aviso de corte gratis | M |
| Panel: sellar, buscar tarjeta, resetear contraseña, marcar el corte de premio | M |
| Producción: Google Cloud, regla de Nginx, índices, despliegue | S |
