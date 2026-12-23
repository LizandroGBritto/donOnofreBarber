# 12 · Tarjeta de sellos, promociones y gestión desde el panel

Cubre lo de `docs/plan-promociones-tarjeta.md`:
- en el panel: sellar desde la lista de turnos, la promo de amigo, el corte de dos amigos, asociar la cuenta, el detalle del cliente (cargar, quitar, suspender) y la sección Sellos;
- en la landing: "Mi tarjeta" con las promociones y el aviso de suspensión, el programa en pausa, y `/editar-turno` rehecho;
- las herramientas de saneamiento y los límites de pedidos.

Las reglas de la tarjeta (5 sellos, vencimientos, canje) están en `docs/plan-tarjeta-sellos.md`.

Columna **Navegador**: el resultado del recorrido del 2026-12-23 en `localhost:5173` contra la API local con la base local, con un escenario de prueba reversible. ✅ = se vio lo esperado; `—` = no se recorrió en el navegador (lo cubre el test).

## Panel · happy path

| ID | Escenario | Resultado esperado | Cobertura | Navegador |
|---|---|---|---|---|
| P-01 | Turnos: la lista abre con los filtros plegados | Búsqueda y Hoy/Mañana/Esta semana a la vista; "Más filtros" despliega Desde/Hasta/Estado/Barbero; "(N activos)" cuenta los aplicados | `manual` | ✅ |
| P-02 | Turno pasado con cuenta: "Sellar" desde la fila | Sin abrir el detalle; la fila pasa a "Sellado ✓" y el turno a `completado` | `test: tarjetaPanel.test.jsx`, `tarjeta.test.js` | ✅ |
| P-03 | "Promo" → "Trajo un amigo", con nombre | 2 sellos con la nota "Trajo a: …"; no se suma el sello de la visita | `test: tarjetaGestion.test.js` | ✅ |
| P-04 | "Promo" → "Vino con dos amigos" | Corte gratis en ese mismo turno (descuento = precio del corte premio de ese barbero), sin sello; badge "Corte gratis · dos amigos" | `test: tarjetaGestion.test.js` | ✅ |
| P-05 | Turno sin cuenta: "Asociar cuenta" | Busca por nombre, email o celular, elige y el turno queda asociado; después aparece "Sellar" | `test: tarjetaPanel.test.js` | ✅ |
| P-06 | Clientes → "Ver detalle" | Cuenta, tarjeta actual con el origen de cada sello, últimos turnos, tarjetas anteriores, historial | `test: tarjetaPanel.test.jsx` | ✅ |
| P-07 | Cargar 1 a 5 sellos con motivo | Se suman; lo que no entra pasa a "en espera" para la próxima tarjeta | `test: tarjetaGestion.test.js` | ✅ |
| P-08 | Admin: quitar un sello (con confirmación) | Sale de la tarjeta; queda un movimiento `-1` con la nota | `test: tarjetaGestion.test.js` | ✅ |
| P-09 | Admin: suspender y reactivar | Mientras está suspendida no vence, no sella y no canjea; al reactivar las fechas se corren lo que duró la suspensión | `test: tarjetaGestion.test.js` | ✅ |
| P-10 | Sellos: apagar la tarjeta o cada promo | Se guarda al momento; la landing deja de invitar o de mostrar esa promo | `test: tarjetaPanel.test.js`, `Cuenta.test.jsx` | ✅ |
| P-11 | Sellos: métricas | Cortes gratis canjeados (tarjeta y dos amigos, total y mes), descuento total, sellos por origen, cuentas, suspendidas | `test: tarjetaPanel.test.js` | ✅ |

## Cliente · happy path

