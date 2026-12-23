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
| YouTube | Todo lo que se deje ver fuera de su web | Los suyos | No: Onda sigue con lo que sí pueda |

**YouTube** suena siempre en su reproductor oficial, a la vista y con sus anuncios, porque así lo piden sus normas. Puede ir en grande o en pequeño sobre la barra de abajo (200 × 200, lo mínimo que permiten, y sin nada encima) mientras se usa el resto de la app. Al salir de Onda o apagar la pantalla se para, y Onda sigue sola con la misma canción si está en tus MP3 o en Audius (solo cuentas verificadas), o con la siguiente de la cola que pueda sonar. Para lo que solo está en YouTube, ⋯ → Oírla con la pantalla apagada la abre en Spotify o YouTube Music. No hace falta cuenta: pega un enlace, o busca el vídeo en YouTube y toca Compartir → Onda. En la web queda la opción de usar una clave de API (Ajustes → YouTube → Avanzado). Si hay canciones en las fuentes libres, YouTube se queda en un botón para no gastar búsquedas.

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

Al buscar a alguien conocido, **Traer su música** crea su perfil con todas sus plataformas y sus canciones. Para los demás: Crear → Artista. La app Android abre cada plataforma con el nombre ya buscado y basta con tocar su perfil; con el primero suelen salir los demás, porque [Wikidata](https://www.wikidata.org) y [MusicBrainz](https://musicbrainz.org) saben de quién es. En un navegador hay que pegar los enlaces.

- **Sus canciones de YouTube Music**: al tocar una en su página, la dirección lleva la lista con todas (`OLAK5uy_…`), también las de artistas pequeños y las colaboraciones. **Traer todas sus canciones** abre esa página; Onda se queda con la dirección y el resto lo da el reproductor de YouTube. A veces esa página solo enseña discos: cada uno se suma y Onda avisa de que puede haber más.
- **Su canal de YouTube**: los vídeos los da el propio reproductor de YouTube, hasta 200 por lista, primero los más vistos. Un @nombre no dice qué canal es, salvo que esté en Wikidata. Todo se relee cada mes.
- **Audius**: todas sus canciones.
- **El resto de su catálogo**: los nombres salen de MusicBrainz, también los de sus colaboraciones. La primera vez se elige el vídeo y queda guardado. MusicBrainz se satura a menudo: se trae por tandas y, si se corta, sigue otro día.
- **Spotify, SoundCloud y las demás** prohíben mezclar su música con la de otros servicios: son botones que abren su perfil.

## Elegir en otras webs

`native.openPanel` abre en la app Android una web por encima de Onda, sin modificarla ni leerla. Solo mira a qué dirección se va y, si encaja con lo que se busca (`PROFILE` en `js/core/links.js`), se queda con ella. No carga otras webs ni pantallas de contraseña.

## Entrar con Google

Está desactivado (`REGISTERED` en `js/core/account.js`) porque la app no está registrada en Google. Para traer listas basta con pegar su enlace.

La app no lleva claves: Google la reconoce por su nombre (`io.github.saveng808cmd.onda`) y su firma. Quien publique su propia copia tiene que registrar la suya en Google Cloud, con un cliente OAuth de tipo Android y la YouTube Data API v3 activada. El permiso es `youtube.readonly`. Qué se hace con los datos: [privacidad](https://saveng808-cmd.github.io/onda/privacidad.html).

## Pruebas

Con el servidor en marcha: `/tests/index.html` (lógica) y `/tests/sin-conexion.html` (que `sw.js` guarda todos los archivos).
