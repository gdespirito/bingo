# Términos de las voces donadas — qué necesita revisar un abogado

El texto vive en `src/views/TermsView.vue` (versión 2) y se publica en
https://bingoo.app/terminos. Lo redactó el equipo, no un abogado, y la propia
página lo declara en una nota visible.

Este documento existe para que la consulta legal sea corta y concreta: abajo
está lo que la aplicación **realmente hace**, y después las preguntas puntuales.

## Qué hace la aplicación, en concreto

Una persona graba su voz cantando los 75 números del bingo desde el navegador.
Puede quedarse con esa grabación solo para ella —se guarda en su propio
dispositivo— o enviarla para que la use cualquiera.

Si la envía, ocurre esto:

1. Se sube un archivo ZIP con los 75 audios a un servidor privado.
2. Queda pendiente hasta que una persona del equipo la escucha y decide.
3. Si se aprueba, los 75 audios pasan a un servidor público, sin autenticación:
   cualquiera con la dirección puede descargarlos. Aparece en el selector de
   voces de todos los usuarios de la aplicación.
4. Se le avisa por correo si fue aprobada o rechazada.

**Datos personales que se guardan de quien envía:** correo electrónico,
dirección IP, fecha y hora en que aceptó los términos, y la versión del texto
vigente en ese momento. El correo se usa solo para avisar el resultado. Nada
de eso se publica.

**Qué es público:** los 75 audios y el nombre que la persona le puso a su voz.
Si escribe ahí su nombre real, ese nombre queda público.

**Retiro:** hoy se hace a mano. Se borran los audios del servidor público y la
voz deja de ofrecerse. No hay forma de recuperar las copias que ya quedaron en
la caché del navegador de otras personas.

## Preguntas

### Sobre la cesión

1. ¿La cesión de uso, tal como está redactada, es válida y suficiente en Chile
   para publicar la grabación de voz de una persona y que cualquiera la use?
   ¿Hace falta una fórmula específica?
2. La voz de una persona identificable, ¿es un dato personal o un atributo de
   la personalidad con protección propia? ¿Cambia eso lo que hay que pedirle?
3. La cesión se declara **gratuita, indefinida y no exclusiva**, limitada al uso
   dentro de la aplicación. ¿Es revocable de todas formas por ley, aunque el
   texto diga que es indefinida?
4. Si alguien pide que retiren su voz, ¿basta con dejar de ofrecerla y borrar
   los archivos del servidor, sabiendo que pueden quedar copias en cachés que
   no controlamos?

### Sobre menores de edad

5. El texto exige que quien envía la voz de un menor de 18 años sea su madre,
   padre o quien lo tenga legalmente a cargo. ¿Alcanza con esa declaración, o
   hace falta algo verificable?
6. ¿Qué responsabilidad queda si alguien miente en esa declaración?

### Sobre datos personales (ley 21.719)

7. ¿Qué base de licitud corresponde para guardar el correo y la IP:
   consentimiento, interés legítimo, otra?
8. ¿Hay que declarar un plazo de conservación? Hoy los datos se guardan
   indefinidamente junto al registro del envío.
9. ¿Falta información obligatoria que el texto no menciona? Por ejemplo, quién
   es el responsable del tratamiento —hoy no aparece ninguna persona ni empresa
   identificada—, o si hay transferencia internacional de datos: el servidor de
   correo (Resend) está fuera de Chile.
10. El texto ofrece acceder, corregir y eliminar los datos escribiendo a un
    correo. ¿Alcanza ese mecanismo, o la ley exige un procedimiento o plazo
    determinado?

### Sobre responsabilidad

11. Si alguien envía la voz de otra persona sin permiso y esa persona reclama,
    ¿qué protege a Bingoo? ¿Sirve la declaración del punto 1 del texto?
12. ¿Conviene agregar una cláusula de limitación de responsabilidad? La
    aplicación es gratuita y no tiene fines comerciales.
13. ¿Hace falta identificar a un responsable —persona natural o empresa— en la
    página, con datos de contacto?

### Sobre el resto

14. ¿Corresponde una política de privacidad aparte, o basta con que esté dentro
    de estos términos?
15. El texto fija la ley chilena y los tribunales de Santiago. ¿Es correcto
    para un servicio que puede usar alguien desde otro país?
16. Cuando el texto cambie, ¿hay que pedir que lo acepten de nuevo quienes ya
    enviaron su voz bajo la versión anterior? El sistema guarda qué versión
    aceptó cada quien, así que se puede saber.

## Lo que hay que hacer después de la revisión

- Corregir el texto en `src/views/TermsView.vue`.
- Subir `VERSION` en ese archivo **y** `BINGO_TERMS_VERSION` en el repo
  `bingo-api` al mismo número: viven en repos distintos y ningún test verifica
  que estén sincronizados.
- Reflejar los cambios en la entrada de `/terminos` de `src/seo/routes.ts`.
- Quitar la nota ámbar del final de la página, que advierte que el texto no
  tiene revisión legal.
