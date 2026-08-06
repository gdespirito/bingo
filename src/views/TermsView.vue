<script setup lang="ts">
/**
 * Términos que acepta quien dona su voz para que la use cualquier persona
 * que juegue con Bingoo. La metadata SEO de esta ruta vive en
 * `src/seo/routes.ts`; `App.vue` la aplica a través de `useRouteSeo`, así que
 * esta vista no toca el `<head>` directamente.
 */
const VERSION = 1
const VIGENTE_DESDE = '5 de agosto de 2026'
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
        <h2 class="mb-2 text-base font-semibold text-slate-100">2. Cesión de uso</h2>
        <p>
          Cedes el uso de tu grabación a Bingoo de forma <strong>gratuita</strong> e
          <strong>indefinida</strong>, para que la use cualquier persona que juegue con la
          aplicación, sin límite de tiempo ni de cantidad de partidas. No recibes pago por esto y,
          una vez publicada, no puedes reclamar derechos económicos sobre su uso dentro de Bingoo.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">3. El nombre de tu voz queda visible</h2>
        <p>
          Al enviarla, le pusiste un nombre a tu voz: ese es el nombre que se publica, no tu
          nombre propio. Aparece junto a la voz para que cualquier persona que la elija en el
          tablero sepa cuál es.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">4. Para qué se usa tu correo</h2>
        <p>
          El <strong>correo</strong> que dejas al enviar tu voz se usa únicamente para avisarte si
          tu grabación fue aprobada o rechazada. No se publica junto a la voz ni se comparte con
          nadie.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">5. Revisión y retiro por parte de Bingoo</h2>
        <p>
          Bingoo puede rechazar una voz antes de publicarla, o retirar una voz ya publicada, en
          cualquier momento y sin necesidad de dar una explicación.
        </p>
      </section>

      <section>
        <h2 class="mb-2 text-base font-semibold text-slate-100">6. Pedir que se retire una voz publicada</h2>
        <p>
          Si ya enviaste tu voz y quieres que se retire de Bingoo, escribe a
          <a :href="`mailto:${CONTACTO}`" class="font-semibold text-slate-100 underline">{{ CONTACTO }}</a>
          indicando el nombre con el que se publicó.
        </p>
      </section>
    </div>

    <p class="mt-10 rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-3 text-xs text-amber-300">
      Este texto es un borrador redactado por el equipo de Bingoo y todavía no lo ha revisado un
      abogado. Puede cambiar antes de tener valor legal definitivo.
    </p>
  </div>
</template>
