# motions-imagen

A user uploads PNG, JPEG or WebP images to the project and shows one as a card or full screen, with the camera shrunk to a box in a corner.

## Sub-features

- `motions-imagen-subir` uploads an image and refuses a file that is not one, with the reason.
- `motions-imagen-tarjeta` shows the image as a card in a zone.
- `motions-imagen-completa` covers the picture with the image and puts the camera in a box.
- `motions-imagen-persistencia` keeps the images after a reload and warns when one is gone.

## How to get to it (user POV)

- Open the tab `Motions`. Under `Imágenes del proyecto`, `Subir imagen`. Then choose `Imagen` under `Tipo de motion` and `Agregar motion`.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported, `Idioma` set to `Español`, and the tab `Motions` open. The image is `fixtures/imagen.png` (colour bars, 480x270, generated).

- **Refused file.** The upload button opens the file dialog: answer it with `browser_file_upload` and the absolute path of `package.json`. An alert says `El archivo no es una imagen PNG, JPEG o WebP. Elige otra.` and no thumbnail appears. The console shows one expected `415`.
- **Upload.** Answer with `fixtures/imagen.png`: a thumbnail named `Imagen 1` appears under `Imágenes del proyecto` and `Imagen` can be added (it is disabled with `Sube una imagen al proyecto para agregar este tipo.` before that). A file over 10 MB is refused with `La imagen pesa más de 10 MB. Elige una más ligera.` (an SVG, even one named `.png`, is refused as not an image).
- **Card.** Seek to 3 (see [motions](./motions.md)) and `Agregar motion`: seek to 4 and the bars show as a framed card with the accent border. `Zona` moves it.
- **Full screen.** Choose `Pantalla completa` under `Capa`: the picture is covered by the image on a dark background and the clip shrinks to a rounded box with the accent border in a corner, still playing (the big time digits keep counting inside the box). `Esquina de la cámara` has four buttons; pressing `Arriba a la izquierda` moves the box there. The audio goes on.
- **Reload.** `location.reload()`: the thumbnail, the motion and its look are still there.
- **Delete from the panel.** `Borrar imagen: Imagen 1` removes the thumbnail and the file (no error), and the preview stops drawing that image at once, without a reload (uploading reloads it too). If the delete fails the panel shows the reason.
- **Deleted image.** Press `Borrar imagen: Imagen 1`: the motion is no longer drawn and its panel says `La imagen de este motion ya no existe: no se dibuja. Elige otra.`; the motion itself stays in the list.
- **Stored.** The file is `<project>/images/<id>.png`; the motion keeps the id in `fields.image` and, for the box, `fields.corner`.

## Gotchas

- The file input is hidden: use `browser_file_upload` after pressing the button, as with importing a video.
- Images belong to the project: another video of the same project sees the same thumbnails.
- The agent never proposes images.
