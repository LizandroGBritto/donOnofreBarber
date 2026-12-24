# Bitácora del Proyecto — Don Onofre Barbería

Registro histórico de auditorías, decisiones técnicas e incidentes del proyecto. Entradas en orden cronológico inverso (más reciente arriba).

---

## 2026-12-23 — «Continuar» del horario reservaba sin pasar por «Tus datos»

**Commit:** `983ed7d`. Cliente: 306 tests en verde y lint limpio en `src/landing`.

**El error:** con la sesión de cliente iniciada (nombre y celular precargados), tocar
«Continuar» en el paso del horario reservaba el turno al instante. No se veía «Tus datos» ni
se tocaba «Confirmar». El botón de `BarraAccion` era el mismo elemento en los pasos 3 y 4:
React lo volvía `type="submit" form="form-reserva"` dentro del mismo clic y el navegador
enviaba el formulario. Sin sesión no se notaba, porque con los campos vacíos el botón quedaba
deshabilitado. Apareció al sacar las capturas de la guía en PDF.

**Arreglo:** `key` distinta para el botón de seguir y el de enviar, así React crea otro
elemento. jsdom no reproduce el envío, así que el test (`BarraAccion.test.jsx`) prueba el
mecanismo.

**Verificación en Chromium contra la base local, con cuenta de prueba:**
- Antes del arreglo: «Continuar» → `verificar-turno` y `reservar-con-barbero`, y aparecía el
  ticket.
- Después, con clic y con toque: «Continuar» → «Tus datos» con 0 pedidos. «Confirmar»
  reserva una sola vez.
- Los turnos de prueba se liberaron y el escenario se borró.

**Despliegue:** solo el cliente. Copia del `dist` en
`/root/dist-predeploy-2026-12-23T22-40-09` y swap; el anterior quedó en
`client/dist.viejo19`. Assets viejos copiados (93 archivos). El servicio no se reinició.

**Verificado en producción** (sin cuenta y sin confirmar, con el pedido de reservar
bloqueado): el HTML carga `index-lX9ZW4am.js`, que trae el arreglo. Se llega a «Tus datos»
con «Confirmar» deshabilitado, sin errores marcados, 0 envíos y 0 errores de JS. El caso con
sesión no se probó en producción, porque requiere una cuenta allá.

**Rollback:** en `/opt/dononofre`, `git reset --hard b4c539c` y restaurar
`client/dist.viejo19`.

---

## 2026-12-23 — La reserva con cuenta precarga el último celular usado

**Commit:** `2b115ff`. Server 395 tests y cliente 304 en verde.

Antes, la cuenta guardaba el celular solo si todavía no tenía uno, así que una reserva con
otro número seguía precargando el primero. Ahora `reservar-con-barbero` con sesión de cliente
deja en `Cliente.celular` el celular de ese turno y lo devuelve como `celularDeCuenta`. La
landing actualiza la sesión con ese valor (`actualizarCliente`) y ya no hace el `PUT
/api/clientes/me` aparte.

**Despliegue:**
- Copias previas: `mongodump` en `/root/predeploy-2026-12-23T19-25-00.archive.gz` y `dist` en
  `/root/dist-predeploy-2026-12-23T19-25-00`.
- `git pull --ff-only`. Swap del `dist`; el anterior quedó en `client/dist.viejo18`.
- Assets viejos copiados: 85 archivos. Restart.

**Verificado:** `/` y `/mi-tarjeta` → 200, y el HTML apunta a `index-CdX9mSZv.js`. El JS
anterior sigue en 200 y la reserva sin datos → 400. No se hicieron reservas de prueba en
producción.

**Rollback:**
1. En `/opt/dononofre`: `git reset --hard 9837c8e`.
2. Restaurar `client/dist.viejo18` sobre `client/dist` y reiniciar.

---

## 2026-12-23 — Promos de la tarjeta, gestión de sellos, `/editar-turno` nuevo y la agenda que se extiende sola

**Commits desplegados:** `a4defcb` (agenda), `e1e64a5` (server: promos, ajustes, suspensión,
programa, saneamiento y límites), `6e5dce5` (panel), `a8908cb` (landing) y `96a994c`
(docs); HEAD en `96a994c`. Server 393 tests y cliente 303 en verde. Plan en
`docs/plan-promociones-tarjeta.md`; recorrido en el navegador (41 casos, en local) en
`docs/casos-de-uso/12-tarjeta-y-promociones.md`.

**Despliegue:**
- Copias previas: `mongodump` en `/root/predeploy-2026-12-23T18-32-22.archive.gz` y `dist` en
  `/root/dist-predeploy-2026-12-23T18-32-22`.
- `git pull --ff-only` como `dononofre`. Sin `npm ci`, porque no hay dependencias nuevas.
- `node scripts/quitarIndiceSelloPorTurno.js`: índice eliminado.
- `dist` compilado en local, con un solo `localhost` (el valor por defecto de axios). Swap del
  `dist`; el anterior quedó en `client/dist.viejo17`.
- Assets viejos copiados con `cp -an`: 77 archivos, 12 MB. `chown` y restart.

**Agenda:** al arrancar la extendió hasta el 2027-03-23 con 81 turnos nuevos. Desde ahora corre
también cada día a las 03:10 (Asunción).

**Verificado contra el dominio:**
- `/`, `/mi-tarjeta`, `/privacidad` y `/editar-turno/…` → 200, y el HTML apunta a
  `index-Dt_GvgTb.js`. El JS anterior `index-DA_5Q2Gn.js` sigue en 200.
- `GET /api/programa-tarjeta` → todo activo.
- Métricas, sellar y `PUT` del programa sin sesión → 401.
- Login de clientes con `{"$gt": ""}` → 400.
- Los enlaces de turno mandan `RateLimit-Policy: 30;w=900`.
- Nginx pasa `X-Forwarded-For` (con `trust proxy` en 1, los límites son por IP real).
- En el navegador: `/editar-turno` con un token falso muestra el aviso nuevo, sin errores en
  la consola, y `/mi-tarjeta` dibuja el botón de Google.

**Catálogo:** antes de desplegar se confirmó que hay 1 servicio con `esCortePremio` y 2 con
`incluyeCorte`. Sin eso, ni el canje ni «dos amigos» descuentan.

**No** se crearon datos de prueba en producción.

**Ya estaba antes, no es de este cambio:** el arranque avisa que falta `EVOLUTION_API_KEY` y
hay `ECONNREFUSED 127.0.0.1:8081` al mandar WhatsApp, porque Evolution API no corre en la VPS.

**Rollback:**
1. En `/opt/dononofre`: `git reset --hard 5b663ec`.
2. Restaurar `client/dist.viejo17` sobre `client/dist` y reiniciar.

El código viejo no usa las colecciones nuevas (`movimientotarjetas`, `programatarjetas`) ni
los campos nuevos (`arrastre`, `origen`, `tarjetaSuspendidaEn`). El índice
`un_sello_por_turno` no hace falta recrearlo: el sellado ya no dependía de él.

---

## 2026-12-23 — Botón de Google sin rectángulo blanco; assets viejos conservados

**Commit:** `5ef4a56`, solo CSS del cliente. El contenedor del botón de Google heredaba
`color-scheme: dark` de la landing y Chrome pintaba opaco (blanco) el iframe claro del botón
personalizado «Continuar como…». Con `color-scheme: light` en `.google` el iframe queda
transparente. Reproducido en local con un iframe claro de prueba (en `localhost` Google no
personaliza el botón) y verificado en producción con el botón real.

