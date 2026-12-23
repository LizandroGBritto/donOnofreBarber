# Relevamiento — Gestión de sellos, programa y promociones

**Fecha:** 2026-12-23. **Estado:** relevamiento cerrado; preguntas respondidas el mismo día
(sección 7). Plan en `docs/plan-promociones-tarjeta.md`.

## Pedido

1. **Turnos (panel):** los filtros van a un desplegable y queda un botón para sellar sin entrar
   al detalle del turno.
2. **Clientes (panel):** botón para ver el detalle de cada cliente (datos, sellos) y un apartado
   para cargar o quitar sellos, o dejarlo sin tarjeta.
3. **Sellos generales (panel, nuevo):** cuántos cortes gratis se canjearon y un interruptor para
   activar o desactivar la tarjeta.
4. **Mi tarjeta (cliente):** debajo de los sellos, "Promociones activas":
   - cada corte da un sello;
   - venir a cortarte y traer un amigo da 2 sellos;
   - venir con dos amigos al mismo tiempo da un corte gratis ("sujeto a revisión").
   Las dos de amigos se activan o desactivan por separado desde el panel. Las de amigos las
   aplica el admin a mano, desde el apartado de sellos del cliente.

## Previo resuelto: la agenda se terminaba

"Barbero 1 no tiene horarios cargados en las próximas semanas" (local). **Causa:** nada extendía
la agenda con el tiempo. Los turnos se generaban 3 meses adelante solo al crear o editar
horarios o barberos; si nadie tocaba nada, se acababan. En local los de Barbero 1 eran del
22 de agosto y llegaban al 22 de noviembre. Producción tenía turnos hasta el 17 y el 22 de marzo
de 2027 (alguien editó horarios hace poco), pero iba a pasar lo mismo.

**Arreglo (sin commitear):** `AgendaGeneratorService.extenderHorizonte()` deja a cada barbero
activo con 3 meses de turnos. Solo genera los días **posteriores al último turno** del barbero,
así un turno libre borrado a mano no reaparece. Lo corre el cron todos los días a las 03:10
(Asunción) y el server al arrancar. 4 tests en `tests/horarios.test.js`; suite del server
352/352. En local se corrió una vez: 286 turnos para Barbero 1 hasta el 23/03/2027.

## 1. Lo que ya existe

| Pieza | Estado |
|---|---|
| Botón "Sellar" en la lista de turnos | **Ya está**, en la tabla y en las tarjetas del celular (`SellarTurno.jsx`). Solo aparece si el turno se reservó con una cuenta iniciada; si no, no se muestra nada. Por eso parece que no existe: en producción hay 2 turnos con cuenta y 0 sellados. |
| Filtros de Turnos | Card fija con fechas, estado, barbero (admin), búsqueda y botones Hoy / Mañana / Esta semana / Limpiar (`AdminDashboard.jsx`, vista `turnos`). |
| Clientes (panel) | Lista con búsqueda, estado de la tarjeta y "Resetear contraseña" (solo admin). Sin detalle. |
| Tarjeta | `Tarjeta` con `sellos[]` embebidos `{ turno, barbero, fecha, otorgadoPor }`; estado decidido solo por `tarjeta.service.js`, al leer. |
| Configuración del programa | No existe. Las reglas (5 sellos, 90 días) son constantes del service. |
| Mi tarjeta | Sellos con su vencimiento, premio y letra chica. Sin promociones. |
| Producción | 3 clientes, 3 tarjetas abiertas, 0 sellos: cambiar el modelo no exige migración de datos reales. |

## 2. Impacto técnico

### 2.1 Sellos manuales y el índice único (trampa)

El índice `un_sello_por_turno` es único sobre `sellos.turno`. Un sello manual o de promo no tiene
turno, y en un índice multikey el elemento sin el campo indexa `null`. Con dos tarjetas que tengan
cada una un sello de turno y uno manual, la segunda choca con la primera (E11000): **cargar un
sello a mano rompería el segundo cliente que lo reciba.**

