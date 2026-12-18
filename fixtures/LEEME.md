# Fixtures / Material de prueba

## `sintetico.mp4`

Clip generado con `generar-sintetico.ts` (sin persona): 720x1280, 30 fps, 37,667 s, con voz sintética. `sintetico.json` trae sus segmentos reales y `sintetico.transcript.json` lo que oye whisper `small`.

## `persona.mp4`

4 s de _Tears of Steel_, dos personas en un puente, 1280x720, unos 1,2 MB. Sirve para probar los motions detrás de la persona: el clip sintético no tiene a nadie y el modelo no encuentra nada en él.

- Obra: _Tears of Steel_, (CC) Blender Foundation | mango.blender.org
- Licencia: Creative Commons Atribución 3.0 (CC BY 3.0), https://creativecommons.org/licenses/by/3.0/
- Cambios: se recortó un tramo de 4 s y se escaló a 1280x720. Hecho con:

```
ffmpeg -ss 27 -t 4 -i https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov -vf "crop=950:534,scale=1280:720" -c:v libx264 -crf 20 -c:a aac -b:a 96k persona.mp4
```

## `imagen.png`

Barras de color de 480x270 generadas con FFmpeg, para probar las imágenes del proyecto:

```
ffmpeg -f lavfi -i "smptebars=s=480x270" -frames:v 1 imagen.png
```

---

_Tears of Steel_ clip, (CC) Blender Foundation | mango.blender.org, CC BY 3.0, cropped and scaled; command above. `imagen.png` is generated with FFmpeg.
