<script setup lang="ts">
/**
 * Términos que acepta quien dona su voz para que la use cualquier persona
 * que juegue con Bingoo. La metadata SEO de esta ruta vive en
 * `src/seo/routes.ts`; `App.vue` la aplica a través de `useRouteSeo`, así que
 * esta vista no toca el `<head>` directamente.
 *
 * VERSION tiene que coincidir con `bingo.terms_version` del repo bingo-api:
 * la API guarda esa versión junto a cada envío para dejar constancia de bajo
 * qué texto se aceptó. Si acá sube a 3 y allá sigue en 2, las constancias
 * quedan apuntando al texto equivocado.
 */
const VERSION = 2
const VIGENTE_DESDE = '7 de agosto de 2026'
const CONTACTO = 'hola@bingoo.app'
</script>

<template>
  <div class="mx-auto max-w-[700px] text-slate-300">
    <header class="mb-6">
      <h1 class="text-xl font-bold text-slate-100">Términos de uso de las voces donadas</h1>
      <p class="mt-2 text-sm text-slate-500">
        Versión {{ VERSION }}, vigente desde el {{ VIGENTE_DESDE }}.
      </p>
    </header>

    <div class="flex flex-col gap-6 text-sm leading-relaxed">
      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">1. Qué significa enviar tu voz</h2>
        <p>
          Al grabar y enviar tus audios para que formen parte de Bingoo, declaras que la voz es
          tuya, que grabaste tú misma o tú mismo cada número y que tienes derecho a compartirla.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">2. No envíes la voz de otra persona</h2>
        <p>
          Solo puedes enviar tu propia voz. Si la grabación es de otra persona -tu pareja, una
          amiga, tu mamá- necesitas que esa persona lea estos términos y acepte que su voz se
          publique.
        </p>
        <p class="mt-2">
          Si la voz es de un niño, una niña o cualquier persona menor de 18 años, quien envía
          tiene que ser su madre, padre o quien lo tenga legalmente a cargo, y con eso está
          autorizando la publicación. Si no es así, no envíes esa grabación.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">3. Cesión de uso</h2>
        <p>
          Cedes el uso de tu grabación a Bingoo de forma <strong>gratuita</strong> e
          <strong>indefinida</strong>, para que la use cualquier persona que juegue con la
          aplicación, sin límite de tiempo ni de cantidad de partidas. No recibes pago por esto y,
          una vez publicada, no puedes reclamar derechos económicos sobre su uso dentro de Bingoo.
        </p>
        <p class="mt-2">
          <strong>La grabación sigue siendo tuya.</strong> Esta cesión no es exclusiva y solo
          cubre el uso dentro de Bingoo: puedes usar esos mismos audios donde quieras, dárselos a
          quien quieras, o publicarlos en otra parte. Bingoo tampoco puede venderlos ni cederlos a
          un tercero para un uso distinto de hacer sonar los números en el juego.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">4. El nombre de tu voz queda visible</h2>
        <p>
          Al enviarla, le pusiste un nombre a tu voz: ese es el nombre que se publica, no tu
          nombre propio. Aparece junto a la voz para que cualquier persona que la elija en el
          tablero sepa cuál es. Si pones ahí tu nombre real, ese nombre queda público.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">5. Qué datos guardamos y para qué</h2>
        <p>Al enviar una voz se guardan tres cosas además de los audios:</p>
        <ul class="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Tu <strong>correo</strong>, únicamente para avisarte si tu grabación fue aprobada o
            rechazada. No se publica junto a la voz ni se comparte con nadie.
          </li>
          <li>
            La <strong>dirección IP</strong> desde la que enviaste y la fecha y hora en que
            aceptaste estos términos, como constancia de que los aceptaste y para frenar envíos
            abusivos.
          </li>
          <li>
            La <strong>versión de estos términos</strong> que estaba vigente al momento de
            enviarlos, para saber qué fue exactamente lo que aceptaste.
          </li>
        </ul>
        <p class="mt-2">
          Puedes pedirnos en cualquier momento acceder a esos datos, corregirlos o eliminarlos,
          escribiendo a
          <a :href="`mailto:${CONTACTO}`" class="font-semibold text-slate-100 underline">{{ CONTACTO }}</a>.
          Eliminar tus datos es independiente de retirar tu voz: puedes pedir una cosa, la otra, o
          las dos.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">6. Revisión y retiro por parte de Bingoo</h2>
        <p>
          Bingoo puede rechazar una voz antes de publicarla, o retirar una voz ya publicada, en
          cualquier momento y sin necesidad de dar una explicación.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">7. Pedir que se retire una voz publicada</h2>
        <p>
          Si ya enviaste tu voz y quieres que se retire de Bingoo, escribe a
          <a :href="`mailto:${CONTACTO}`" class="font-semibold text-slate-100 underline">{{ CONTACTO }}</a>
          indicando el nombre con el que se publicó. No necesitas dar explicaciones.
        </p>
        <p class="mt-2">
          Conviene que sepas qué puede y qué no puede hacer un retiro: la voz deja de ofrecerse en
          el selector y sus audios se borran del servidor, así que nadie más puede empezar a
          usarla. Pero los navegadores de quienes ya la escucharon pueden conservar una copia en
          su caché por un tiempo, y eso no lo controlamos. Retirar una voz no borra las copias que
          ya bajaron a los dispositivos de otras personas.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">8. Ley aplicable</h2>
        <p>
          Estos términos se rigen por la ley chilena. Cualquier desacuerdo se ve en los tribunales
          de Santiago de Chile.
        </p>
      </section>
    </div>

    <p class="mt-10 rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-3 text-xs text-amber-300">
      Este texto es un borrador redactado por el equipo de Bingoo y todavía no lo ha revisado un
      abogado. Puede cambiar antes de tener valor legal definitivo.
    </p>
  </div>
</template>
