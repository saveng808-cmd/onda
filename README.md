# Onda

Reproductor de música para el móvil. Junta en un solo buscador música libre, radios, tus MP3 y YouTube.

- **Android:** [descargar la app (APK)](https://github.com/saveng808-cmd/onda/releases/latest/download/onda.apk). Sigue sonando con la pantalla apagada y se maneja desde la pantalla de bloqueo.
- **iPhone y PC:** https://saveng808-cmd.github.io/onda/

## Abrirla en el PC

Doble clic en `abrir-onda.cmd`. No hay que instalar nada. Se abre en http://localhost:4173.

## Ponerla en el móvil

- **Android:** descarga la APK, ábrela y acepta instalar aplicaciones de origen desconocido. Si el móvil corta la música al rato, quita la restricción de batería de Onda (Ajustes → Aplicaciones → Onda → Batería → Sin restricciones).
- **iPhone (Safari):** abre la web, Compartir → Añadir a pantalla de inicio.

La APK carga la web publicada, así que los cambios de la web llegan solos. Solo hay que instalar otra APK si cambia la parte de Android, y la propia app avisa.

## De dónde sale la música

| Fuente | Qué hay | Anuncios | Pantalla apagada |
|---|---|---|---|
| Audius | Canciones completas subidas por sus artistas | No | Sí |
| Internet Archive | Conciertos (`etree`) y sellos de internet (`netlabels`) | No | Sí |
| Radio Browser | Emisoras de todo el mundo | Los de cada emisora | Sí |
| Mis MP3 | Lo que añadas tú, guardado en el móvil | No | Sí, y sin conexión |
| YouTube | Todo lo que se deje ver fuera de su web | Los suyos | No |

**YouTube** suena siempre en su reproductor oficial, a la vista y con sus anuncios, porque así lo piden sus normas. No hace falta cuenta: pega un enlace, o busca el vídeo en YouTube y toca Compartir → Onda. En la web queda la opción de usar una clave de API (Ajustes → YouTube → Avanzado). Si hay canciones en las fuentes libres, YouTube se queda en un botón para no gastar búsquedas.

Spotify y SoundCloud no permiten mezclarse con otras fuentes: Onda solo abre su búsqueda en su app.

## Traer tus listas

Biblioteca → + → Importar.

- **YouTube y YouTube Music:** pega el enlace de una lista pública u oculta, tuya o de otra persona. En Android también vale Compartir → Onda desde YouTube. Así se leen hasta 200 vídeos por lista. Al entrar con Google salen también tus listas privadas, sin límite.
- **Spotify:** pide tus datos en la privacidad de tu cuenta y elige el ZIP. Trae las listas creadas y las guardadas. También se admite un CSV (Exportify, TuneMyMusic, Soundiiz) o texto con una canción por línea. Sus normas no permiten usar su API en una app que reproduce otros servicios, así que Onda no lee enlaces de Spotify.

De una lista de Spotify solo llegan los nombres. Cada canción se busca en tus MP3, en Audius (solo cuentas verificadas) y, al ponerla, en YouTube. Si la versión no es la buena: ⋯ → Elegir otra versión. YouTube permite 100 búsquedas al día, entre todos los que usan la misma app; lo encontrado no se vuelve a buscar.

## Tus datos

Canciones, listas, discos, artistas, historial, ajustes y MP3 se guardan en el propio dispositivo. Ajustes → Copia de seguridad los pasa a otro móvil, sin los MP3 ni la clave de YouTube.

## Cómo está hecha

JavaScript sin dependencias ni compilación.

- `js/core/`: cola, reproductor, biblioteca, etiquetas MP3 y envoltorio de YouTube.
- `js/sources/`: una fuente por archivo. Todas devuelven canciones con la misma forma (`cleanTrack` en `store.js`).
- `js/ui/`: pantallas y reproductor. `ad.js` es el único anuncio, el de saven.es. El color de cada pantalla sale de la carátula (`color.js`).
- `js/core/native.js`: puente con la app Android. `js/core/account.js`: la cuenta de Google.
- `android/`: la app Android. Su única librería es la de Google para entrar con la cuenta. La compila, la prueba y la publica `.github/workflows/android.yml` cada vez que cambia esa carpeta.
- `sw.js`: guarda la app para abrirla sin conexión. **Si añades un archivo a `js/`, ponlo en su lista.**
- `icons/dibujar.ps1`: vuelve a dibujar los iconos.

## Perfiles de artistas

Crear → Artista junta en una página lo que un artista tiene en cada plataforma. Se pegan sus enlaces a mano o se traen de golpe de [Wikidata](https://www.wikidata.org) y [MusicBrainz](https://musicbrainz.org). Lo de YouTube y Audius se escucha en Onda. Spotify y SoundCloud prohíben mezclar su música con la de otros servicios, así que se quedan en botones que abren su perfil.

Los vídeos de un canal los da el propio reproductor de YouTube a partir del canal: hasta 200, primero los más vistos. Con un enlace `@nombre` hay que averiguar antes el canal, y eso solo se puede si está en Wikidata. Los enlaces de YouTube Music ya lo llevan.

## Buscar en YouTube

La app Android abre los resultados en la propia web de YouTube, sin modificarla ni leerla. Al tocar un vídeo, Onda lo pone en el reproductor oficial. En un navegador normal hay que pegar el enlace.

## Entrar con Google

Está desactivado (`REGISTERED` en `js/core/account.js`) porque la app no está registrada en Google. Para traer listas basta con pegar su enlace.

La app no lleva claves: Google la reconoce por su nombre (`io.github.saveng808cmd.onda`) y su firma. Quien publique su propia copia tiene que registrar la suya en Google Cloud, con un cliente OAuth de tipo Android y la YouTube Data API v3 activada. El permiso es `youtube.readonly`. Qué se hace con los datos: [privacidad](https://saveng808-cmd.github.io/onda/privacidad.html).

## Pruebas

Con el servidor en marcha: `/tests/index.html` (lógica) y `/tests/sin-conexion.html` (que `sw.js` guarda todos los archivos).