**Despliegue:** `dist` anterior → `/root/dist-predeploy-2026-12-23T15-56-57` y
`client/dist.viejo16`.

**Caché vieja del HTML (hallazgo):** un Chrome que entró escribiendo la URL antes de que Nginx
mandara `no-cache` (hasta la madrugada del 23) guardó el `index.html` del 17 de noviembre
(`dist.viejo12`) con frescura heurística. Esa entrada es aparte de la de los pedidos del mismo
sitio: ni `location.reload()` ni Ctrl+Shift+R la reemplazan, y la página vieja se sigue
abriendo al escribir la URL hasta que vence (días) o se borra la caché. No se puede forzar
desde el servidor.

El riesgo real era otro: esa página vieja pide `assets/index-DA_5Q2Gn.js`, que ya no estaba
en el `dist`, y Nginx responde `index.html` para lo que no existe → página en blanco si el JS
tampoco estaba en caché. Se copiaron a `client/dist/assets/` los assets de `dist.viejo12` a
`dist.viejo16` (`cp -an`, llevan hash y no se pisan): de 23 a 67 archivos, `dist` en 9,9 MB.
Verificado: el JS viejo y el nuevo responden 200 `application/javascript`.

---

## 2026-12-23 — Tarjeta: ícono de perfil, aviso para crear cuenta y la tijera como sello

**Commit:** `8fd2029`, solo cliente (ningún archivo de `server/`: sin `npm ci` ni restart). 271
tests del cliente en verde, lint de `src/landing` limpio.

- El acceso del encabezado es un ícono de persona (`IconoPersona`); con sesión se pinta de
  naranja y el `aria-label` dice los sellos.
- `cuenta/AvisoCuenta.jsx`: aviso no modal en la esquina, a los 6 s, solo sin sesión y en el
  paso 1 de la reserva sin ticket; cerrado no vuelve por 14 días (`localStorage`,
  `invitacionCuenta:descartada`). Reglas en `dominio/invitacionCuenta.js`.
- Botón de Google con `theme: "outline"` (antes `filled_black`).
- Los sellos son la tijera del banner, recortada de `assets/escenario/mascota.webp` por color
  (la pieza gris conectada más su contorno oscuro) a `assets/tarjeta/tijera.webp` (21 KB).

**Despliegue:** `dist` anterior → `/root/dist-predeploy-2026-12-23T15-22-17` y
`client/dist.viejo15`; `git pull --ff-only` y `chown`. Verificado: `/`, `/mi-tarjeta` y
`/privacidad` → 200, el HTML apunta al `index` nuevo, la tijera se sirve como `image/webp`.
En el navegador aparecen el ícono y el aviso, y el botón de Google sale claro y ya ofrece
«Continuar como…» (el origen está autorizado).

**Ojo con la caché vieja:** un Chrome que había guardado el `index.html` **antes** de que Nginx
mandara `no-cache` siguió mostrando un build de noviembre hasta recargar. Los navegadores en
esa situación se actualizan solos cuando vence su caché heurística o al recargar; no se puede
forzar desde el servidor.

**Rollback:** restaurar `client/dist.viejo15` sobre `client/dist`.

---

## 2026-12-23 — Tarjeta de sellos desplegada (cuentas de cliente, sellado y corte gratis)

**Commits desplegados:** `0793dca` (cuentas), `c13146c` (tarjeta y sellado), `5bf5f5c`
(reserva con canje), `f3c3fef` (landing) y `147f3c6` (panel); HEAD en `147f3c6`. Server 348
tests y cliente 261 en verde. Plan y decisiones en `docs/plan-tarjeta-sellos.md`.

**Despliegue:** `mongodump` → `/root/predeploy-2026-12-23T05-32-53.archive.gz`, `dist` →
`/root/dist-predeploy-2026-12-23T05-32-53`, `.env` → `/root/env-predeploy-2026-12-23T05-32-53`.
`dist` compilado en local (el único `localhost` es el valor por defecto de axios, igual que en
el build anterior; el Client ID de Google va embebido). `git pull --ff-only`,
`npm ci --omit=dev` (entra `google-auth-library`), `GOOGLE_CLIENT_ID` agregado al
`server/.env`, swap del `dist` (anterior en `client/dist.viejo14`), `chown` y restart.

**Nginx:** zona `clientes_limit` (10 por minuto por IP, ráfaga 5) para
`^/api/clientes/(login|registro|google)$`, aparte de la del login del panel. Copia previa en
`/root/nginx-alonzostyle.com.2026-12-23T05-32-53.bak`. Probado: 5 pedidos pasan y los
siguientes reciben 503, sin afectar al resto de la API.

**Base:** Mongoose creó `clientes` (`email_1`, `googleSub_1`) y `tarjetas`
(`una_tarjeta_activa`, `un_sello_por_turno`) y el índice `cliente_1` en `agendas`, todo
vacío. Catálogo marcado: "Corte más asesoramiento" es el corte de premio, el combo
"incluye corte" y Ceja nada.

**Verificado contra el dominio:** `/`, `/mi-tarjeta` y `/privacidad` → 200 (HTML con
`no-cache` y el `index` del build nuevo); `/api/clientes/me` y `/api/clientes` sin sesión →
401; `/api/clientes/google` con un token falso → 401 (con 503 faltaría el Client ID); el
sello sin sesión → 401; la lista pública de servicios trae `incluyeCorte`. En el navegador,
`/mi-tarjeta` dibuja el botón de Google. **No** se crearon cuentas ni turnos de prueba en
producción: el recorrido completo (registro, Google, reserva con premio, cancelación y
sellado) se probó en local contra la copia de la base, con datos de prueba que se borraron
después.

**Pendiente:** publicar la app en Google Auth Platform (la marca verificada vence a los 7
días) y confirmar que `https://alonzostyle.com` esté en los orígenes autorizados de
JavaScript del cliente OAuth; sin eso el botón se ve pero el ingreso falla. Después, una
prueba real: crear una cuenta, reservar con ella y sellarla desde el panel.

**Rollback:** `git reset --hard 4b75f7c` en `/opt/dononofre` y `npm ci --omit=dev` en
`server/`, restaurar `client/dist.viejo14` sobre `client/dist`, restaurar la copia de Nginx y
`nginx -t && systemctl reload nginx`, y reiniciar. Las colecciones `clientes` y `tarjetas` y
los campos nuevos de `agendas` (`cliente`, `premio`, `selladoEn`) no molestan al código
viejo.

---

## 2026-12-23 — S-09 de `GET /api/agenda/:id` cerrado y política de privacidad

**Commits desplegados:** `7756ffa` (fix) y `2106acf` (página), HEAD en `214c69d`. Cliente y
server, con restart; `dist` anterior en `client/dist.viejo12`. Server 280 tests y client
227 en verde.

**Antes:** reproducido contra el dominio desde un navegador sin sesión: el `_id` de un turno
ocupado de `/api/agenda/landing` devolvía en `GET /api/agenda/:id` nombre, celular y
`editToken` (200). Se miraron solo los nombres de los campos, no los valores.

**Despliegue:** `mongodump` → `/root/predeploy-2026-12-23T04-28-57.archive.gz` y copia del
`dist` → `/root/dist-predeploy-2026-12-23T04-28-57`; `dist` compilado en local (0
`localhost`), `git pull --ff-only` como root, swap del `dist` y
`systemctl restart dononofre.service`. Sin cambios de dependencias ni de índices.

**Verificado contra el dominio:** el mismo turno sin token → 401 y con un token falso → 404,
sin datos; `/`, `/privacidad`, `/api/barberos/activos`, `/api/servicios` e `/api/instagram`
→ 200; el pie enlaza `/privacidad`.

