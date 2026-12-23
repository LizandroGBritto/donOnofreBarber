# Plan — Gestión de sellos, programa y promociones

Segunda etapa de la tarjeta de sellos (`docs/plan-tarjeta-sellos.md`): asociar cuentas desde el
panel, ajustes de sellos, suspensión por cliente, un interruptor del programa, dos promociones
por amigos y su vista en `/mi-tarjeta`. Relevamiento en `docs/analisis-promociones-tarjeta.md`.

**Fecha:** 2026-12-23.

**Estado de avance**

| Sprint | Estado | Tests |
|---|---|---|
| 0 — La agenda se extiende sola | ✅ hecho, sin commitear | 4 server |
| 1 — Modelo y servicio de la tarjeta | ✅ hecho, sin commitear | ~24 server (`tarjetaGestion.test.js`) |
| 2 — API del panel, saneamiento y límites | ✅ hecho, sin commitear | 17 server (`tarjetaPanel.test.js`) |
| 3 — Panel: Turnos, Clientes y Sellos | ✅ hecho, sin commitear | 17 cliente (`tarjetaPanel.test.jsx`) |
| 4 — Landing: promociones, suspensión, programa apagado y `/editar-turno` | ✅ hecho, sin commitear | 14 `EditarTurno.test.jsx` + 13 en `Cuenta`/`tarjeta`/`invitacionCuenta` |
| Recorrido en el navegador | ✅ 2026-12-23, 41 casos | `docs/casos-de-uso/12-tarjeta-y-promociones.md` |
| 5 — Despliegue | pendiente (cuando se pida) | |

Totales al cierre: server 393 tests (23 suites), cliente 303 (28 archivos), lint limpio en lo
tocado.

**Agregado durante la ejecución** (no estaba en el plan original):

- `/editar-turno` rehecho con el diseño de la landing (`src/landing/EditarTurno.jsx`; el viejo de
  `components/` se borró). Usa los precios del barbero del turno, valida nombre y celular como la
  reserva, y confirma la liberación sin `window.confirm`. Un turno pasado, sellado o completado se
  ve en modo lectura.
- `editar-mi-turno` y `liberar-mi-turno`: 409 si el turno ya pasó, se selló, se completó o es un
  corte gratis por dos amigos (`motivoTurnoCerrado`). Editar valida celular, nombre y servicios.
  Token comparado en tiempo constante, y la respuesta ya no devuelve el `editToken`.
- Saneamiento:
  - `utils/sanitizar.js`: `textoPlano` para notas y nombres; `sinOperadores`, aplicado como
    middleware global a body, params y query;
  - `express.json` limitado a 100 KB.
- Límites: `reservaLimiter` (15 cada 15 min) en `reservar-con-barbero`; `tokenTurnoLimiter`
  (30 fallos cada 15 min) en los enlaces con token.
- `/privacidad` menciona el historial de la tarjeta y el nombre del amigo en las promos.

---

## 1. Reglas de negocio

Las de la primera etapa siguen. Estas se suman o cambian:

