# Plan — Tarjeta de sellos por cliente

Cuentas opcionales de cliente (Google o email y contraseña) con una tarjeta del local de 5
sellos. El barbero sella desde el panel; con la tarjeta completa, el próximo corte reservado
con la sesión iniciada sale gratis. Relevamiento y datos de producción en
`docs/analisis-tarjeta-sellos.md`.

**Fecha:** 2026-12-23.

**Estado de avance**

| Sprint | Estado | Tests |
|---|---|---|
| 1 — Cuentas de cliente y sesión | ✅ desplegado | 24 server |
| 2 — Tarjeta y sellado | ✅ desplegado | 17 server |
| 3 — Reserva con cuenta y canje automático | ✅ desplegado | 20 server |
| 4 — Landing: invitación, ingreso y `/mi-tarjeta` | ✅ desplegado | 26 cliente |
| 5 — Panel: sellar, clientes y servicios | ✅ desplegado | 7 server, 8 cliente |
| 6 — Despliegue | ✅ 2026-12-23, falta la prueba con cuentas reales | 348 server, 261 cliente |

---

## 1. Reglas de negocio

| Tema | Regla |
|---|---|
| Cuenta | Opcional. Google (principal) o email y contraseña. |
| Sello | Uno por turno, lo pone el barbero del turno (o el admin) desde el panel. Cualquier servicio suma. |
| Turno de corte gratis | No suma sello. |
| Vencimiento de sellos | Cada sello vence a los 90 días mientras la tarjeta está abierta. |
| Tarjeta completa | 5 sellos vigentes. Desde ese momento los sellos quedan fijos. |
| Premio | El corte (el servicio marcado como "corte de premio"), con el precio del barbero elegido. |
| Vencimiento del premio | 90 días desde que se completó la tarjeta. |
| Canje | Automático al reservar con la sesión iniciada, si la reserva incluye el corte o un combo que lo contenga. Si no (por ejemplo, solo ceja), el premio queda guardado. |
| Turno canjeado que se libera | El premio vuelve. |
| Alcance | Una tarjeta del local, sin importar el barbero. |
| Retroactivo | No. |
| Contraseña olvidada | La resetea el admin desde el panel. |

## 2. Decisiones técnicas

### 2.1 Cuentas de cliente, separadas del panel

- Modelo **`Cliente`**: `nombre`, `email` (único, en minúsculas), `googleSub` (único,
  opcional), `passwordHash` (opcional), `celular` (opcional, normalizado con
  `utils/celular.js`, para precargar la reserva), `timestamps`.
- Cookie **`clientetoken`** (httpOnly, `sameSite: lax`, `secure` en producción), JWT con
  `{ _id, tipo: "cliente" }` y vencimiento igual al de la cookie. Middleware
  **`authenticateCliente`** en `middleware/cliente.middleware.js`: rechaza cualquier token sin
  `tipo: "cliente"` y relee el cliente de la base.
- `authenticate` (panel) **no se toca**; además se verifica que un token de cliente no lo pase
  (tiene otro nombre de cookie y otra colección, pero va un test igual).
- **Google:** Google Identity Services en el cliente entrega un ID token; el server lo verifica
  con `google-auth-library` (`verifyIdToken`, `audience: GOOGLE_CLIENT_ID`) y exige
  `email_verified`. Busca por `googleSub`; si no existe, por email.
- **Email que ya tiene cuenta con contraseña y entra con Google:** la cuenta pasa a ser de quien
  prueba el email con Google: se le vincula el `googleSub` y **se borra la contraseña**. El
  email de una cuenta con contraseña nunca está verificado (no mandamos emails), así que
  esto evita que alguien ocupe el email de otro.
- Sin `GOOGLE_CLIENT_ID`, `POST /api/clientes/google` responde 503 y el cliente no muestra el
  botón (regla de integraciones sin credenciales).
- Rate limit de la app (`express-rate-limit`, como `loginLimiter`) en login, registro y Google.
  En producción, además, una regla de Nginx (Sprint 6).

### 2.2 Tarjeta

Modelo **`Tarjeta`**: `cliente`, `estado` (`abierta` | `completa` | `canjeada` | `vencida`),
`sellos: [{ turno, barbero, fecha, otorgadoPor }]`, `completadaEn`, `canjeTurno`,
`canjeadaEn`.