**Ojo con la caché:** Nginx no manda `Cache-Control` para `index.html`, así que el navegador lo
cachea por heurística (días, contando desde el despliegue anterior). La primera carga después
de desplegar trajo el JS viejo hasta recargar. Con el JS viejo, "Modificar o cancelar" pide el
turno sin token y muestra "Error al cargar".

**Corregido el mismo día:** `location = /index.html` con `Cache-Control: no-cache` en
`/etc/nginx/sites-available/alonzostyle.com` (copia previa en
`/root/nginx-alonzostyle.com.2026-12-23T04-31-17.bak`). Cubre `/`, `/privacidad` y
cualquier ruta de la SPA, porque todas terminan en `index.html`. El bloque repite los cuatro
encabezados de seguridad del `server`, porque un `add_header` en una `location` anula los
heredados. Verificado con `curl -I`: `no-cache` una sola vez y HSTS, nosniff,
X-Frame-Options y Referrer-Policy presentes. Quien ya tenía el HTML viejo cacheado lo
conserva hasta que su navegador lo dé por vencido o recargue; desde el próximo despliegue
ya no pasa. Pendiente menor: `/uploads/` tampoco hereda esos cuatro encabezados (tiene su
propio `add_header`).

**Rollback:** `git reset --hard aeabd7e` en `/opt/dononofre`, restaurar
`client/dist.viejo12` sobre `client/dist` y reiniciar.

**Segundo despliegue, solo cliente (`4b75f7c`):** en `/privacidad` la dirección va sola
("Dirección: …"); antes se armaba "ubicada en Sobre…". `dist` anterior en
`client/dist.viejo13`, sin reiniciar el servicio. Verificado con `curl`: el HTML sirve el
`index` del build nuevo con `no-cache` y el chunk de `Privacidad` ya no dice "ubicada en".
La verificación en el navegador no se pudo hacer: la extensión de Chrome se desconectó
(sesión de otra cuenta de claude.ai).

---

## 2026-12-19 — Revisión de accesos SSH y firewall reactivado

**Producción al día:** `/opt/dononofre` en `f1441aa`, igual que `origin/main`.

**Accesos SSH** (`auth.log` desde el 2026-11-17): solo dos IP. `181.94.232.214` (la
nuestra, con la clave `donOnofreBarber-server`) y `200.58.112.191` (DonWeb: entra con
certificados de su CA, `/etc/ssh/ssh-ca.pub`, principals `ssh.iti.*` / `ssh.soporte.*`,
el 22 y 23/11 alrededor del reinicio y el 17/12). Un solo intento fallido. Root es el
único usuario con shell; sin crontabs, `ld.so.preload` ni archivos raros en `/tmp` o
`/dev/shm`. `authorized_keys` de root trae ~40 claves `@donweb.com` del proveedor.

**Firewall:** UFW estaba **apagado** (servicio `disabled`, sin reglas cargadas), aunque
`ufw.conf` decía `ENABLED=yes`; probablemente desde el mantenimiento de DonWeb del
22–23/11 (la CA se modificó el 23/11 06:03). DonWeb filtraba desde afuera (8000, 22 y 25
cerrados desde internet), así que no quedó nada expuesto. Se reactivó con
`systemctl enable --now ufw` (con un `ufw disable` programado a 3 min como red, cancelado
después de probar una conexión SSH nueva). Reglas: 5749, 80, 443 y `200.58.112.191`.
Verificado desde afuera: landing, `/admin`, `sw.js` y los `GET` públicos de la API → 200;
5749 abierto, y 22, 25, 8000 y 27017 cerrados. En el servidor: reglas cargadas en el
kernel (`INPUT DROP` + `ufw-user-input`), arranque con el sistema, salida a internet
(GitHub, FCM, Elfsight), logs de la app sin errores, `certbot renew --dry-run` OK y un
ban/unban de prueba de fail2ban (198.51.100.77) aplicado y retirado en iptables.

**SSH solo con clave (mismo día):** `/etc/ssh/sshd_config.d/01-sin-password.conf` con
`PasswordAuthentication no` y `PermitRootLogin prohibit-password`. No se tocó
`00-0-trusted-ca.conf` de DonWeb (avisa que modificarlo puede cortar su acceso): su bloque
`Match` va antes y gana, así que las IP de soporte conservan su acceso con contraseña y
certificado. Verificado con `sshd -T -C`, una conexión nueva con clave, y un intento sin
clave que solo ofrece `publickey`. Con red de seguridad a 3 min, cancelada.

**Pendiente:**
- Confirmar con DonWeb los accesos del 23/11 y del 17/12, y por qué quedó apagado UFW.
- Rotar la contraseña de root (ya no sirve para entrar por SSH desde afuera de DonWeb,
  pero sigue valiendo en la consola del proveedor).

---

## 2026-11-17 (noche) — Panel: notificaciones para los barberos

**Commit desplegado:** `fe3ea45` (cliente y server, con restart; `dist` anterior en
`client/dist.viejo11`). Server 273 tests y client 221 en verde.

El ítem Notificaciones del panel pasa a verse también con rol barbero, y
`POST /api/notifications/test` deja de pedir admin (le llega solo a quien la
pide). Cada barbero recibe solo los avisos de sus turnos.

**Verificado:** servicio activo y conectado; `/test` sin sesión → 401. No se probó
con un usuario barbero real en producción (no hay credenciales de prueba).

---

## 2026-11-17 (noche) — Landing: tarjetas de servicio, sin «próximo libre», barra oculta arriba

**Commits desplegados:** `92028b3` y `537702c` (solo cliente; `dist` anterior en
`client/dist.viejo9`, sin reiniciar el servicio). 223 tests de client en verde.

- Tarjetas de servicio 30% más chicas (182 px) y sin hueco arriba de la foto.
- Se quitó «Próximo horario libre… Tomarlo» del banner.
- La barra del encabezado flota y solo aparece cuando la cortina llega arriba;
  en la primera carga y arriba de todo no tapa el banner.

**Verificado contra el dominio:** arriba de todo la barra está oculta y no está
el atajo; en la reserva la barra aparece y las 3 tarjetas miden 182 px sin hueco.

**Revertido a pedido del cliente (`acd0b48`):** la barra vuelve a ser la de antes
(fija arriba, siempre visible). Se mantiene la quita del próximo horario libre.
`dist` anterior en `client/dist.viejo10`.

---

## 2026-11-17 (tarde) — Correcciones: notificaciones del panel, mapa y tarjetas

**Commits desplegados:** `b763bc7`, `7d76b11` y `5ee1b97` (desde `6356952`). Sin
cambios de dependencias. Server 272 tests y client 226 en verde.

**Alcance:**
- `/api/notifications/subscribe` y `/unsubscribe` piden sesión, validan el host
  de push y guardan la suscripción a nombre del usuario. Los avisos de turno van
  a los admin y al barbero del turno. `app.set("trust proxy", 1)`: los rate
  limits pasan a ser por IP real (el aviso `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`
  ya no aparece).
- Campos de nombre y celular: el CSS global de Tailwind forms los dejaba
  blancos con el texto claro. Se quitó el código `AS-…` del ticket.
- Mapa: CARTO pasó a pedir API key; teselas de OpenStreetMap con filtro oscuro.
- Tarjeta de barbero: con descripciones de distinto largo la foto bajaba y
  dejaba un hueco arriba (el botón centraba el contenido).

**Cambios de datos (sin código):**
- `Ubicacion.coordenadas` = `-27.3393888, -55.8688279` (el mismo lugar que
  `enlaceMaps`).
