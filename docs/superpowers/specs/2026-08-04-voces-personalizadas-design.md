# Voces personalizadas: guardar, compartir e importar

Fecha: 2026-08-04

## Problema

La vista `/grabar` permite grabar los 75 números con la voz propia, pero las grabaciones
viven solo en memoria: recargar la página las pierde (hoy hay un `beforeunload` que avisa).
La única salida es exportar un ZIP que después no sirve para nada — no hay forma de volver
a cargarlo en la app. Y las voces disponibles en el juego son cinco, fijas en un array de
`useBingoAudio.ts`.

Se busca que una grabación sea persistente, reutilizable por quien la hizo, y publicable
para el resto de los usuarios.

## Alcance

Tres capacidades, en orden de valor:

1. **Guardar**: lo grabado sobrevive a recargas y cierres del navegador.
2. **Importar**: un ZIP de voz se carga en la app y queda seleccionable como voz del juego.
3. **Publicar**: quien quiera puede enviar su voz para que aparezca en el selector de
   todos, previa revisión manual.

Fuera de alcance: cuentas de usuario, edición de una voz ya publicada, mezclar números de
distintas voces, y cualquier cambio al resto del juego (cartones, OCR, reconocimiento de voz).

## Arquitectura

Dos piezas desplegadas por separado.

### `bingo` — la SPA actual, sin cambio de stack

Sigue siendo Vue 3 estático servido por Nginx. Gana persistencia local (IndexedDB),
importación de ZIP y un formulario de envío. **Funciona completa sin la API**: si el
backend no responde, el juego usa las cinco voces actuales y las locales del usuario.

### `bingo-api` — Laravel nuevo, repo aparte

Repo `bingo-api`, expuesto en `api.bingoo.app`. Recibe envíos, los deja en estado
pendiente, ofrece un panel de revisión y publica los aprobados al bucket público.
Sigue el patrón de `chiledeayer` en `k8s-infra`: MariaDB del cluster, MinIO por driver
`s3` apuntando a `storage.freshwork.dev`, secretos vía Vault + ExternalSecret.

### El cambio estructural

La lista de voces deja de estar fija en el código y pasa a venir de
`GET /api/voice-packs`. El array de cinco voces actual queda como semilla de respaldo
para cuando esa llamada falle. Esto es lo que permite que una voz aprobada aparezca en
el selector de todos sin desplegar la SPA de nuevo.

## Componentes de la SPA

### `useVoiceLibrary.ts` (nuevo)

Único dueño de IndexedDB. Los blobs de audio no caben en localStorage, así que la
persistencia va en una base `bingo-voices` con un object store de clips indexado por
`(voiceId, number)` y otro de metadatos por voz (`id`, `nombre`, `origen`, `completa`).

Interfaz: guardar un clip, leer un clip, listar voces locales, borrar una voz,
importar desde ZIP, exportar a ZIP. Nadie más toca IndexedDB.

### `useAudioRecorder.ts` (modificado)

Existe **una sola voz en grabación** por navegador — el borrador, que es lo que muestra
la grilla de `/grabar`. Cada clip se escribe a `useVoiceLibrary` apenas termina y al montar
se recupera lo ya grabado. Con eso el `beforeunload` deja de tener sentido y se elimina:
ya no hay nada que perder.

El borrador se nombra al momento de usarlo en el juego o de enviarlo. Una vez completo,
es seleccionable como voz igual que cualquier otra. Las voces importadas desde ZIP son
entradas aparte y no interfieren con el borrador.

### Importación de ZIP

`<input type="file">` → JSZip → se valida que existan los 75 archivos `N.webm` con `N`
de 1 a 75. Si faltan, el error dice **cuáles** faltan. La persona elige el nombre con que
la voz aparecerá en su selector.

Una voz local solo es seleccionable si está completa. Una voz a medias que enmudece en el
número 47 arruina una partida — es peor que no tenerla.

### `useBingoAudio.ts` (modificado)

El selector muestra las voces remotas y las locales juntas, distinguidas visualmente.
`getAudioUrl` resuelve a URL del bucket para las remotas y a object URL para las locales.
La lista remota se pide a `GET /api/voice-packs` y se cachea; ante cualquier fallo se usa
el array de cinco voces actual.

### Formulario de envío en `RecordView`

Habilitado solo con las 75 grabaciones listas. Pide nombre de la voz, email y aceptación
de los términos. Envía el ZIP a la API y muestra el estado "en revisión".

## Componentes de Laravel