| Tema | Regla |
|---|---|
| Qué suma sello | Cualquier servicio, 1 sello por visita (sin cambios). |
| Asociar cuenta | Desde el panel, un turno sin cuenta se asocia a la cuenta del cliente (buscando por nombre, email o celular). Si no tiene cuenta, se lo invita a crearla en `/mi-tarjeta` y después se asocia. |
| Promo "Trajo un amigo" | Esa visita da **2 sellos en total**, en lugar del 1 de la visita (no se acumulan). Se registra "Trajo a: …", que escribe **solo el barbero** al aplicar la promo (el cliente no lo carga al reservar). |
| Promo "Vino con dos amigos" | El corte de **esa misma visita** es gratis: se descuenta el precio del corte con ese barbero. Como todo corte gratis, no suma sello. Se registra con quiénes vino. |
| Texto de las promos | Fijo en el código, con "Sujeto a revisión" visible. Desde el panel solo se decide si cada promo está activa (y visible) o no. |
| Programa apagado | No se dan sellos nuevos y se ocultan el aviso para crear cuenta y la invitación del ticket. Los cortes gratis ya ganados se respetan hasta que vencen y el cliente sigue viendo su tarjeta. Los vencimientos siguen corriendo. |
| Tarjeta suspendida | Por cliente. Queda congelada: sus sellos y su premio no vencen mientras dure, no suma sellos ni canjea. El cliente ve "Tu tarjeta está suspendida. Si creés que es un error, contactá a administración". Al reactivarla, los vencimientos se corren lo que duró la suspensión. |
| Sellos que sobran | Pasan a la próxima tarjeta. Vale para la promo de amigo con 4 sellos y para cualquier sello ganado con la tarjeta ya completa (antes daba error). En la tarjeta nueva vencen a los 90 días de entrar en ella. |
| Quitar un sello | De una tarjeta abierta, siempre. De una completa, solo si el corte gratis no está reservado en un turno; vuelve a abierta. |
| Sellos manuales | Se cargan sin turno, con una nota opcional. |
| Quién hace qué | Admin y barberos: ver el detalle del cliente, asociar cuentas, sellar, aplicar promos y cargar sellos. Solo admin: quitar sellos, suspender o reactivar, el interruptor del programa y de las promos, y resetear contraseñas. |

## 2. Decisiones técnicas

### 2.1 Sellos

```
sellos: [{ _id, origen: "turno" | "promo_amigo" | "manual", turno?, barbero?, fecha,
           otorgadoPor, nota? }]
arrastre: [ ...mismo esquema ]   // sellos que no entraron y pasan a la próxima tarjeta
```

- **Se saca el índice único `un_sello_por_turno`.** Con sellos sin turno, el índice multikey
  indexa `null` por cada uno y la segunda tarjeta con un sello manual choca (E11000). Lo que
  garantiza "un turno, un sello" sigue siendo el reclamo condicionado de `Agenda.selladoEn`.
  Script `scripts/quitarIndiceSelloPorTurno.js` (idempotente), que se corre al desplegar.
- **Sumar N sellos** (1 de la visita, 2 de la promo, N manuales) es un solo update
  condicionado a la cantidad de sellos que se leyó (`sellos: { $size: n }`) y a
  `estado: "abierta"`: lo que entra va a `sellos`, lo que sobra a `arrastre`, y si llega a 5
  pasa a `completa` en la misma operación. Si otro pedido cambió la tarjeta, se relee y se
  reintenta (hasta 5 veces, como `tarjetaActiva`). Con la tarjeta completa, todo va a
  `arrastre`.
- **Al abrir la tarjeta siguiente** (después del canje o del vencimiento del premio),
  `tarjetaActiva` le pasa el `arrastre` de la anterior con `fecha` = ahora.
- `resumen()` suma `origen` y `nota` de cada sello y `arrastre` (cuántos esperan).

### 2.2 Movimientos

Colección `MovimientoTarjeta`
`{ cliente, tarjeta, turno?, tipo, cantidad, usuario, nota, fecha }`, con tipo `sello`,
`promo_amigo`, `promo_dos_amigos`, `sello_manual`, `sello_quitado`, `suspendida`, `reactivada`
o `asociar_cuenta`. Se escribe desde el service en cada ajuste. Es el historial del detalle del
cliente y la base de las métricas de promos.

### 2.3 Programa

Documento único `ProgramaTarjeta` `{ activo, promociones: { amigo, dosAmigos } }` (los tres en
`true` por defecto), con un helper `programa()` en `services/programa.service.js`.
`GET /api/programa-tarjeta` es público (lo lee la landing), `PUT` es solo admin.

- **Programa apagado:** `sellar`, las promos y los sellos manuales responden 409 "La tarjeta
  de sellos está pausada". `planDePremio` sigue aplicando el corte gratis de una tarjeta
  completa.
- **Promo apagada:** su acción responde 409 y no aparece en `/mi-tarjeta` ni en el panel.

### 2.4 Suspensión

`Cliente.tarjetaSuspendidaEn: Date | null`.

- **Mientras está suspendida:** `ponerAlDia` no vence nada, `sellar` y las promos dan 409,
  `planDePremio` devuelve null y la reserva sigue a precio normal.