| ID | Escenario | Resultado esperado | Cobertura | Navegador |
|---|---|---|---|---|
| C-01 | `/mi-tarjeta` con sesión | La tarjeta; debajo, "Promociones activas": la visita y, si están prendidas, las de amigos, con "Sujeto a revisión" | `test: Cuenta.test.jsx` | ✅ |
| C-02 | Sellos de promo y manuales | Se ven con la misma tijera; en la lista dice el origen ("Promo: trajiste un amigo", "Sumado por el local") | `test: Cuenta.test.jsx` | — |
| C-03 | Sellos en espera | "Tenés N sellos esperando: entran en tu próxima tarjeta" | `test: Cuenta.test.jsx` | ✅ |
| C-04 | Tarjeta suspendida | El aviso "Tu tarjeta está suspendida… contactá a administración" con el WhatsApp del local, en lugar de la tarjeta y las promos | `test: Cuenta.test.jsx` | ✅ |
| C-05 | Programa en pausa | Sin el aviso para crear una cuenta, sin la invitación del ticket; "Mi tarjeta" sigue y dice que está en pausa | `test: Cuenta.test.jsx` | ✅ |
| C-06 | `/editar-turno/:id?t=…`: cambiar servicios | Con el diseño de la landing y los precios del barbero del turno; guarda y muestra "Listo" | `test: EditarTurno.test.jsx` | ✅ |
| C-07 | `/editar-turno`: liberar | Confirmación propia, sin `window.confirm`; "Liberaste tu turno"; el token se borra del dispositivo | `test: EditarTurno.test.jsx` | ✅ |
| C-08 | `/editar-turno` con el corte gratis | El recibo muestra el descuento; si se saca el corte, avisa que el premio vuelve a la tarjeta | `test: EditarTurno.test.jsx`, `tarjeta.test.js` | — |
| C-09 | Reservar con la sesión iniciada y otro celular | La cuenta se queda con el celular de ese turno; la próxima reserva lo precarga (el último usado, no el primero) | `test: canjePremio.test.js`, `Reserva.test.jsx` | — |

## Casos poco probables e irregulares

| ID | Escenario | Resultado esperado | Cobertura | Navegador |
|---|---|---|---|---|
| R-01 | Sellar un turno de un día futuro | Botones deshabilitados; si se fuerza, 409 | `test: tarjeta.test.js`, `tarjetaPanel.test.jsx` | ✅ |
| R-02 | Sellar un turno sin cuenta | 409 "asociale una primero" | `test: tarjeta.test.js` | ✅ |
| R-03 | Sellar dos veces el mismo turno (doble clic o dos pestañas) | Un solo sello; el segundo da 409 | `test: tarjeta.test.js`, `tarjetaGestion.test.js` | ✅ |
| R-04 | Promo de amigo después de sellar normal (o al revés) | 409: el turno ya sumó | `test: tarjetaGestion.test.js` | ✅ |
| R-05 | Dos amigos en un turno sin servicio con corte | 409; el premio no se inventa | `test: tarjetaGestion.test.js` | ✅ |
| R-06 | Sellar un turno de corte gratis | 409: un corte gratis no suma sello | `test: tarjetaGestion.test.js` | ✅ |
| R-07 | Quitar un sello de una tarjeta completa con el premio reservado | 409; con el premio libre, vuelve a abierta y corre las fechas | `test: tarjetaGestion.test.js` | — |
| R-08 | Quitar un sello con sellos en espera | El primero en espera ocupa el lugar; la tarjeta sigue completa | `test: tarjetaGestion.test.js` | ✅ |
| R-09 | Reactivar dos veces a la vez | La segunda da 409 "ya se está reactivando"; las fechas se corren una sola vez | `test: tarjetaGestion.test.js` | ✅ |
| R-10 | Apagar la tarjeta con premios ganados | El premio se sigue respetando hasta que vence; no se dan sellos nuevos (409 "pausada") | `test: tarjetaGestion.test.js` | ✅ |
| R-11 | Asociar un turno que ya tiene cuenta | 409 "ya está asociado a esta cuenta" / "a otra cuenta" | `test: tarjetaPanel.test.js` | ✅ |
| R-12 | `/editar-turno` de un turno que ya pasó, se selló o se completó | Se ve el recibo con el motivo, sin formulario ni "liberar"; el servidor también responde 409 | `test: EditarTurno.test.jsx`, `tarjetaPanel.test.js` | ✅ |
| R-13 | `/editar-turno` sin token o con uno viejo | "Este enlace no es válido o ya expiró" | `test: EditarTurno.test.jsx`, `turnoPorId.test.js` | ✅ |
| R-14 | Una promo apagada mientras el barbero tenía el modal abierto | Al aplicar, 409 con el motivo; no se suma nada | `test: tarjetaPanel.test.js` | ✅ |
| R-15 | Barbero 1 sin turnos en las próximas semanas | El cron diario (03:10) y el arranque extienden la agenda solo desde el último día de cada barbero | `test: horarios.test.js` | — |

## Intentos de fraude y abuso