### `POST /api/voice-packs`

Multipart: `name`, `email`, `zip`, `terms_version`. Valida que el ZIP contenga exactamente
los 75 `N.webm`, con mime y tamaño máximo por archivo y total. Guarda el ZIP crudo en
`bingo-submissions/<uuid>.zip` y crea la fila con `status=pending`.

Se sube el ZIP entero y no 75 requests sueltos: es una sola transacción, más fácil de
validar y de reintentar.

Rate limit por IP: 3 envíos por hora.

### `GET /api/voice-packs`

Devuelve solo las aprobadas: `id`, `slug`, `name`, `base_url`. Cacheado. **El email nunca
sale por esta respuesta** — al selector solo llega el nombre de la voz.

### Panel `/admin`

Página Blade detrás de una contraseña de entorno. Lista los pendientes, permite escuchar
los 75 clips y aprobar o rechazar. Al aprobar, un job descomprime el ZIP y escribe los
archivos a `bingo/<slug>/N.webm` en el bucket público; el `slug` se deriva del nombre.
Aprobar y rechazar disparan un correo vía Resend, el mismo proveedor que usa
`laminas-mundial`.

### Datos

Tabla `voice_packs`: `id`, `slug`, `name`, `email`, `status` (`pending` / `approved` /
`rejected`), `submission_path`, `terms_version`, `terms_accepted_at`, `ip`,
`reviewed_at`, `rejection_reason`, timestamps.

## Términos y condiciones

Checkbox obligatorio en el envío, con el texto en una página `/terminos` de la SPA. La
persona declara ser la autora de la grabación y cede su uso en la aplicación de forma
gratuita, indefinida y para cualquier usuario, renunciando a reclamar derechos sobre ella.
El texto indica también que el correo se usa únicamente para informar el resultado de la
revisión y no se publica.

La constancia se guarda con `terms_version`, `terms_accepted_at` e IP. El versionado existe
para que un cambio futuro del texto no invalide las aceptaciones previas y para saber bajo
qué versión aceptó cada persona.

**El texto legal se entrega como borrador y requiere revisión de un abogado antes de
publicarse**, en particular por la cesión de derechos y por el tratamiento del correo como
dato personal.

## Manejo de errores

| Situación | Comportamiento |
|---|---|
| Cuota de IndexedDB agotada | Aviso claro y ofrecer exportar ZIP para no perder lo grabado |
| Envío fallido | Reintento; el ZIP siempre se puede descargar como respaldo |
| ZIP importado incompleto | Error que enumera los números faltantes |
| `GET /api/voice-packs` falla | Se usan las cinco voces fijas; el juego no se queda mudo |
| Clip local ausente al reproducir | No ocurre: una voz incompleta no es seleccionable |

El principio: nadie pierde una hora de grabación por un error de red o de servidor.

## Pruebas

**SPA (vitest)**: ciclo guardar/leer/borrar sobre `fake-indexeddb`; validación del ZIP
importado, incluyendo el caso de números faltantes; merge de voces remotas y locales;
fallback cuando la API falla.

**Laravel (Pest)**: validación del envío (ZIP incompleto, mime inválido, tamaño excedido);
rate limit por IP; flujo de aprobación contra un disco S3 falso, verificando los 75
archivos publicados; que `GET` liste solo aprobadas y nunca exponga el email.

## Despliegue

Repo `bingo-api` con su propio Dockerfile y workflow de GitHub Actions hacia
`registry.freshwork.dev`, igual que `bingo`. Manifiesto nuevo en
`k8s-infra/clusters/lab/apps/bingo-api.yaml`: namespace, pull secret sellado,
ExternalSecret desde Vault (`APP_KEY`, credenciales de MinIO, `RESEND_API_KEY`,
contraseña del panel), Deployment, Service e Ingress para `api.bingoo.app`.
Base `bingo` en el cluster MariaDB existente.

La SPA recibe la URL de la API por variable de entorno de Vite.

## Orden de implementación

Cada etapa entrega valor por sí sola:

1. **Persistencia local** — IndexedDB en `useVoiceLibrary` + `useAudioRecorder`. Resuelve
   la pérdida de grabaciones, que es el problema más grave, sin tocar backend.
2. **Importar y usar** — importación de ZIP y voces locales en el selector. Completa el
   ciclo de uso propio; la app sigue sin backend.
3. **API y envío** — Laravel, endpoints, panel de revisión, correos, despliegue, y el
   cambio de `useBingoAudio` a lista remota con fallback.
