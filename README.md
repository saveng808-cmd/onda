# Onda

Reproductor de música para el móvil. Junta en un solo buscador música libre, radios, tus MP3 y YouTube. Es una web app: se instala en Android y iPhone sin pasar por ninguna tienda.

## Abrirla en el PC

Doble clic en `abrir-onda.cmd`. No hay que instalar nada. Se abre en http://localhost:4173.

## Ponerla en el móvil

Para instalarla hace falta que esté publicada en una dirección **https** (GitHub Pages, por ejemplo). Es una carpeta de archivos estáticos, no necesita servidor propio. Después:

- **Android (Chrome):** menú ⋮ → Añadir a pantalla de inicio → Instalar.
- **iPhone (Safari):** Compartir → Añadir a pantalla de inicio.

## De dónde sale la música

| Fuente | Qué hay | Anuncios | Pantalla apagada |
|---|---|---|---|
| Audius | Canciones completas subidas por sus artistas | No | Sí |
| Internet Archive | Conciertos (`etree`) y sellos de internet (`netlabels`) | No | Sí |
| Radio Browser | Emisoras de todo el mundo | Los de cada emisora | Sí |
| Mis MP3 | Lo que añadas tú, guardado en el móvil | No | Sí, y sin conexión |
| YouTube | Todo lo que se deje ver fuera de su web | Los suyos | No |

**YouTube** suena siempre en su reproductor oficial, a la vista y con sus anuncios, porque así lo piden sus normas. Pegar un enlace en el buscador funciona sin más; para buscar hace falta una clave gratuita de Google (Ajustes → YouTube). Si hay canciones en las fuentes libres, YouTube se queda en un botón para no gastar búsquedas.

Spotify y SoundCloud no permiten mezclarse con otras fuentes: Onda solo abre su búsqueda en su app.

## Tus datos

Favoritas, listas, historial, ajustes y MP3 se guardan en el propio dispositivo. Ajustes → Copia de seguridad los pasa a otro móvil, sin los MP3 ni la clave de YouTube.

## Cómo está hecha

JavaScript sin dependencias ni compilación.

- `js/core/`: cola, reproductor, biblioteca, etiquetas MP3 y envoltorio de YouTube.
- `js/sources/`: una fuente por archivo. Todas devuelven canciones con la misma forma (`cleanTrack` en `store.js`).
- `js/ui/`: pantallas y reproductor.
- `sw.js`: guarda la app para abrirla sin conexión. **Si añades un archivo a `js/`, ponlo en su lista.**
- `icons/dibujar.ps1`: vuelve a dibujar los iconos.

Pruebas, con el servidor en marcha: `/tests/index.html` (lógica) y `/tests/sin-conexion.html` (que `sw.js` guarda todos los archivos).