- Índice único parcial: **una sola tarjeta `abierta` o `completa` por cliente**.
- Índice único en `sellos.turno`: un turno no puede sellar dos veces, ni en dos tarjetas.
- **Todo pasa por `services/tarjeta.service.js`**, único lugar que decide el estado:
  - `estado(clienteId, ahora)`: lee la tarjeta y la pone al día. Saca los sellos vencidos de
    una tarjeta abierta, vence el premio pasados 90 días de `completadaEn`, **valida el
    canje** y abre una tarjeta nueva cuando corresponde.
  - `sellar(turno, usuario)`: `$push` condicionado (`estado: "abierta"`, el turno no está ya
    sellado). Si con ese sello hay 5 vigentes, pasa a `completa` con `completadaEn`, en la
    misma operación condicionada.
  - `reservarPremio(clienteId, turnoId)`: `findOneAndUpdate({ estado: "completa",
    canjeTurno: null })`. Dos reservas simultáneas no pueden usar la misma tarjeta.
- **El canje se valida al leer, no al liberar.** Los turnos se liberan o se borran por más de
  diez caminos (`liberar-mi-turno`, `editar-mi-turno`, `PUT /:id`, `delete-and-create`,
  `DELETE /:id`, las limpiezas y regeneraciones del admin). En lugar de avisar desde cada uno,
  `estado()` comprueba que `canjeTurno` siga existiendo, con este cliente y sin liberar:
  - si no, el premio vuelve (`canjeTurno: null`);
  - si el turno ya pasó (`momentoDelTurno`), la tarjeta queda `canjeada` y se abre otra.
  `liberarMiTurno` y `editarMiTurno` lo llaman igual, para que el cambio se vea al instante.
- Fechas con `utils/paraguayDate.js` y `momentoDelTurno` de `recordatorios.service.js`.

### 2.3 Turno

- `Agenda.cliente` (ObjectId, opcional, indexado).
- `Agenda.premio` (`{ tarjeta, descuento }`, opcional): marca el turno del corte gratis. El
  `descuento` es el precio del corte de premio con ese barbero (`precios.service.js`) y
  `costoTotal = costoServicios − descuento`.
- `Servicio.esCortePremio` (uno solo, lo valida el server) y `Servicio.incluyeCorte` (el corte
  y los combos que lo contienen).

### 2.4 Vincular un turno a una cuenta

- Reservar con la sesión iniciada: el turno nace con `cliente`.
- Crear la cuenta o entrar desde el ticket: el cliente manda `{ turnoId, editToken }` del turno
  recién reservado y el server lo vincula si el token coincide y el turno no tiene cliente.
- Turnos viejos: no se vinculan, ni por celular ni por email.

## 3. API nueva

| Método y ruta | Acceso | Qué hace |
|---|---|---|
| `POST /api/clientes/registro` | público, rate limit | Email, contraseña y nombre. Opcional `{ turnoId, editToken }`. |
| `POST /api/clientes/login` | público, rate limit | Email y contraseña. Opcional `{ turnoId, editToken }`. |
| `POST /api/clientes/google` | público, rate limit | ID token de Google. Opcional `{ turnoId, editToken }`. |
| `POST /api/clientes/logout` | público | Borra la cookie. |
| `GET /api/clientes/me` | cliente | Cuenta y estado de la tarjeta. |
| `PUT /api/clientes/me` | cliente | Nombre, celular, contraseña nueva. |
| `POST /api/clientes/me/vincular-turno` | cliente | `{ turnoId, editToken }` cuando ya tenía sesión. |
| `POST /api/agenda/:id/sello` | panel, `requireTurnoPropio` | Sella el turno. 409 si no tiene cliente, es un corte gratis o ya está sellado. |
| `GET /api/clientes` | panel | Buscar por nombre, email o celular; con su tarjeta. |
| `POST /api/clientes/:id/resetear-password` | panel, `requireAdmin` | Genera una contraseña temporal y la devuelve una sola vez. |

`reservar-con-barbero` no cambia de forma: si hay cookie de cliente válida, vincula el turno y
aplica el premio si corresponde. Su respuesta suma `premioAplicado` y el estado de la tarjeta.

## 4. Sprints

### Sprint 1 — Cuentas de cliente y sesión

Server: `Cliente`, `authenticateCliente`, registro, login, Google, logout, `GET`/`PUT /me`, rate
limits, `GOOGLE_CLIENT_ID` en `app.config.js` y `google-auth-library`.

**Criterios de aceptación**
- Registro con email repetido → 409; contraseña de menos de 8 → 400; email en minúsculas.
- Login malo → la misma respuesta para email inexistente y contraseña errónea.
- Google con un token de otra `audience` o con `email_verified: false` → 401 (el verificador
  se mockea en los tests).
- Google con el email de una cuenta con contraseña → misma cuenta, `googleSub` vinculado y la
  contraseña ya no sirve.
- La cookie de cliente no abre ninguna ruta del panel, y la del panel no abre `/api/clientes/me`.
- Sin `GOOGLE_CLIENT_ID` → 503 en `/google`.

