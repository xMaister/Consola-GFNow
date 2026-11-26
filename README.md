# Consola para GeForce NOW

Un menú a pantalla completa, con pinta de consola, para lanzar tus juegos de GeForce NOW en Windows con el mando. Por detrás usa la app oficial de GeForce NOW tal cual: no la modifica, solo abre sus accesos directos y mira la pantalla.

Ahora mismo están hechas la **Fase 1** (lanzador) y la **Fase 2** (pantalla de carga propia).

---

## Qué necesitas

| Qué | Para qué | Dónde |
|---|---|---|
| **Windows 10 versión 2004 o posterior** | Que la pantalla de carga sea invisible para el detector | Pulsa `Win + R`, escribe `winver` y Enter. Tiene que poner «Versión 2004» o un número mayor (20H2, 21H2, 22H2…). |
| **Node.js (versión LTS)** | La interfaz (Electron) | <https://nodejs.org> → botón LTS → instalar con las opciones por defecto |
| **Python 3.12 o 3.13** | El detector de la pantalla de carga | <https://www.python.org/downloads/> → al instalar, **marca «Add python.exe to PATH»** |
| App de **GeForce NOW** para Windows | Jugar | La que ya usas |

Nada de esto cambia ajustes de Windows.

## Instalar

1. Descarga o clona esta carpeta donde quieras (por ejemplo `C:\Consola-GFNow`).
2. Doble clic en **`instalar.bat`**. Tarda unos minutos: descarga Electron, crea un entorno de Python *dentro de la carpeta* y prepara `config\claves.json`.
3. Al final te pregunta si quieres un acceso directo «Consola» en el escritorio.

## Arrancar

- Doble clic en **`arrancar.bat`** (o en el acceso directo «Consola» del escritorio).
- Para probar en una ventana normal: **`arrancar-en-ventana.bat`**. `F11` cambia entre ventana y pantalla completa.

## Cómo se maneja

| | Mando (Xbox Elite) | Teclado | Ratón |
|---|---|---|---|
| Moverse | Cruceta o stick izquierdo | Flechas | Pasar por encima / rueda |
| Entrar / elegir | **A** | Enter o Espacio | Clic |
| Volver | **B** | Esc o Retroceso | Botón «‹ Volver» de arriba, clic derecho o botón lateral «atrás» del ratón |
| Ajustes y sistema | **≡** (Menú) o ⧉ (Vista) | `M` o `F1` | Engranaje de arriba |
| Favorito | **Y** | `F` | Corazón en la ficha |
| Cerrar un menú o ventana | **B** | Esc | Clic fuera de él |
| Saltar 5 juegos | **LB / RB** | Re Pág / Av Pág | — |
| Borrar letra (teclado en pantalla) | **X** | Retroceso | — |

Puedes mezclarlos cuando quieras: la consola se da cuenta de qué estás usando y la ayuda de abajo cambia sola (botones del mando, teclas o clics). Al usar el mando o el teclado el puntero se esconde, y reaparece en cuanto mueves el ratón.

Secciones del inicio: **Recientes** (carátulas grandes), **Favoritos** (formato apaisado) y **Todos los juegos**. Con **A** se abre la ficha: fondo grande, logo, descripción, género, año, **Jugar**, ♥ (favorito) y ••• (corregir datos).

En **Ajustes** (botón ≡) tienes además: sonidos de navegación, activar o desactivar la pantalla de carga, tiempo máximo de carga, «Ver la pantalla de carga», «Comprobar el detector», buscar juegos nuevos, actualizar carátulas, abrir carpetas, **Salir al escritorio** y **Apagar el PC** (pide confirmación).

> Mientras juegas, el mando es solo para el juego: la consola únicamente escucha el mando cuando está delante.

## Añadir juegos

1. En la app de GeForce NOW, abre la ficha del juego y, en su menú de opciones, elige **crear acceso directo en el escritorio**.
2. Mueve ese acceso directo del escritorio a la carpeta **`accesos`** de este proyecto (en la consola: Ajustes → «Abrir la carpeta de accesos directos»).
3. La consola lo detecta sola, aunque esté abierta, y busca la carátula, el fondo, el logo y la descripción.