- Elias Lugo: la foto y el logo eran capturas con una franja oscura a la
  derecha y abajo. Se guardaron recortadas como `…-recorte.webp` y el barbero
  apunta a ellas; los originales siguen en `uploads/`.

**Despliegue:** `git pull` como root (árbol limpio), restart del servicio para el
server; `dist` anterior en `client/dist.viejo7` y `client/dist.viejo8`.

**Verificado contra el dominio:** `subscribe` y `unsubscribe` sin sesión → 401;
campo de nombre oscuro con texto claro; mapa con 6 teselas de OSM; foto de la
tarjeta sin hueco a 288, 328 y 358 px.

**Pendiente:**
- Las 2 suscripciones activas (dos iPhone, anónimas a nombre de `"admin"`) no
  reciben avisos hasta que su dueño abre el panel en ese teléfono con su
  usuario. Si es un barbero, recibe solo los turnos suyos.
- Siguen abiertas las brechas 1 a 5 de `docs/casos-de-uso/README.md`.

---

## 2026-11-17 — Despliegue: landing nueva, avisos push y copia diaria de Instagram

**Commit desplegado:** `4bfe32b` (desde `a865826`). Casos de uso en
`docs/casos-de-uso/`. 260 tests de server + 228 de client en verde antes de subir.

**Alcance:** landing rediseñada (`client/src/landing/`); la reserva solo toma
turnos generados (409 si no) con el índice único `turno_unico_por_barbero`;
regla de 12 horas, celular y nombre validados en el servidor; recordatorio de
WhatsApp sobre fecha + hora (`recordatorioEnviado` agregado al esquema); avisos
push del cliente para su turno; copia diaria del feed de Instagram en
`/api/instagram` con las fotos en `uploads/instagram/`.

**Orden de despliegue:**
1. `mongodump` → `/root/predeploy-2026-11-17T18-59-17.archive.gz` y copia del
   `dist` → `/root/dist-predeploy-2026-11-17T18-59-17`.
2. `git pull` **como root**. Hecho como `dononofre` falla a mitad de camino:
   parte del árbol (`docs/`, `server/*`) es de root por los despliegues
   anteriores, y dejó el working tree a medias con el HEAD viejo. Se alineó con
   `git reset --hard origin/main` (el árbol estaba limpio antes, salvo los
   `dist.viejo*` sin versionar, que no se tocan).
3. `npm ci --omit=dev` en `server/`.
4. `node scripts/indiceTurnoUnico.js` → sin duplicados; con `--ejecutar` se
   creó el índice **antes** de reiniciar.
5. `dist` compilado en local (`.env.production` → `https://alonzostyle.com`, 0
   referencias a localhost), subido a `/tmp`, swap: el anterior quedó en
   `client/dist.viejo6`.
6. `systemctl restart dononofre.service`.

**Verificación post-despliegue (contra el dominio real):**
- Landing, `/api/barberos/activos` e `/api/instagram` → 200.
- El contorno de neón acompaña a la mascota al deslizar (mismo recuadro).
- Primera visita: el widget de Elfsight dibujó 8 publicaciones y la copia
  quedó guardada (8 fotos webp). Segunda visita: **0 pedidos a Elfsight**, las
  8 fotos servidas desde `/uploads/instagram/`.
- Reserva a las 03:00 (fuera de la agenda) → 409 «Ese horario no está en la
  agenda del barbero», y **0 turnos creados**.
- 2413 agendas, 391 con cliente, sin residuos de las pruebas.

**Rollback disponible:** `git reset --hard a865826 && npm ci --omit=dev` en
`/opt/dononofre`, restaurar `/root/dist-predeploy-2026-11-17T18-59-17` (o
`client/dist.viejo6`) sobre `client/dist`, `mongorestore` del archive si hiciera
falta, y reiniciar. El índice `turno_unico_por_barbero` puede quedar: el código
anterior no lo contradice.

**Pendiente:**
- `app.set("trust proxy", 1)` en `app.js`. Detrás de Nginx, `express-rate-limit`
  ve a todos con la IP del proxy y lo avisa en el log (`ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`):
  los límites del login y de `POST /api/instagram` son globales, no por IP.
- `POST /api/notifications/subscribe` sigue pública (fuga de datos de clientes
  y SSRF; ver `docs/casos-de-uso/11-aviso-push.md`, P-30).
- Probar en un celular real: el aviso push después de reservar (en iPhone,
  con la app instalada) y que el contenedor oculto del widget no genere scroll
  horizontal.

---

## 2026-08-22 — Despliegue: precios y horarios por barbero, con roles

**Commit desplegado:** `31270ae` (desde `5e54b1b`). Plan completo en
`docs/plan-barberos-precios-horarios.md`.

**Alcance:** cada barbero puede fijar sus propios precios y horarios sobre los
del local; la landing pasa a girar alrededor del barbero elegido; los usuarios
del panel tienen rol y ven solo lo suyo. Incluye el dashboard de métricas con
recharts. 121 tests de server + 54 de client, todos en verde antes de subir.

**Orden de despliegue (importa):**
1. `mongodump` → `/root/predeploy-2026-08-22T18-50-23.archive.gz` y copia del
   `dist` actual → `/root/dist-predeploy-2026-08-22T18-50-23`.
2. `git pull` — trae el código pero NO lo activa: el servicio sigue con el
   viejo en memoria.
3. `npm ci --omit=dev` en `server/`. **Sin devDependencies a propósito**:
   `mongodb-memory-server` descarga un binario de MongoDB en su postinstall,
   inútil en producción y caro en una VPS de 15GB.
4. **Migración de roles ANTES de reiniciar** (`migrarRolesUsuarios.js
   --ejecutar --degradar-vinculados`). Este orden es obligatorio: Mongoose
   aplica los defaults del schema al hidratar, así que con el código nuevo
   corriendo y sin migrar, los 3 usuarios se leerían como `barbero` y perderían
   el panel. Resultado: `admin`→admin, `LisandroAlonzo`→barbero+Lisandro Alonzo,
   `EliasLugo`→barbero+Elias Lugo.
5. `dist` compilado **en local, no en el server**: la VPS tiene 957MB de RAM
   (169 libres) y el build de Vite la mata por OOM. Se sube a `/tmp`, se
   verifica que apunte a `https://alonzostyle.com` y no a localhost, y recién
   ahí se hace el swap.
6. `systemctl restart dononofre.service`.

**Verificación post-despliegue (contra el dominio real, no contra la base):**
- Catálogo resuelto por barbero, agenda filtrada por barbero (266 turnos cada
  uno, **0 turnos virtuales** y **0 `editToken` filtrados**).
- Reserva de punta a punta mandando `precio: 0` para un Corte de ₲50.000 → se
  guardó **₲50.000**. El agujero de manipulación de precios quedó cerrado en
  producción.
- Liberación del turno de prueba por el link público: token inválido → 403,
  token real → OK, y el token deja de servir tras liberar.
- `POST /api/contacto` y `POST /api/ubicacion` → **401**. Hasta hoy eran
  anónimas: cualquiera podía cambiar el WhatsApp y la dirección del negocio.

**Integridad: 0 documentos perdidos o alterados.** 1696 agendas, 132 con
cliente, 3 users, 2 barberos, 11 horarios, 3 servicios — idénticos antes y
después. Sin residuos de las pruebas.

**Rollback disponible:** `git checkout 5e54b1b && npm ci --omit=dev`, restaurar
`/root/dist-predeploy-2026-08-22T18-50-23` sobre `client/dist`, `mongorestore`
del archive si hiciera falta, y reiniciar. El `dist` anterior también quedó en
`client/dist.viejo`.