| ID | Intento | Defensa | Cobertura | Navegador |
|---|---|---|---|---|
| F-01 | Un barbero sella o aplica la promo en un turno de otro barbero | `requireTurnoPropio`: 403 | `test: tarjetaPanel.test.js` | ✅ |
| F-02 | Un barbero quita sellos, suspende o apaga el programa por API | `requireAdmin`: 403 | `test: tarjetaPanel.test.js` | ✅ |
| F-03 | Reclamar la promo de amigo varias veces en el mismo turno | El turno se reclama con un update condicionado (`selladoEn: null`): una sola vez | `test: tarjetaGestion.test.js` | ✅ |
| F-04 | Cargar 50 sellos de una | Máximo 5 por carga (400) y queda en el historial con el usuario | `test: tarjetaGestion.test.js` | ✅ |
| F-05 | Mandar `cliente`, `premio` o `selladoEn` en el cuerpo de la reserva o de la edición | Se ignoran: los decide el servidor | `test: tarjeta.test.js` | — |
| F-06 | Inyección de operadores (`{"$gt": ""}`) en el login o en los filtros | El middleware borra las claves con `$` o `.` y `__proto__` | `test: tarjetaPanel.test.js` | ✅ |
| F-07 | `<script>`, caracteres invisibles o bidi en "Trajo a" o en el motivo | `textoPlano`: sin `<>`, sin controles ni bidi, con el largo recortado; React escapa al mostrar | `test: tarjetaGestion.test.js`, `tarjetaPanel.test.js` | ✅ |
| F-08 | Nombre con HTML al editar el turno | 400 (mismas reglas que la reserva) | `test: tarjetaPanel.test.js` | ✅ |
| F-09 | Cuerpo gigante (120 KB) | 413 (límite de 100 KB) | `test: tarjetaPanel.test.js` | ✅ |
| F-10 | Reservas en ráfaga desde un mismo IP | Desde la 16.ª en 15 minutos: 429 | `test: tarjetaPanel.test.js` | — |
| F-11 | Adivinar tokens de `editar-mi-turno` o `liberar-mi-turno` | 30 fallos en 15 minutos → 429; comparación en tiempo constante; un `?t=` repetido no pasa | `test: tarjetaPanel.test.js` | — |
| F-12 | Editar o liberar un turno ya atendido para "recuperar" el premio o borrar el rastro | 409 con el motivo | `test: tarjetaPanel.test.js` | ✅ |
| F-13 | Leer el `editToken` de la respuesta de editar | Ya no se devuelve (tampoco en `GET /:id`) | `test: tarjetaPanel.test.js` | ✅ |
| F-14 | Ver datos sensibles del cliente en el detalle del panel | Sin `passwordHash` ni `googleSub` | `test: tarjetaPanel.test.js` | — |
| F-15 | Un cliente con la tarjeta suspendida reserva con su sesión para usar el premio | `planDePremio` devuelve null: la reserva sale sin descuento | `test: tarjetaGestion.test.js` | — |
| F-16 | Editar `localStorage` para que el panel muestre la sección Sellos a un barbero | El menú se arma con `GET /api/user/me`; las rutas son admin (403) | `test: tarjetaPanel.test.js` | ✅ |

## Lo que encontró el recorrido

- **`/editar-turno` se salía de la pantalla.** El carril de servicios estiraba la grilla porque un ítem de grid tiene `min-width: auto`, y el recibo quedaba cortado a la derecha. Se corrigió con `min-width: 0` en `EditarTurno.module.css`.
- **"Vino con dos amigos" sin el corte de premio configurado.** En la base local ningún servicio estaba marcado como `esCortePremio` ni `incluyeCorte`. El servidor respondía "El turno no incluye un corte", que culpaba al turno. Ahora, si falta la configuración, dice que hay que marcar el corte de premio en Servicios. La misma configuración rige el canje de la tarjeta. En producción está marcada (1 servicio con `esCortePremio`, 2 con `incluyeCorte`, verificado el 2026-12-23).
- **`editar-mi-turno` y `liberar-mi-turno` comparaban el token con `!==`.** Ahora usan `tokenDeTurnoValido`, en tiempo constante, como `GET /:id`. Editar ya no devuelve el `editToken` en la respuesta.
- El resto de los casos marcados ✅ dio lo esperado. Por API se forzó todo lo que la interfaz no ofrece: re-sellar, promo repetida, turno ajeno, 50 sellos, operadores `$gt`, cuerpo de 130 KB, turno pasado. Cada intento recibió el 4xx con el motivo correcto.

## Decidido

- **"Trajo a:" lo escribe solo el barbero**, al aplicar la promo en Turnos. El cliente no lo
  carga al reservar (decisión del 2026-12-23).