- **Al reactivar:** `sellos[].fecha`, `arrastre[].fecha` y `completadaEn` se corren la duración
  de la suspensión, en una sola escritura.
- **Si el premio ya estaba reservado en un turno:** ese turno conserva el descuento. Suspender
  no toca turnos ya reservados.
- `GET /api/clientes/me` devuelve `tarjeta.suspendida: true`.

### 2.5 Corte gratis por "dos amigos"

`Agenda.premio` suma `origen: "tarjeta" | "dos_amigos"`. Los turnos viejos sin `origen` se
toman como `tarjeta`. Con `dos_amigos`, `premio.tarjeta` queda en null. El descuento es
`precioParaBarbero(barbero, corteDePremio)`, sin pasar `costoServicios`, y
`costoTotal = costoServicios − descuento`.

- **Exige:** turno con cuenta, de hoy o de un día anterior, no sellado, sin otro premio, y con
  un servicio que incluya corte.
- **Deja el turno en `completado`**, igual que el sello.
- `canjeSigueEnPie` mira solo los premios de origen `tarjeta`.

### 2.6 Asociar una cuenta a un turno

`POST /api/agenda/:id/asociar-cliente { clienteId }` con `requireTurnoPropio`. Solo turnos
reservados sin `cliente`, y no se reasigna un turno que ya tiene cuenta. No cambia el nombre ni
el celular del turno. Deja un movimiento `asociar_cuenta`.

## 3. API nueva

| Método y ruta | Acceso | Qué hace |
|---|---|---|
| `POST /api/agenda/:id/asociar-cliente` | panel, `requireTurnoPropio` | Asocia la cuenta al turno. |
| `POST /api/agenda/:id/sello` | panel, `requireTurnoPropio` | Suma `{ promo: "amigo", trajoA }` opcional: 2 sellos en vez de 1. |
| `POST /api/agenda/:id/corte-dos-amigos` | panel, `requireTurnoPropio` | `{ vinoCon }`. Corte gratis de esa visita. |
| `GET /api/clientes/:id` | panel | Detalle: cuenta, tarjeta al día, tarjetas anteriores, últimos turnos y movimientos. |
| `POST /api/clientes/:id/sellos` | panel | `{ cantidad (1–5), nota }`: sellos manuales. |
| `DELETE /api/clientes/:id/sellos/:selloId` | panel, `requireAdmin` | Quita un sello. |
| `POST /api/clientes/:id/suspender` / `reactivar` | panel, `requireAdmin` | Suspende o reactiva la tarjeta. |
| `GET /api/programa-tarjeta` | público | Programa y promos activas. |
| `PUT /api/programa-tarjeta` | panel, `requireAdmin` | Interruptores. |
| `GET /api/programa-tarjeta/metricas` | panel, `requireAdmin` | Cortes gratis canjeados (tarjeta y dos amigos; total y del mes), descuento total en Gs., tarjetas completas sin canjear, premios vencidos, sellos dados por origen, clientes con cuenta y suspendidos. |

## 4. Sprints

### Sprint 1 — Modelo y servicio de la tarjeta

`Tarjeta` (origen, `_id` por sello, `arrastre`, sin el índice), `MovimientoTarjeta`,
`ProgramaTarjeta` y `programa.service.js`, `Cliente.tarjetaSuspendidaEn`, `Agenda.premio.origen`
y en `tarjeta.service.js`: `sumarSellos`, `quitarSello`, `suspender`, `reactivar`,
`corteDosAmigos` y el paso del arrastre en `tarjetaActiva`.

**Criterios de aceptación**
- Dos clientes con un sello manual cada uno → sin error de índice.
- 4 sellos + promo de amigo → tarjeta completa con 5 y 1 en `arrastre`; al canjearse, la
  tarjeta nueva arranca con ese sello y vence a los 90 días de su apertura.
- Sello ganado con la tarjeta completa → va a `arrastre` (ya no da 409).
- Dos pedidos simultáneos que suman sellos a la misma tarjeta → ninguno se pierde ni pasa de 5.
- Quitar un sello de una completa con el premio reservado → 409; sin reservar → vuelve a
  abierta.