**Pendiente:**
- **Rotar la contraseña root de SSH.** Durante la sesión se tipeó por error en
  el campo *usuario* de un formulario de login y viajó en un POST a la API.
- Quitar de `auth.middleware.js` el fallback que trata un `rol` ausente como
  admin. Existía para cubrir el despliegue; ya no hace falta y, si se deja, un
  usuario mal creado en el futuro sería admin en silencio.
- Los tokens JWT emitidos antes de hoy no tienen `exp` y siguen siendo válidos
  para siempre. Para cortarlos hay que rotar `JWT_SECRET` (desloguea a los 3).
- `PermitRootLogin` y `PasswordAuthentication` siguen habilitados en sshd; ya
  hay clave autorizada, se pueden cerrar.

---

## 2026-08-22 — Regeneración de agenda rota + limpieza en producción

**Contexto:** al preparar la funcionalidad de precios/horarios por barbero (ver `docs/plan-barberos-precios-horarios.md`) se detectó que los horarios editados el 2026-08-17 desde el panel no tenían ningún efecto sobre la agenda visible. El usuario lo notó primero: "esos horarios no los veo en la home como seleccionables".

**Causa raíz:** `horario.controller.js:7` regenera la agenda haciendo `axios.post` a su **propio** endpoint `/api/agenda/regenerar-por-horarios`, sin adjuntar la cookie de sesión. Desde el refactor de seguridad `daf5c87` (2026-07-17) esa ruta exige `authenticate`, así que devuelve **401** y el error se traga en el `catch` con un `console.error`. El panel igual muestra "agenda regenerada" porque ese texto está hardcodeado en la respuesta del controller y no verifica el resultado. **Toda edición de horarios hecha entre el 2026-07-17 y hoy fue silenciosamente inútil.**

**Impacto medido en producción (17-ago, 03:26–03:33):**
- Se les quitó `lunes` a los horarios 09:00–12:00 → los turnos de lunes por la mañana **nunca se borraron y seguían siendo reservables** (64 turnos, 8 lunes hasta el 12-oct × 4 horas × 2 barberos). Ninguno llegó a tener cliente.
- Se crearon los horarios `20:20` y `23:33` (pruebas) → **nunca generaron un solo turno**, por eso eran invisibles en la home.

**Detalle no obvio:** la home no dibuja los `Horario` configurados sino los documentos `Agenda` existentes. El `Horario` es solo la plantilla; sin que corra el generador, crear o editar un horario no cambia nada de lo que ve el cliente.

**Acciones sobre producción (con backup previo y confirmación explícita del usuario):**
1. Backup completo antes de tocar nada: `mongodump --archive --gzip` + `mongoexport` de las 9 colecciones → `server/db-backups/prod-2026-08-22-ANTES-limpieza/` (gitignorado). Snapshot: 1760 agendas, 3 users, 2 barberos, 13 horarios, 3 servicios.
2. Dry-run del filtro de borrado, con controles cruzados (lunes 13:00–19:00 a futuro = 112, no se tocan; turnos con cliente = 131, no se tocan).
3. `deleteMany` de los **64** turnos de lunes 09:00–12:00 a futuro, todos en `estado: "disponible"` y sin `nombreCliente`.
4. `deleteMany` de los **2** horarios de prueba (`20:20`, `23:33`) — 0 turnos colgaban de ellos.
5. Verificación desde la API pública (no solo desde la base): los lunes ahora arrancan 13:00 y quedan 11 horarios. Totales: 1760 → 1696 agendas, 131 turnos con cliente intactos.
6. Segundo snapshot post-limpieza en `server/db-backups/prod-2026-08-22-actual/`, importado a la base local `OnofreDb_prod` para desarrollar contra datos reales (`server/scripts/importarExportProd.js`, creado para esto porque en Windows no están instaladas las MongoDB Database Tools y el `.archive.gz` no se puede cargar sin `mongorestore`).

**Orden que importa para el arreglo:** hay que borrar los horarios de prueba **antes** de arreglar la regeneración. Si se arreglase primero, al volver a funcionar el generador se crearían de golpe decenas de turnos a las 20:20 y 23:33 (este último marcado casi todos los días). Ya está hecho en ese orden.

**Pendiente:** el arreglo de fondo de `horario.controller.js` (llamar al servicio directo en vez de auto-HTTP) va en el Sprint 3 del plan. **Hasta entonces, editar horarios desde el panel sigue sin tener efecto.**

**Hallazgos secundarios:**
- **0 turnos huérfanos** (todos tienen `barbero` asignado, 848 y 848) — la migración usuario↔barbero del Sprint 1 no va a perder ningún turno.
- 73 turnos en estado `pagado` sin cliente, sin servicios y con `costoTotal: 0`, todos pasados. No es un bug: es cómo los barberos marcan un turno atendido sin reserva online (walk-in). Relevante porque las estadísticas de ingresos suman `costoTotal` de los `pagado`, así que esos aportan 0.
- Revisión de fuerza bruta pedida por el usuario. **Bien:** fail2ban activo (jail `sshd`, 69 fallos acumulados, 2 IPs baneadas), UFW solo con 22/5749/80/443, mongod en `127.0.0.1` con `authorization: enabled`, rate limit de Nginx en el login (`5r/m`, burst 3) y en `/api/` (`30r/s`). **A corregir:** `PermitRootLogin yes` y `PasswordAuthentication yes` siguen habilitados (ya hay clave autorizada, se puede cerrar); el puerto 22 sigue abierto además del 5749; `user.controller.js` distingue "Usuario no encontrado" de "Contraseña incorrecta" (enumeración de usuarios); no hay rate limiting a nivel app (toda la defensa está en Nginx); y `app.config.js:25` declara `sessionExpiry: 900000000, // 25 horas` cuando en realidad son **250 horas (10,4 días)** — parece un cero de más.
- Durante la sesión el usuario tipeó por error la contraseña root de SSH en el campo *usuario* de un script de login, enviándola en un POST a `/api/auth/login`. Viajó por TLS y el controller no loguea el `userName`, pero **queda pendiente rotar esa contraseña**.

---

## 2026-07-17 — Despliegue a producción (VPS Dattatec, alonzostyle.com)

**Alcance:** primer despliegue real del proyecto, sobre una VPS Ubuntu 22.04 nueva (Dattatec, 1 vCPU / ~1GB RAM / 15GB disco) contratada para este fin. Ejecutado en 6 fases (hardening de SO → runtime → deploy de la app → seed de datos reales → verificación de seguridad y e2e → esta entrada de cierre), con verificación después de cada paso. Sin Docker (fuera de presupuesto de RAM); WhatsApp/Evolution API y pagos Adam's Pay quedan **fuera de alcance** por ahora — el código ya tolera su ausencia (solo loguea un warning).