### Sprint 2 — Tarjeta y sellado

`Tarjeta`, `tarjeta.service.js`, `POST /api/agenda/:id/sello` (el turno pasa a `completado`).

**Criterios de aceptación**
- Un turno no sella dos veces (también con dos pedidos simultáneos).
- Un barbero no sella el turno de otro barbero (403); el admin sí.
- No se sella un turno sin cliente, un corte gratis ni un turno de un día futuro.
- Con 4 sellos de hace 91 días y 1 nuevo, la tarjeta tiene 1 vigente (fechas inyectadas).
- El quinto sello vigente la completa; un sexto pedido no entra.
- La tarjeta completa vence a los 90 días de `completadaEn` y se abre una nueva.

### Sprint 3 — Reserva con cuenta y canje automático

`Agenda.cliente`, `Agenda.premio`, flags en `Servicio`, cambios en `reservar-con-barbero`,
vínculo por `editToken` y validación del canje al leer.

**Criterios de aceptación**
- Con la sesión iniciada, el turno nace con `cliente`. Sin sesión, igual que hoy.
- Tarjeta completa y reserva con corte → `descuento` = precio del corte de ese barbero; con
  combo, el mismo descuento.
- Tarjeta completa y reserva solo de ceja → sin descuento; el premio sigue disponible.
- Dos reservas simultáneas con la misma tarjeta completa → solo una lleva el premio.
- Liberar el turno canjeado por `liberar-mi-turno`, por `PUT /:id` o borrándolo → el premio
  vuelve (validado por `estado()`).
- Pasado el momento del turno canjeado → tarjeta `canjeada` y una nueva abierta.
- Vincular con un `editToken` equivocado o de un turno con cliente → no vincula.
- El cuerpo de la reserva no puede fijar `descuento`, `premio` ni `cliente`.

### Sprint 4 — Landing

- `datos/clienteCuenta.js` (llamadas) y un contexto de sesión de cliente.
- **Ticket:** invitación con los beneficios ("5 visitas = 1 corte gratis") y los dos caminos;
  con sesión, "Este turno suma a tu tarjeta (n/5)". Al crear la cuenta o entrar desde el
  ticket, se vincula ese turno.
- **Ingreso:** modal con el botón de Google (script de GIS cargado solo ahí; sin
  `VITE_GOOGLE_CLIENT_ID` no se muestra) y email y contraseña.
- **`/mi-tarjeta`** (lazy): los 5 casilleros, cuándo vence cada sello, el premio y su
  vencimiento, el canje pendiente y salir. Acceso en el encabezado.
- **Reserva:** con la sesión iniciada precarga nombre y celular; si el premio va a aplicarse,
  el paso de confirmación muestra "Corte gratis" y el total con el descuento (el número final
  lo decide el server).
- **`/privacidad`:** sección de cuentas (Google, email, tarjeta) y nueva fecha.
- CSS Modules y tokens de la landing; tests de Vitest con `clienteCuenta` mockeado.

### Sprint 5 — Panel

- **Turnos:** botón "Sellar" (deshabilitado sin cuenta, en corte gratis o si ya se selló) y la
  marca "Corte gratis".
- **Clientes** (admin y barbero): buscador con la tarjeta de cada uno. Solo admin: resetear
  contraseña (se muestra una vez).
- **Servicios** (admin): marcar el corte de premio y los que incluyen corte.
- Componentes nuevos en `components/panel/`; `navItems.js` suma "Clientes".

### Sprint 6 — Despliegue

1. `mongodump` y copia del `dist`.
2. `GOOGLE_CLIENT_ID` en el `server/.env` de producción.
3. Nginx: `limit_req` para `^/api/clientes/(login|registro|google)$`, igual que el login del
   panel.
4. `git pull`, `npm ci --omit=dev` (por `google-auth-library`), build local, swap del `dist`,
   restart.
5. En el panel: marcar "Corte más asesoramiento" como corte de premio, y el corte y el combo
   como "incluye corte".
6. Verificar contra el dominio: registro, Google, sellar un turno de prueba, tarjeta completa
   con fechas de prueba y canje. Después, limpiar los datos de prueba.
7. Google Cloud: la app publicada (no en modo prueba) y `https://alonzostyle.com` como origen.

## 5. Riesgos

- **El canje toca la reserva**, el flujo más usado del sitio. Los tests del Sprint 3 corren
  sobre la suite actual de reserva sin cambiarla.
- **Sin email no hay recuperación propia.** El reseteo es por el admin; si llega a ser
  frecuente, se suma un canal (WhatsApp necesita una VPS con más RAM).
- **Dependencia nueva** en el server (`google-auth-library`) y un script externo en el
  cliente (GIS), solo donde aparece el botón.