- Suspendida 30 días con sellos de 80 días → al reactivar siguen vigentes 10 días más.
- Suspendida: no sella, no canjea y la reserva sale a precio normal.
- Programa apagado: no sella, pero una tarjeta completa sigue canjeando.
- Dos amigos: descuento = corte con ese barbero; turno sin corte → 409; no suma sello; un
  turno con premio de tarjeta no lo acepta.
- Los tests de la primera etapa (`tarjeta`, `canjePremio`, `clientes`) siguen pasando.

### Sprint 2 — API del panel

Las rutas de la sección 3, con controllers y tests de permisos.

**Criterios de aceptación**
- Un barbero no asocia, sella ni aplica promos en turnos de otro barbero (403); el admin sí.
- Un barbero no quita sellos, no suspende ni toca el programa (403).
- Asociar un turno que ya tiene cuenta → 409.
- Promo apagada → 409 en su acción y ausente en `GET /api/programa-tarjeta`.
- El detalle del cliente no expone `passwordHash` ni `googleSub`.
- `PUT /api/programa-tarjeta` ignora claves desconocidas.

### Sprint 3 — Panel

- **Turnos:**
  - A la vista quedan la búsqueda y Hoy / Mañana / Esta semana. Fechas, estado y barbero van a
    "Más filtros", plegado, con la cantidad de filtros activos.
  - En cada fila, el botón de sello:
    - **con cuenta:** "Sellar", con un menú para "Trajo un amigo (+2)" y "Vino con dos amigos
      (corte gratis)", cada uno con su campo de nombres y solo si la promo está activa;
    - **sin cuenta:** "Asociar cuenta". Abre un buscador; si el cliente no tiene cuenta,
      muestra cómo crearla (`alonzostyle.com/mi-tarjeta`) y se vuelve a buscar.
- **Clientes:**
  - En cada cliente, "Ver detalle": datos, tarjeta (sellos con fecha, origen, nota y
    vencimiento; los que esperan en arrastre), tarjetas anteriores, últimos turnos e
    historial.
  - Acciones: cargar sellos (con nota), quitar sello y suspender o reactivar. Las de admin solo
    se le muestran al admin.
- **Sellos** (nuevo ítem del menú, solo admin): interruptores del programa y de cada promo, y
  las métricas.
- Componentes en `components/panel/`, sin agrandar `AdminDashboard.jsx` más que el cambio de
  los filtros.

### Sprint 4 — Landing

- `/mi-tarjeta`, debajo de los sellos, "Promociones activas":
  - siempre: "Cada visita suma un sello";
  - si están activas: "Traé un amigo: tu visita suma 2 sellos" y "Vení con dos amigos: tu corte
    es gratis";
  - con "Sujeto a revisión" visible.
- Tarjeta suspendida: el aviso, en lugar de los sellos y las promos.
- Sellos de origen promo o manual: se ven igual, con la tijera.
- Programa apagado: no se muestran el aviso para crear cuenta ni la invitación del ticket.
  `/mi-tarjeta` y el ícono siguen.
- Textos de `/privacidad`: se sumó el historial de la tarjeta (hecho).

### Sprint 5 — Despliegue

0. Verificado el 2026-12-23: en producción hay un servicio con `esCortePremio` y dos con
   `incluyeCorte` (sin eso, ni el canje ni "dos amigos" descuentan).
1. `mongodump` y copia del `dist`.
2. `git pull`, `node scripts/quitarIndiceSelloPorTurno.js`, build local, swap del `dist` (con
   los assets del anterior) y restart.
3. Verificar en producción que el cron diario de la agenda quedó registrado y que el arranque
   la extendió.
4. Probar contra el dominio con una cuenta de prueba (con tu autorización), y limpiar los datos
   después.

## 5. Riesgos

- **Sumar N sellos con reintentos** reemplaza al `$push` simple de hoy: es el cambio más
  delicado y va con tests de concurrencia.
- **Correr las fechas al reactivar** reescribe la tarjeta. Una sola escritura condicionada al
  estado leído.
- **Las promos de amigos dependen de la palabra del cliente.** Lo cubre "Sujeto a revisión" y
  el registro de quién la aplicó y con qué nombres.