**Arquitectura elegida:**
- Un solo origen: Nginx sirve el build estático de `client/dist` y hace proxy de `/api` y `/uploads` al proceso Node local (127.0.0.1:8000). Sin subdominio `api.*`, evita CORS cross-origin y un certificado extra.
- `systemd` en vez de PM2 para correr Node (sin daemon residente extra, RAM ajustada). Unit con `MemoryMax=450M`, `--max-old-space-size=384`, más hardening (`ProtectSystem=strict`, `NoNewPrivileges`, `ProtectHome`), corriendo como usuario de sistema sin privilegios (`dononofre`), no root.
- MongoDB 7.0 local (no Atlas), `bindIp: 127.0.0.1` (nunca expuesto), `wiredTigerCacheSizeGB: 0.25`, `security.authorization: enabled` con usuario dedicado de la app (permisos solo sobre `OnofreDb`, no admin global).
- Swap de 2GB en disco (con <1GB de RAM real, protección barata contra OOM-kill en picos como `npm install` o `sharp` procesando imágenes).
- TLS con Let's Encrypt/Certbot (snap), renovación automática verificada con `--dry-run` y timer de systemd activo.
- fail2ban con jail sobre los dos puertos SSH (22 y 5749) — verificado de punta a punta con un ban/unban real de prueba (IP de TEST-NET-2), no solo revisando el archivo de config.
- UFW activo, únicamente 22/5749/80/443 abiertos; confirmado desde afuera de la VPS que Mongo (27017) y el puerto directo de Node (8000) no responden.
- Rate limiting en Nginx sobre el login (`/api/auth/login` **y** `/api/user/login`, mismo router montado en ambos prefijos — se detectó que solo cubrir uno dejaba un bypass trivial del límite) y sobre `/api/` en general.
- Headers de seguridad agregados en Nginx (no existían): `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.

**Datos de producción:** seed dirigido (no migración cruda de los datos de prueba locales) vía `server/scripts/seedProduccion.js` (idempotente, contraseñas de los usuarios del panel pasadas por variable de entorno al momento de ejecutar, nunca hardcodeadas en el script). Se cargaron: 11 horarios (09:00–19:00, lunes a sábado), 2 barberos con nombre público real ("Lisandro Alonzo", "Elias Lugo", con foto placeholder hasta que se suban las reales), 3 usuarios de panel (`admin` + los 2 barberos), 3 servicios (Corte ₲50.000, Corte y Barba ₲80.000, Ceja ₲20.000), banner (texto "prueba"/"prueba" — **pendiente de cambiar desde el panel**), ubicación y contacto reales.

**Bug encontrado y corregido durante el seed:** al arrancar el server por primera vez con la base vacía, el generador automático de turnos (ruta legacy, la misma clase de bug ya documentada en la entrada de abajo: "veo el botón de agendar pero no veo disponibilidad") creó 243 documentos fantasma (`barbero: null`, `estado: "disponible"`) antes de que existieran barberos reales. Se ejecutó `regenerarAgendaCompleta()` después del seed, que limpió los que caían dentro del rango regenerado; quedaron 135 fantasmas fuera de rango (fechas ya pasadas) que se confirmaron sin datos de cliente real y se eliminaron a mano (con confirmación explícita del usuario, por ser un `deleteMany` en producción). Estado final: 1760 turnos reales, 0 documentos fantasma.

**Verificación e2e:** ciclo completo de reserva pública probado contra el dominio real (reservar → confirmar que la respuesta de `/api/agenda/landing` no filtra `editToken`/`numeroCliente`/`emailCliente` en ninguno de los 286 turnos devueltos → editar vía token → intento con token inválido rechazado (403) → liberar vía token → turno vuelve a `disponible` con `editToken: null`). Login verificado para los 3 usuarios con cookie `HttpOnly; Secure; SameSite=Lax`.

**Pendiente que requiere acción manual del usuario:**
- Rotar la contraseña root de SSH (se usó la existente para todo este despliegue con permiso explícito del usuario, quien indicó que la rotaría al finalizar).
- Guardar en un lugar seguro la contraseña autogenerada del usuario `admin` (se mostró una única vez en el log de arranque del servicio — comunicada directamente, no queda en este archivo ni en ningún commit).
- Cambiar el texto placeholder del banner ("prueba"/"prueba") desde el panel.
- Subir las fotos reales de los barberos (hoy usan una imagen placeholder genérica) y de los servicios.
- Si en algún momento se decide habilitar WhatsApp real, hace falta instalar Docker (fuera del presupuesto de RAM actual de 1GB — probablemente requiera upgradear el plan de la VPS antes) y configurar `EVOLUTION_API_KEY` en el `.env` de producción.

---

## 2026-07-17 — Remediación de los 38 hallazgos de la auditoría (plan de 6 fases)

**Alcance:** implementación completa del plan de remediación derivado de la auditoría del 2026-07-16 (ver entrada de abajo y `C:\Users\Lizan\.claude\plans\lista-los-problemas-del-concurrent-nebula.md`). Ejecutado en 6 fases contra el servidor real (`localhost:8000`) y la base de datos real (`OnofreDb`), con verificación HTTP (curl) después de cada cambio y limpieza de todos los datos de prueba al cierre de cada fase.

**Resultado: 0 documentos reales perdidos o alterados** (verificado con diff exacto contra el backup `server/db-backups/backup-OnofreDb-2026-07-17T01-35-34-929Z/` al cierre — 1202 → 1203 documentos, la única diferencia es una reserva real y legítima que entró durante la sesión, no un artefacto de prueba).

**Fase 1 — Endurecimiento aislado:**
- Path traversal en borrado de imágenes de servicios: cerrado (whitelist + saneamiento de `path.basename` en `imageProcessor.js`).
- `vapid-keys-generated.txt` sacado del tracking de git (`git rm --cached`).
- API key de WhatsApp hardcodeada eliminada del código fuente (movida a `.env`).
- Seeder de admin ya no usa `admin123` fijo — genera una contraseña aleatoria si no hay `ADMIN_PASSWORD` en el entorno (la cuenta admin real ya existente **no fue rotada automáticamente** — sigue pendiente que el usuario la cambie a mano).
- NoSQL injection en login cerrada (validación de tipo).
- Virtual `confirmPassword` de Mongoose reparado (arrow functions → functions normales).
- Cookie de sesión con `secure`/`sameSite`.
- Inyección de operadores Mongo vía `qs` cerrada en banners/horarios.
- `npm audit`: 22 vulnerabilidades → 0 (migración `bcrypt` → `bcryptjs`, sin romper contraseñas ya hasheadas).

**Fase 2 — Autenticación global:** de 11 grupos de rutas, pasaron de 1 a 10 protegidos con `authenticate`, preservando explícitamente públicos todos los endpoints del flujo de reserva/landing.

**Fase 3 — La más grande:** sistema de token secreto por turno (`editToken`) para la edición pública vía WhatsApp; nuevos endpoints `editar-mi-turno`/`liberar-mi-turno` con whitelist de campos y recálculo de precios en el servidor; `PUT /api/agenda/:id` genérico ahora admin-only; PII (`numeroCliente`/`emailCliente`) ya no se expone en `/api/agenda/landing` (se detectó y corrigió sobre la marcha que el propio `editToken` se filtraba en esa misma respuesta — corregido antes de cerrar la fase); botón "MODIFICAR" ahora navega a `/editar-turno/:id` en vez de un modal roto.

**Fase 4:** race condition de doble-reserva cerrada con `findOneAndUpdate` atómico (verificado con una prueba real de 2 requests concurrentes); guard para no poder eliminar el último usuario del sistema.

**Fase 5:** eliminados 3 endpoints que siempre devolvían error o vacío por desincronización de esquema (`/agenda/diagnostico`, `/migracion/crear-horarios-defecto`, `/servicios/categoria/:categoria`); Error Boundary + `JSON.parse` seguro en `App.jsx`; code-splitting de `/admin` y `/admin/panel` (el público ahora descarga ~106 KB menos); lint de 170 → 152 problemas.

**Fase 6:** eliminados 11 archivos de código muerto confirmado (9 en cliente, 2 en servidor) tras verificar con grep que ninguno tenía referencias vivas. Lint final: 152 → 94 problemas.

**Pendiente que requiere acción manual del usuario (no se puede resolver por código):**
- Rotar la contraseña SSH de producción que estaba en texto plano en `server/.env`.
- Cambiar la contraseña del usuario `admin` existente desde el panel (el fix del seeder no la rota retroactivamente).
- Rotar la API key de WhatsApp (`EVOLUTION_API_KEY`) y las claves VAPID en sus respectivos proveedores — el código ya no las hardcodea, pero los valores viejos siguen siendo válidos hasta que se regeneren.
- `docker-compose.evolution.yml` (tracked en git) también tiene la API key de WhatsApp en texto plano — evaluar si conviene sacarla de ahí también.
- Dropear el índice redundante `fecha_1` en Mongo si se quiere (`db.agendas.dropIndex("fecha_1")`) — no se tocó automáticamente por ser la única operación de escritura sobre índices del plan.

---

## 2026-07-16 — Auditoría integral (seguridad, calidad, performance) + pruebas

**Alcance:** todo `server/` y `client/`, más un análisis de índices/queries de MongoDB. Incluye pruebas reales: lint, build de producción, arranque del servidor y smoke tests HTTP contra la base de datos real.

**Metodología:**
- Lectura completa de todos los controllers/routes/models/services del backend y todos los componentes/hooks del frontend (dos revisiones independientes en paralelo).
- `npm run lint` y `npm run build` en `client/`.
- `npm audit --production` en `server/`.
- Arranque real de `server/server.js` (puerto 8099) contra la base local `OnofreDb` y pruebas HTTP de solo lectura sobre los endpoints públicos.
- **Antes de tocar la base real se tomó un backup completo** (exportación JSON de las 10 colecciones) en `server/db-backups/backup-OnofreDb-2026-07-17T01-35-34-929Z/` (carpeta agregada a `.gitignore`, no se sube al repo). Snapshot: 1202 agendas, 2 users, 2 barberos, 6 horarios, 5 servicios, 1 banner, 1 contacto, 1 ubicación, 2 suscripciones push, 0 mensajes.
- Verificación manual (no solo confianza ciega en los hallazgos automatizados) de los 3 puntos más críticos: path traversal en `deleteImagenServicio`, tracking en git de `vapid-keys-generated.txt`, y el conteo de `npm audit` — los tres se confirmaron exactos.
- Análisis de índices de MongoDB con la skill `mongodb-query-optimizer` (sin servidor MCP de Mongo conectado en este entorno; análisis estático basado en principios ESR/antipatrones, no en `explain()` en vivo — recomendable re-validar con `explain()` cuando haya acceso).

**Nota importante:** se encontró una contraseña SSH de producción en texto plano dentro de un comentario en `server/.env` (línea de la forma `#SERVER: ssh -p ... password: ...`). El archivo está gitignoreado por lo que no está en el historial de git, pero de todas formas es una mala práctica guardar credenciales en un `.env` en texto plano. **Se recomienda rotar esa contraseña SSH cuanto antes** y no volver a guardar credenciales en comentarios; el valor no se repite en esta bitácora ni en ningún archivo del repo.

