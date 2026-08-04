# Brand assets

`icon-master.png` (1024×1024) es la fuente de la que salen todos los iconos en `public/`.
Fue generado con Nano Banana Pro (`gemini-3-pro-image`, Gemini API) con este prompt:

> A flat vector favicon for a bingo app called "Bingoo". Design: the background is a 2x2 grid
> of four large flat color blocks filling the whole square canvas edge to edge: top-left red
> #e74c3c, top-right orange #f39c12, bottom-left green #2ecc71, bottom-right blue #3498db, with
> thin deep navy #0f172a gutters between them. Centered on top of that grid sits ONE big solid
> white bingo ball, a perfect circle covering about 62% of the icon width, with a thick deep navy
> #0f172a ring around its edge to separate it from the colors, and the letter "B" in a very heavy
> geometric sans-serif colored deep navy #0f172a inside it. Style: modern flat design, extremely
> bold, maximum contrast, no gradients, no shadows, no text besides the single letter B. Must
> remain instantly recognizable at 16x16 pixels: huge shapes, no fine detail.

Los colores son los mismos de las columnas BINGO definidas en `src/style.css`
(B rojo, I naranjo, N verde, G azul) sobre el fondo `--color-slate-950` de la app.

## Regenerar los iconos

Requiere ImageMagick (`brew install imagemagick`):

```sh
magick brand/icon-master.png -filter Lanczos -resize 512x512 -strip PNG32:public/icon-512.png
magick brand/icon-master.png -filter Lanczos -resize 192x192 -strip PNG32:public/icon-192.png
magick brand/icon-master.png -filter Lanczos -resize 180x180 -strip PNG32:public/apple-touch-icon.png
magick brand/icon-master.png -filter Lanczos -define icon:auto-resize=48,32,16 -strip public/favicon.ico
```