El **nombre del archivo** es el nombre que verás y el que se usa para buscar los datos: si quieres otro nombre, renombra el acceso directo.

**Qué hay dentro de esos accesos directos.** Son archivos `.lnk` que apuntan a `GeForceNOW.exe` con un argumento del estilo `--url-route="#?cmsId=…&launchSource=External&shortName=…"`. El `cmsId` es el número del juego dentro de GeForce NOW. La consola los abre exactamente igual que si les hicieras doble clic. Cada vez que busca juegos deja un informe en `datos\registros\accesos-analizados.txt` con lo que ha encontrado en cada uno.

¿Quieres otra carpeta? Cambia `carpetaAccesos` en `config\config.json`.

## Carátulas y datos

Se buscan solos al importar un juego y se guardan en `datos\cache`, así no hace falta internet cada vez.

| Fuente | Qué aporta | ¿Clave? |
|---|---|---|
| **Tienda de Steam** | Carátula vertical, imagen de fondo, logo, imagen apaisada, descripción en español, géneros y año | No |
| **SteamGridDB** | Carátulas, fondos y logos de la comunidad; sirve también para juegos que no están en Steam | Sí, gratis |
| **IGDB** | Descripción, géneros y año de cualquier juego (en inglés); útil para juegos que no están en Steam | Sí, gratis |
| **Tu carpeta `imagenes`** | Lo que tú quieras | No |

**Sin ninguna clave ya funciona** con todo lo que esté en Steam. Las claves solo hacen falta para juegos que no están en Steam (por ejemplo Fortnite).

### Conseguir las claves (opcional)

**SteamGridDB**
1. Entra en <https://www.steamgriddb.com> e inicia sesión con tu cuenta de Steam.
2. Ve a tu perfil → *Preferences* → *API* → **Generate API Key**.
3. Pega la clave en `config\claves.json`, en `"steamgriddb"`.

**IGDB (con una cuenta de Twitch)**
1. Crea una cuenta en <https://www.twitch.tv> y activa la verificación en dos pasos (Twitch la exige para registrar aplicaciones).
2. Entra en <https://dev.twitch.tv/console> → **Register Your Application**.
   - Name: el que quieras (por ejemplo `consola-personal`).
   - OAuth Redirect URLs: `http://localhost`
   - Category: *Application Integration*. Client Type: *Confidential*.
3. Abre la aplicación creada: copia el **Client ID** y pulsa **New Secret** para obtener el **Client Secret**.
4. Pégalos en `config\claves.json`, en `"igdbClientId"` e `"igdbClientSecret"`.

`config\claves.json` está en `.gitignore`: **nunca se sube a git**. Después de cambiar las claves, en la consola: Ajustes → «Actualizar carátulas y datos».

### Tus propias imágenes