### Resumen ejecutivo

El hallazgo estructural más importante: de los 11 grupos de rutas montados en `server.js`, **solo `/api/user` exige un JWT válido**. Los otros 10 (agenda, banners, barberos, contacto, ubicación, servicios, horarios, notificaciones, migración, y **WhatsApp**) son de acceso completamente anónimo, incluyendo operaciones destructivas (borrar turnos, regenerar agenda) y el control del canal de WhatsApp del negocio. Esto no es un bug puntual sino la causa raíz de la mayoría de los hallazgos críticos de abajo — conviene resolverlo como un solo esfuerzo (middleware de auth aplicado de forma consistente) en vez de parchear ruta por ruta.

El segundo hallazgo estructural: hay **funcionalidad rota en producción ahora mismo** por desincronización de esquemas (`Horario`, `Servicio`) tras refactors que no actualizaron a todos los consumidores — dos endpoints devuelven 500 siempre, un endpoint de filtrado devuelve `[]` siempre, y una migración pierde datos silenciosamente.

### Resultados de las pruebas ejecutadas

| Prueba | Resultado |
|---|---|
| `npm run lint` (client) | **170 problemas** (163 errores, 7 warnings) — 123 `react/prop-types`, 39 `no-unused-vars`, 7 `react-hooks/exhaustive-deps`, 1 `react/display-name` |
| `npm run build` (client) | Compila OK, pero bundle único de **1.55 MB (279 KB gzip)** sin code-splitting — warning explícito de Vite |
| `npm audit --production` (server) | **22 vulnerabilidades**: 2 críticas, 11 altas, 5 moderadas, 4 bajas (`axios`, `qs`, `tar`/`@mapbox/node-pre-gyp`/`bcrypt`, `send`/`serve-static`) |
| Arranque del servidor | OK — conecta a Mongo, no crashea, seeder de admin es idempotente, no disparó regeneración de agenda (ya había turnos del mes) |
| Smoke tests HTTP (solo lectura, base real) | Todos los endpoints públicos devuelven 200 (`servicios`, `barberos`, `agenda/landing`, `horarios`, `banners`, `ubicacion`, `contacto`); `/api/user` devuelve 401 correctamente; **`/api/notifications` devuelve 404** (confirma hallazgo #43, ver abajo) |
| `server`/`client` test runners | **No existen.** `server`'s `npm test` es un stub (`exit 1`); `client` no tiene ningún framework de test configurado |

No se ejecutaron pruebas de endpoints destructivos (delete/regenerar) contra la base real para no arriesgar los 1202 turnos existentes más allá del backup ya tomado; esos flujos se revisaron solo de forma estática (lectura de código).

### Tabla de hallazgos priorizados

| # | Área | Hallazgo | Severidad | Impacto de negocio | Esfuerzo |
|---|---|---|---|---|---|
| 1 | Server | Path traversal en `deleteImagenServicio` → borrado arbitrario de archivos, sin auth | Crítica | Puede borrar `.env`, `server.js` o cualquier archivo con permisos del proceso Node; tumba el servidor | S |
| 2 | Server | Todas las rutas excepto `/api/user` sin autenticación (10 de 11 grupos) | Crítica | Causa raíz de la mayoría de hallazgos de abajo; cualquiera puede borrar/editar todo el contenido y la agenda | M |
| 3 | Server | Endpoints de WhatsApp sin auth (`/connect` expone QR, `/send-test` envía mensajes) | Crítica | Secuestro del número de WhatsApp del negocio o uso como relay de spam | S |
| 4 | Client | PII de todos los clientes (nombre+teléfono) expuesta en `/api/agenda/landing`, página pública | Crítica | Fuga de datos personales de todos los clientes con turno, sin login | M |
| 5 | Client | `EditarTurno` (ruta pública) sin verificación de dueño; guarda el turno completo | Crítica | Cualquiera con el link (o adivinando/reenviando) puede modificar/cancelar turnos ajenos | M |
| 6 | Server | Credenciales SSH de producción en texto plano en comentario de `server/.env` | Crítica | Compromiso del servidor de producción si el archivo se filtra | S (rotar ya) |
| 7 | Server | `vapid-keys-generated.txt` (clave privada VAPID real) trackeado en git pese al `.gitignore` | Crítica | Permite falsificar notificaciones push al admin | S |
| 8 | Server | API key de Evolution (WhatsApp) hardcodeada como fallback en `whatsapp.service.js` | Crítica | Bypass del backend, control directo de la instancia de WhatsApp | S |
| 9 | Server | Admin `admin`/`admin123` autogenerado y hardcodeado en el seeder | Crítica | Toma de control total del panel admin en cualquier DB nueva/reseteada | S |
| 10 | Server | Race condition (TOCTOU) en `reservarTurnoConBarbero` — no usa `findOneAndUpdate` atómico | Alta | Doble reserva del mismo turno en horarios populares | M |
| 11 | Server | Mass assignment: `createAgenda`/`updateOneAgendaById` aceptan `req.body` completo | Alta | Cualquiera puede marcar turnos como pagados/completados o cambiar `costoTotal` sin pasar por el flujo real | S |
| 12 | Server | 22 vulnerabilidades npm (2 críticas, 11 altas: axios SSRF, qs DoS, tar path traversal) | Alta | Superficie de ataque de dependencias; algunas explotables sin interacción | S–M |
| 13 | Server | NoSQL injection potencial en login (`userName` sin validar tipo) | Alta | Bypass de autenticación con payload `{"$ne": null}` (mitigado parcialmente por bcrypt) | S |
| 14 | Server | IDOR en rutas de usuario — cualquier cuenta autenticada edita/borra cualquier otra | Alta | Se vuelve explotable en cuanto exista una segunda cuenta (ej. barbero) | M |
| 15 | Client | Falta `await` en `Form.jsx` → reactiva el botón antes de que la reserva termine | Alta | Doble-submit de reservas con conexión lenta o doble clic | S |
| 16 | Client | Mismatch camelCase/PascalCase entre `Form.jsx` y `FormAgendar.jsx` | Alta | El botón "Cancelar Cita" nunca aparece para turnos creados por el flujo real; campos no se precargan | S |
| 17 | DB | N+1 queries en generación de turnos (~300 round-trips por regeneración de mes) | Alta | Lentitud/timeouts al regenerar agenda desde el panel admin | M |
| 18 | Server | Esquema `Horario` desincronizado → 2 endpoints devuelven 500 siempre | Media | `POST /api/migracion/crear-horarios-defecto` y `GET /api/agenda/diagnostico` rotos hoy | S |
| 19 | Server | Esquema `Servicio` desincronizado → filtro por categoría siempre `[]`, migración pierde `categoria`/`duracion`/`color` | Media | Endpoint de filtro público inútil; pérdida silenciosa de datos en migraciones | S–M |
| 20 | Server | Virtual `confirmPassword` roto (arrow functions rompen el binding de `this`) | Media | Validación de "confirmar contraseña" no funciona realmente en `register` | S |
| 21 | Server | Cookie JWT sin `secure`/`sameSite`; expira en ~10 días, no ~25h como dice el comentario | Media | Sesión larga expuesta a CSRF/interceptación en HTTP | S |
| 22 | Server | Inyección de operadores Mongo vía `qs` bracket-notation en filtros de `banner`/`horario` | Media | Mismo patrón que #13 pero en listados de contenido (impacto menor) | S |
| 23 | Client | `AdminDashboard.jsx` monolítico (~3650 líneas, 30+ `useState`) | Media | Re-renders innecesarios, jank al escribir en cualquier modal; difícil de mantener/testear | L |
| 24 | Client | Sin Error Boundary; `JSON.parse(localStorage.getItem("user"))` sin `try/catch` en `App.jsx` | Media | Pantalla en blanco total si `localStorage` se corrompe | S |
| 25 | Client | Manejo de errores silencioso (`console.error` sin UI) en varios fetch del panel admin | Media | Admin ve secciones vacías indistinguibles de un fallo de red real | S |
| 26 | Client | 7 archivos de código muerto (`AgendaAdmin*.jsx`, `FormAgendarAdmin.jsx`, 4 hooks sin usar) | Media | Confunde a futuros desarrolladores; aumenta superficie de auditoría | S |
| 27 | Client | Contrato de respuesta de `GET /api/servicios` asumido distinto en 4+ componentes | Media | Selector de servicios queda vacío silenciosamente en el flujo "MODIFICAR" | S |
| 28 | Build | Bundle de producción sin code-splitting (1.55 MB / 279 KB gzip en un chunk) | Media | Carga inicial más lenta, especialmente en móvil/conexiones lentas | M |
| 29 | Lint | 170 problemas de ESLint (163 errores) | Media | Sin PropTypes reales ni limpieza de variables no usadas; deuda técnica acumulándose | M |
| 30 | Server | Manejo de errores inconsistente — algunos controllers exponen objetos `Error` crudos, `register` responde 200 en fallo | Media | Filtración menor de info interna; status codes incorrectos | S |
| 31 | Server | Sin test runner ni linter configurado en `server/` | Media | Ningún resguardo automatizado contra regresiones (agravado por #18/#19, que ya están rotos sin que nadie lo note) | M |
| 32 | Server | Rutas de "migración temporal" montadas permanentemente en producción | Baja | Deuda técnica + superficie de ataque innecesaria (cubierto por #2) | S |
| 33 | Server | `agenda.controller.backup.js` con esquema obsoleto, código muerto | Baja | Riesgo si se reconecta por error en un merge futuro | S |
| 34 | Server | Endpoint público `/api/notifications/subscriptions` expone metadata de suscripciones admin | Baja | Fuga menor de metadata (userId, dispositivo), sin auth | S |
| 35 | DB | Índices redundantes (`fecha:1` simple, `{fecha:1,hora:1}` simple) | Baja | Overhead de escritura innecesario, sin beneficio de lectura | S |
| 36 | DB | `$push: "$$ROOT"` en aggregate de duplicados carga documentos completos | Baja | Uso de memoria innecesario en rangos amplios | S |
| 37 | Client | `notifications.getAll()` en `useApi.js` apunta a un endpoint inexistente (404) | Baja | Código muerto que rompería si se llegara a usar | S |
| 38 | Client | `console.log` de depuración en producción en `EditarTurno.jsx` (ruta pública) | Baja | Expone estructura interna del turno en la consola del navegador | S |

*Esfuerzo: S = horas, M = 1-3 días, L = requiere planificación/refactor mayor.*

### Hoja de ruta sugerida (por impacto/esfuerzo)

1. **Ya (crítico, esfuerzo bajo):** rotar contraseña SSH, VAPID keys y API key de Evolution; sacar `vapid-keys-generated.txt` del historial de git; parchear el path traversal (#1); forzar contraseña de admin no trivial en el seeder.
2. **Esta semana:** unificar los dos sistemas de auth JWT en uno solo y aplicar `authenticate` a los 10 grupos de rutas hoy abiertos, empezando por WhatsApp y agenda; sacar `nombreCliente`/`numeroCliente` de terceros de `/api/agenda/landing`; agregar verificación de dueño en `EditarTurno`.
3. **Corto plazo:** `findOneAndUpdate` atómico en la reserva de turnos (#10); whitelist de campos en `createAgenda`/`updateOneAgendaById` (#11); `npm audit fix`; arreglar el `await` faltante en `Form.jsx`.
4. **Cuando haya tiempo:** resolver la desincronización de esquemas `Horario`/`Servicio` (#18/#19) — son bugs activos, no solo deuda técnica; limpiar los 7 archivos muertos del cliente; dividir `AdminDashboard.jsx`.
5. **Mejora continua:** configurar ESLint+CI para que el build falle con los 163 errores actuales; evaluar code-splitting del bundle; agregar un test runner (aunque sea smoke tests básicos) dado que hoy no hay ninguna red de seguridad automatizada.

### Artefactos generados en esta sesión
- Backup de la base de datos real: `server/db-backups/backup-OnofreDb-2026-07-17T01-35-34-929Z/` (gitignoreado).
- `server/.gitignore` actualizado para excluir `db-backups/`.