Propuesta: sacar ese índice. La garantía real de "un turno, un sello" ya es el reclamo
condicionado de `Agenda.selladoEn` (el plan anterior lo dejó escrito: "el índice solo no
alcanza"). Cada sello suma `_id` (para poder quitar uno puntual) y `origen`:

```
sellos: [{ _id, origen: "turno" | "manual" | "amigo", turno?, barbero?, fecha,
           otorgadoPor, nota? }]
```

### 2.2 Historial de ajustes

Quitar un sello no debería borrar el rastro. Propuesta: colección `MovimientoTarjeta`
`{ cliente, tarjeta, tipo: "sello_manual" | "sello_quitado" | "promo_amigo" |
"promo_dos_amigos" | "sin_tarjeta" | "con_tarjeta", cantidad, usuario, nota, fecha }`. La ve el
admin en el detalle del cliente y alimenta las métricas.

### 2.3 Configuración del programa

Documento único `ProgramaTarjeta` `{ activo, promociones: { amigo: Boolean, dosAmigos: Boolean } }`,
con `GET` público (lo lee la landing) y `PUT` solo admin. `tarjeta.service.js` lo consulta antes
de sellar y de aplicar el premio.

### 2.4 "Sin tarjeta" por cliente

`Cliente.sinTarjeta: Boolean`. Con la marca: no se sella, no se aplica el premio y la reserva
sigue normal. Qué pasa con lo que ya tenía se define en la pregunta 6.

### 2.5 Promoción "dos amigos = corte gratis"

Depende de cuándo es el corte gratis (pregunta 4):
- **Esa misma visita:** el admin marca el turno de hoy como corte gratis; se descuenta el precio
  del corte con ese barbero (mismo cálculo que el premio) y el turno no suma sello. No toca la
  tarjeta. Es lo más simple.
- **Para la próxima:** hace falta un premio aparte de la tarjeta (hoy un premio solo existe como
  "tarjeta completa"). Implica separar los premios en su propio modelo y cambiar el canje
  automático de la reserva. Bastante más trabajo.

### 2.6 Turnos: sellar sin cuenta

Hoy el turno de alguien que reservó sin entrar a su cuenta no se puede sellar. Si se quiere
(pregunta 1), el botón "Sellar" abre un buscador de cuentas (nombre, email o celular), el
barbero elige la del cliente que tiene enfrente, el turno queda vinculado y se sella. Es manual
y con el cliente presente; no reabre la decisión de no vincular por celular en automático.

## 3. Panel: pantallas

- **Turnos:** a la vista quedan búsqueda y Hoy / Mañana / Esta semana. Fechas, estado y barbero
  van a un desplegable "Más filtros", que muestra cuántos filtros hay activos. El estado del
  sello se ve en cada fila: Sellar, Sellado, Corte gratis o (según la pregunta 1) Sin cuenta.
- **Clientes → Ver detalle:** datos de la cuenta, tarjeta actual (sellos con fecha, origen,
  barbero y vencimiento), tarjetas anteriores (canjeadas o vencidas), últimos turnos y el
  historial de ajustes. Solo admin: sumar sello, quitar un sello, aplicar "Trajo un amigo",
  aplicar "Vino con dos amigos", "Dejar sin tarjeta" y resetear la contraseña. Cada ajuste
  pide una nota opcional (por ejemplo, el nombre del amigo).
- **Sellos (nuevo, solo admin):** interruptor del programa, interruptor de cada promo y números:
  cortes gratis canjeados (total y del mes), descuento total en Gs., tarjetas completas sin
  canjear, premios vencidos, sellos dados, clientes con cuenta y promos aplicadas.

## 4. Landing

- `/mi-tarjeta`: debajo de los sellos, "Promociones activas" con la regla base y cada promo
  activa.
- Con el programa apagado (pregunta 5): se ocultan el aviso para crear cuenta, la invitación del
  ticket y la promo; el ícono de perfil y `/mi-tarjeta` se definen ahí.

## 5. Estimación

| Bloque | Tamaño |
|---|---|
| Modelo (sellos con origen, sin el índice, `MovimientoTarjeta`, `ProgramaTarjeta`, `sinTarjeta`) | medio |
| Ajustes del admin (API + tests de topes y vencimientos) | medio |
| Detalle del cliente en el panel | medio |
| Sección Sellos (métricas + interruptores) | chico |
| Turnos: filtros plegables (+ sellar con búsqueda de cuenta, si va) | chico (+ medio) |
| Promociones en `/mi-tarjeta` y apagado del programa en la landing | chico |
| "Dos amigos" para la próxima visita (si se elige esa opción) | grande |

## 6. Preguntas abiertas

1. **Sellar un turno sin cuenta:** ¿el botón permite buscar la cuenta del cliente y vincular el
   turno, o se queda solo para turnos reservados con la sesión iniciada?
2. **"Cada corte da un sello":** hoy suma cualquier servicio (también solo ceja). ¿Pasa a sumar
   solo lo que incluye corte, o el texto dice "cada visita"?
3. **"Trajo un amigo = 2 sellos":** ¿esa visita da 2 en total (el suyo más 1 extra) o 2 extra
   (3 en total)? ¿El amigo tiene que ser cliente nuevo?
4. **"Dos amigos = corte gratis":** ¿es el corte de esa misma visita o un corte gratis para la
   próxima? ¿Suma sello esa visita?
5. **Programa apagado:** ¿los premios ya ganados se respetan hasta que venzan, y los sellos
   quedan congelados? ¿El cliente sigue viendo su tarjeta?
6. **Dejar sin tarjeta:** ¿qué pasa con sus sellos y su premio, se pierden o quedan congelados
   por si se le devuelve? ¿El cliente ve algún aviso?
7. **Sellos que sobran:** con 4 sellos y la promo de amigo (+2), ¿el que sobra pasa a la próxima
   tarjeta o se pierde?
8. **Quitar un sello de una tarjeta completa:** ¿se permite (vuelve a abierta) aunque el corte
   gratis ya esté reservado en un turno?
9. **Barberos:** ¿ven el detalle del cliente? ¿Pueden cargar sellos o promos, o es solo del
   admin?
10. **"Sujeto a revisión":** ¿va como texto visible en la promo (el local verifica antes de
    darla) o es una nota interna porque la promo todavía no está confirmada?
11. **Textos de las promos:** ¿fijos en el código o editables desde el panel?

## 7. Respuestas (2026-12-23)

| # | Respuesta |
|---|---|
| 1 | Sí: se asocia la cuenta desde el panel. Si el cliente no tiene, se lo invita a crearla y después se asocia el turno. |
| 2 | Sigue sumando cualquier servicio. |
| 3 | La visita con un amigo da 2 sellos en total (no se suma el de la visita). Se registra "Trajo a: …", que escribe **solo el barbero** al aplicar la promo (el cliente no lo carga al reservar). |
| 4 | El corte de esa misma visita. |
| 5 | Se respetan los premios ganados, se frenan los sellos nuevos y se ocultan el aviso y la invitación. |
| 6 | Queda congelada. El cliente ve que su tarjeta se suspendió y que contacte a administración si cree que es un error. |
| 7 | Lo que sobra pasa a la próxima tarjeta. |
| 8 | Quitar un sello de una completa solo si el premio no está reservado. |
| 9 | Los barberos ven el detalle y cargan sellos y promos. |
| 10 | "Sujeto a revisión" va visible en la promo. |
| 11 | Textos fijos; desde el panel se maneja si cada promo está visible. |
