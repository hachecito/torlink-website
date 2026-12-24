<div align="center">

<img src="docs/logo.png" alt="torlink web" width="180" />

# torlink web

Interfaz web para [torlink](https://github.com/baairon/torlink): busca torrents, descárgalos en tu propio servidor y bájalos a tu equipo por HTTP desde el navegador.

![Astro](https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)
![WebTorrent](https://img.shields.io/badge/WebTorrent-powered-CC0000)
![License](https://img.shields.io/badge/license-MIT-green)

![Demostración: búsqueda, descarga con progreso, archivos terminados y catálogo de películas](docs/demo.gif)

</div>

## Qué hace

- Categorías: películas, series, anime, juegos, audio (música y audiolibros) y libros. Juegos reúne FitGirl y The Pirate Bay (PC, Mac y consolas).
- Explora sin escribir: bajo el título de inicio eliges **Top 100**, **Últimas 48 h** o **Recientes** y ves lo que hay en la categoría seleccionada (listas de The Pirate Bay; Anime muestra lo último de sus fuentes). Si escribes y pulsas Enter, es una búsqueda normal.
- Chip **Ocultar sin seeds**, activo por defecto, que nunca oculta las fuentes que no publican seeds (como FitGirl).
- El logo y el nombre llevan siempre al inicio y limpian la búsqueda.
- Dos servicios, a elegir arriba: **Torrents** (las fuentes de siempre) y **Catálogo** (películas, series y anime, ver abajo).
- Busca en varias fuentes a la vez y permite ordenar por seeds, tamaño, fecha, nombre o fuente, y filtrar al instante.
- Descarga en el servidor (tu PC o un VPS), con progreso en vivo, pausa, reanudación y cancelación. Si prefieres no pasar por el servidor, el botón **En mi PC** de cada resultado abre el enlace magnet en el programa de torrents de tu ordenador.
- Entrega los archivos terminados por HTTP con soporte de `Range`, así que puedes reproducirlos o descargarlos desde el navegador.
- Descarga una carpeta completa como un único `.zip` (sin comprimir, con tamaño total conocido y soporte para más de 4 GB), o un archivo suelto.
- El borrado es siempre manual, con opción de deshacer durante unos segundos.
- Un solo usuario: contraseña, cookie de sesión firmada y límite de intentos de acceso.

### Catálogo de películas, series y anime

- Explora los títulos populares o los más sembrados (de ayer, de esta semana, de este mes…), o busca por título.
- Cada ficha muestra la imagen de fondo y el logo del título, con año, duración, nota, géneros y sinopsis. Si no hay logo, sale la portada.
- Series y anime van por temporadas y capítulos, con botones para pasar al anterior o al siguiente.
- Los torrents de cada película o capítulo se filtran por calidad (4K, 1080p, 720p) e idioma, y se ordenan por seeds o tamaño. El idioma elegido se recuerda para el siguiente título.
- Los capítulos sueltos van separados de los packs. De un pack puedes descargar todo o **solo el capítulo** (en ese caso no se comparte al terminar).
- Pestaña **Subtítulos** en cada película o capítulo: los de OpenSubtitles, por idioma (español de entrada), para descargarlos en `.srt` a tu ordenador.

Las listas y las fichas vienen de Cinemeta, Kitsu y Torrent Catalogs; los torrents, de Torrentio, y los subtítulos, de OpenSubtitles. Son addons públicos de Stremio: no hace falta cuenta ni clave.

## Cómo está montado

Una imagen de Docker y tres servicios:

| Servicio | Función | Expuesto |
| --- | --- | --- |
| `web` | Interfaz Astro (SSR) y proxy autenticado | Sí, `UI_BIND:UI_PORT` |
| `api` | `torlink serve`, el motor de descargas | No (solo red interna) |
| `files` | `torlink files`, servidor de archivos en solo lectura | No (solo red interna) |

Solo `web` se publica. El puerto de torrents (`51413`, tcp y udp) se publica en `api` para tener más peers.

## Puesta en marcha

Requisitos: Docker con Compose.

```bash
cp .env.example .env
# Rellena HOST_DOWNLOAD_DIR y genera API_TOKEN, FILES_TOKEN y SESSION_SECRET:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Elige UI_PASSWORD (12 caracteres o más).

docker compose up -d --build
```

Abre `http://127.0.0.1:8787` e inicia sesión con tu contraseña.

El mismo `docker-compose.yml` sirve para tu PC y para un VPS. Solo cambia el `.env`:

| Variable | PC | VPS |
| --- | --- | --- |
| `HOST_DOWNLOAD_DIR` | carpeta local | carpeta del servidor |
| `UI_BIND` | `127.0.0.1` | IP privada, por ejemplo la de Tailscale |

Si publicas la web por HTTPS, pon `COOKIE_SECURE=1`.

Para montarlo en un VPS detrás de Tailscale, con HTTPS y todos los problemas ya resueltos, sigue la [guía paso a paso](docs/guide-llm.md) (en inglés, pensada para una persona o un agente LLM).

## Seguridad

- `.env` está en `.gitignore`. No subas nunca tus tokens ni tu contraseña.
- Los backends (`api` y `files`) exigen token y no se publican en el host.
- Los contenedores corren con `no-new-privileges` y sin capabilities.
- Las dependencias se instalan con `--ignore-scripts` y la política `minimumReleaseAge` de pnpm.
- Para acceder a un VPS sin abrirlo a internet, usa una VPN privada como Tailscale y enlaza `UI_BIND` a su IP.

## Desarrollo

```bash
pnpm install
pnpm build            # compila el CLI de torlink
cd web && pnpm install && pnpm dev
```

Cambios respecto al CLI original: se quitó la fuente BitTorrented (ahora es solo por invitación) y se eliminaron workflows de terceros que no se usan.

## Créditos y licencia

El motor de búsqueda y descarga es [torlink](https://github.com/baairon/torlink), de bairon.dev. La documentación del CLI original está en [docs/torlink-cli.md](docs/torlink-cli.md). La barra de progreso viene de [Uiverse](https://uiverse.io/rust_1966/tall-fly-13) (rust_1966) y los avisos usan [Sileo](https://github.com/hiaaryan/sileo).

Usa esta herramienta solo con contenido que tengas derecho a descargar. Licencia [MIT](LICENSE).