Crea `imagenes\<nombre del acceso directo>\` y mete dentro las que quieras:

```
imagenes\Cyberpunk 2077\portada.jpg    carátula vertical (2:3, por ejemplo 600x900)
imagenes\Cyberpunk 2077\fondo.jpg      fondo grande (1920x1080 o más)
imagenes\Cyberpunk 2077\logo.png       logo con fondo transparente
imagenes\Cyberpunk 2077\cabecera.jpg   imagen apaisada para Favoritos (por ejemplo 920x430)
```

Tienen prioridad sobre las descargadas. Luego: Ajustes → «Actualizar carátulas y datos».

### Si un juego sale mal

**Desde la consola:** ficha del juego → **•••** (Corregir datos). Verás una lista de juegos parecidos (Steam y, si tienes claves, IGDB y SteamGridDB): elige el bueno. También puedes buscar con otro nombre (con el teclado en pantalla), usar solo tus imágenes o volver a la búsqueda automática.

**Desde el JSON:** edita `config\juegos.json`. La clave es el nombre del acceso directo:

```json
{
  "Cyberpunk 2077": { "steamAppId": 1091500 },
  "Fortnite": { "soloImagenesLocales": true, "genero": "Battle royale", "anio": 2017,
                "descripcion": "Lo que tú quieras poner." },
  "Mi juego raro": { "buscarComo": "Nombre exacto en la tienda" }
}
```

Campos posibles: `nombre`, `steamAppId` (el número que sale en la dirección de la tienda: `store.steampowered.com/app/1091500/…`), `buscarComo`, `igdbId`, `steamGridDbId`, `descripcion`, `genero`, `anio`, `soloImagenesLocales`.

## La pantalla de carga (Fase 2)

Al pulsar **Jugar**:

1. Aparece la pantalla de carga de la consola, siempre encima, con el fondo y el logo del juego y una barra verde.
2. Se abre el acceso directo de GeForce NOW por detrás.
3. El **detector** (el programa de Python de la carpeta `ayudante`) mira lo que hay debajo hasta que el juego empieza, y entonces la pantalla de carga se va con un fundido.
4. Al **salir del juego o cerrar GeForce NOW**, vuelves solo a la consola.

### Cómo sabe que el juego ya ha empezado

Combina varias señales, de más a menos fiable:

1. **La pantalla de carga es invisible para las capturas.** Windows permite marcar una ventana como «excluida de capturas» (desde Windows 10 2004). El detector captura la pantalla y ve lo que hay *debajo*: GeForce NOW, Steam o el juego.
2. **Qué ventana está delante.** Solo lee el título y el programa de cada ventana. Mientras delante esté el programa de GeForce NOW (`GeForceNOW.exe`), el juego no ha empezado. El juego en sí aparece en la ventana de streaming (`GeForceNOWStreamer.exe`, cuyo título suele acabar en «on GeForce NOW»).
3. **Tus capturas de referencia** en `capturas\referencia\` (ver `capturas\LEEME.txt`). Si la pantalla se parece mucho a una de ellas, gana esa.
4. **El texto de la pantalla**, con el OCR que ya trae Windows: palabras como «cola», «código de error», «Biblioteca/Tienda/Comunidad» (Steam) o «Cargando». Las listas están en `config.json` → `deteccion.palabras`.
5. **El aspecto**: pantallas negras o grises lisas y los colores típicos del cliente de Steam no cuentan como juego.

Se da el juego por empezado cuando, con la ventana de streaming delante, no se ve nada de lo anterior durante unos segundos seguidos (4 si hay movimiento en pantalla, 12 si la imagen está quieta).

**Se quita antes para que lo veas tú** si: hay **cola**, un **error**, GeForce NOW pide **iniciar sesión** o vincular una cuenta, **Steam** se queda en pantalla más de 45 s (en la Fase 3 lo arrancaremos solos), el programa de GeForce NOW tarda más de 2 minutos o pasa el **tiempo máximo** (3 minutos; se cambia en Ajustes). Si GeForce NOW no llega a abrirse, vuelves a la consola con un aviso.

**Atajo de emergencia:** `Ctrl + Alt + Q` quita la pantalla de carga al momento.

### Comprobarlo y afinarlo

- Ajustes → **Comprobar el detector**: enseña unos cuadros de colores un segundo y comprueba que el detector *no* los ve. Si dice que sí los ve, tu Windows es anterior a la versión 2004.
- Cada partida guarda capturas pequeñas y un `registro.txt` con lo que decidió el detector en `datos\depuracion\` (las 8 últimas). Si algo falla, **mándame esa carpeta**. Se desactiva con `"guardarCapturasDepuracion": false`.
- `herramientas\probar-detector.bat`: durante 10 s te dice qué ve en pantalla (útil con GeForce NOW abierto).
- `herramientas\clasificar-capturas.bat`: arrastra encima una carpeta de capturas y te dice cómo clasifica cada una.
- Si con el juego delante la captura sale siempre negra, prueba `"metodoCaptura": "dxcam"` en `config.json` (antes: `ayudante\.venv\Scripts\python.exe -m pip install dxcam`).

## El archivo de configuración

`config\config.json` se edita con el Bloc de notas. Si lo rompes, la consola usa los valores por defecto y te avisa al arrancar indicando la línea. Lo más útil:

| Ajuste | Qué hace |
|---|---|
| `carpetaAccesos`, `carpetaImagenes` | Carpetas de accesos directos y de imágenes propias |
| `pantalla.pantallaCompleta` | `false` para abrir en ventana |
| `pantalla.ocultarCursorSegundos` | Oculta el ratón cuando no lo usas |
| `sonidos.activados`, `sonidos.volumen` | Sonidos de navegación (también en Ajustes) |
| `sistema.permitirApagarPC` | `false` para quitar «Apagar el PC» del menú |
| `metadatos.buscarEnInternet` | `false` para usar solo tus imágenes |
| `metadatos.prioridadImagenes` | Orden de las fuentes de imágenes |
| `pantallaDeCarga.activada` | Activa o desactiva la pantalla de carga |
| `pantallaDeCarga.tiempoMaximoSegundos` | Tiempo máximo antes de quitarla |
| `pantallaDeCarga.volverAlLanzadorAlTerminar` | Volver a la consola al cerrar el juego |
| `deteccion.*` | Tiempos y palabras del detector (ver arriba) |

## Desactivar o desinstalar

- **Desactivar solo la pantalla de carga:** Ajustes → «Pantalla de carga: Desactivada» (o `pantallaDeCarga.activada: false`).
- **Dejar de usar la consola:** basta con no abrirla. No arranca sola con Windows ni deja nada en segundo plano.
- **Desinstalar:** doble clic en **`desinstalar.bat`**. Borra lo descargado (`node_modules`, el entorno de Python), el acceso directo del escritorio y, si quieres, la caché (`datos`). Después borra la carpeta del proyecto. La consola no cambia ningún ajuste de Windows ni toca GeForce NOW, así que no hay nada más que deshacer.

## Problemas frecuentes

| Problema | Solución |
|---|---|
| «Falta Node.js» o «Falta Python» al instalar | Instálalos (ver arriba) y **cierra y vuelve a abrir** `instalar.bat` |
| En Ajustes pone «Detector no disponible» | Vuelve a ejecutar `instalar.bat`. La consola funciona igual: la carga se quita a los 40 s |
| El mando no responde en la consola | Pulsa cualquier botón con la consola delante. Comprueba que Windows lo ve (Win + R → `joy.cpl`) |
| Un juego no tiene carátula | Ficha → ••• → elige el juego bueno, o pon tus imágenes en `imagenes` |
| La pantalla de carga se quita demasiado pronto o tarde | Mándame la carpeta de `datos\depuracion` de esa partida |
| Quiero ver qué ha pasado | `datos\registros\consola-AAAA-MM-DD.log` (Ajustes → abrir carpetas) |

## Cómo está hecho

- **Electron** (`app/`): la interfaz es HTML/CSS/JavaScript sin compilar nada, así que se puede tocar con un editor de texto. Gestiona ventanas, la biblioteca, las descargas y la pantalla de carga.
- **Python** (`ayudante/`): el detector. Captura la pantalla (`mss`), lee ventanas con la API de Windows (solo lectura) y, si está, usa el OCR de Windows. Habla con Electron por líneas JSON. Python es lo que mejor encaja con lo que viene: OpenCV para la Fase 3 y la lectura del mando en segundo plano de la Fase 4.
- Todo vive dentro de la carpeta del proyecto: datos generados en `datos/`, configuración en `config/`.

```
app/            interfaz (main.js, lib/ y ui/)
ayudante/       detector en Python
config/         config.json, juegos.json, claves.json (privado)
accesos/        tus accesos directos de GeForce NOW
imagenes/       tus imágenes (opcional)
capturas/       capturas de referencia para el detector (opcional)
datos/          caché, registros y depuración (se puede borrar)
herramientas/   utilidades para probar el detector
```

Tipografía: Montserrat (licencia SIL OFL, incluida en `app/ui/fuentes`). La consola no usa logos ni marcas de NVIDIA.
