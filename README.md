# 🎅 Santa Tracker 3D

Un globo terráqueo en 3D donde Santa Claus viaja en su trineo con nueve renos y deja un regalo en cada país **justo cuando allí llega la medianoche del 25 de diciembre**, empezando por Kiribati (UTC+14) y terminando en el Pacífico (UTC-11).

**Demo:** https://valeriamelly.github.io/santa-tracker-3d/

## Qué incluye

- **Escena 3D** con Three.js: planeta con mapa dibujado por código, atmósfera, estrellas, nieve, el Sol en su posición real (el lado nocturno cambia con la hora) y la _línea de medianoche_, cerca de la cual vuela Santa.
- **Santa, trineo y renos** modelados solo con geometrías de Three.js (sin archivos 3D externos), con Rudolph y su nariz que brilla.
- **Reparto por zona horaria** en 196 países de 6 continentes. Cada regalo cae del trineo al país y su punto cambia de dorado a rojo.
- **Panel general** con la cuenta regresiva a la medianoche del 25 en tu zona horaria, el estado del viaje, el total de regalos entregados y el avance por continente.
- **Nombres de los países sobre el globo**: se ven los de la cara visible y, si no caben, gana el país más grande; al acercar la cámara aparecen más. Se elige un país tocando su nombre, su territorio o su punto, y queda marcado con un contorno dorado (con ratón, el país bajo el cursor se resalta).
- **Ficha de cada país** (clic en el país o buscador): hora local, a qué hora llega Santa allí y en tu hora, y el **top 5 de canciones navideñas más escuchadas** en Spotify.
- **Mapa de villancicos**: colorea el globo según la canción navideña n.º 1 de cada país en Spotify, con leyenda y reproductor.
- **Calendario de Adviento**: 24 puertas, una por día de diciembre; cada una descubre un país, su plato navideño y su villancico n.º 1.
- **Compartir**: cada país tiene su enlace (`?pais=PE`) y un botón para enviarlo por WhatsApp o copiarlo.
- **Contador de regalos** (una cifra de fantasía, como la de NORAD) y **distancia de Santa** hasta ti, con la hora a la que llega a tu zona.
- **Modo en vivo** (el predeterminado: la hora real; durante el 24 y 25 de diciembre se ve el viaje de verdad y antes Santa espera en el Polo Norte) y **modo simulación** (el viaje de ~27 horas comprimido en 1, 3 o 10 minutos, con pausa y línea de tiempo).

## Cómo ejecutarlo

Requisitos: Node.js 20 o superior.

```bash
npm install
npm run dev        # servidor de desarrollo en http://localhost:5173
```

Otros comandos:

| Comando             | Qué hace                                      |
| ------------------- | --------------------------------------------- |
| `npm test`          | Pruebas unitarias de la lógica (Vitest)       |
| `npm run typecheck` | Comprobación de tipos con TypeScript estricto |
| `npm run lint`      | ESLint                                        |
| `npm run build`     | Build de producción en `dist/`                |
| `npm run preview`   | Sirve el build localmente                     |

## Arquitectura

El código está separado en capas con dependencias en una sola dirección. La lógica importante (zonas horarias, ruta, cuenta regresiva, qué canciones mostrar) no conoce Three.js ni el DOM, así que se prueba con tests rápidos y sin navegador.

```
src/
├── domain/      Lógica pura y tipos. Sin Three.js ni DOM.
│   ├── timezone.ts   Medianoche local → instante UTC usando solo Intl.
│   ├── route.ts      Ruta de Santa y estado del viaje en cualquier instante.
│   ├── countdown.ts  Días, horas, minutos y segundos restantes.
│   ├── charts.ts     Qué top 5 mostrar (local, parcial o global).
│   ├── countryShapes.ts  Qué país hay en una lat/long (siluetas y países pequeños).
│   ├── labelLayout.ts    Qué nombres caben en pantalla sin taparse.
│   └── geo.ts        Lat/long → 3D e interpolación por gran círculo.
├── core/
│   └── clock.ts      Reloj real o simulado (patrón Strategy).
├── data/        JSON estáticos generados por los scripts + un módulo de acceso.
├── scene/       Todo lo de Three.js: globo, marcadores, trineo, regalos, efectos.
├── ui/          Paneles HTML (sin frameworks y sin innerHTML).
├── app.ts       Raíz de composición: conecta dominio, escena y UI.
└── main.ts      Punto de entrada.
scripts/         Generación de datos (se ejecutan a mano, su salida se versiona).
tests/           Pruebas de la capa de dominio.
```

```mermaid
flowchart LR
  data[(data/*.json)] --> app
  clock[core/clock] --> app
  domain[domain/*] --> app
  app --> scene[scene/* Three.js]
  app --> ui[ui/* DOM]
  domain -. tipos .-> scene
  domain -. tipos .-> ui
```

### Decisiones de diseño

- **Three.js + TypeScript + Vite, sin React.** La escena es un solo lienzo con un bucle de animación; React Three Fiber añadiría una capa de abstracción que aquí no aporta. TypeScript en modo estricto (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) atrapa errores de datos faltantes.
- **Dominio puro y testeable.** `journeyStateAt(ruta, instante)` es una función pura: dado un momento, dice dónde está Santa y cuántos regalos entregó. La escena solo dibuja ese estado, así que avanzar, retroceder o saltar en la línea de tiempo es trivial.
- **Relojes intercambiables.** El modo en vivo y la simulación solo cambian qué `Clock` se consulta; el resto del código no sabe en qué modo está.
- **Rendimiento.** Los ~200 puntos de países son un único `InstancedMesh` (una llamada de dibujo). Los regalos usan un _pool_ de mallas reutilizables. El mapa se dibuja una vez en un `canvas` y se usa como textura.
- **Sin descargas en tiempo de ejecución.** Mapa, modelos y datos van dentro del build; la app no depende de servicios externos.
- **Nombres en HTML, no en 3D.** Los nombres son botones HTML colocados sobre la proyección de cada país: el texto se ve nítido a cualquier distancia, se puede tocar con facilidad y la elección de cuáles mostrar (`placeLabels`) es una función pura. Solo se recolocan cuando la cámara se mueve.
- **Elegir un país por su territorio.** Un clic se proyecta sobre la esfera y `CountryLocator` busca qué silueta de Natural Earth contiene ese punto (con los países que cruzan el antimeridiano y los huecos de los polígonos). Los países demasiado pequeños para tener silueta a esa escala se encuentran por cercanía a su punto.
- **Seguridad del DOM.** Los textos externos (títulos de canciones) se insertan con `textContent`, nunca con `innerHTML`.

### Cómo se calcula el viaje

1. Para cada país se toma una zona horaria IANA representativa (la de su capital; en países con varias zonas, la de la capital o ciudad principal: por ejemplo, Estados Unidos usa Nueva York y Australia, Sídney).
2. Se calcula el instante UTC de su medianoche del 25 de diciembre (`Intl`, respetando el horario de verano).
3. Los países se ordenan por ese instante. Los que comparten medianoche se reparten de este a oeste dentro de la hora siguiente, para que el trineo vuele entre ellos en lugar de teletransportarse.
4. Santa despega del Polo Norte una hora antes de la primera entrega y vuelve una hora después de la última.

## Fuentes de datos

| Dato                                                      | Fuente                                                                           | Licencia                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------- |
| Países, nombres en español, banderas, coordenadas, región | [world-countries](https://github.com/mledoze/countries)                          | ODbL                             |
| Zonas horarias por país                                   | [countries-and-timezones](https://github.com/manuelmhtr/countries-and-timezones) | MIT                              |
| Contornos de países (mapa)                                | [world-atlas](https://github.com/topojson/world-atlas) (Natural Earth 1:110m)    | ISC / dominio público            |
| Canciones navideñas por país                              | Top 200 diario de Spotify por país, vía [kworb.net](https://kworb.net/spotify/)  | Datos públicos de Spotify Charts |

### Sobre el top 5 navideño

- **Se actualiza cada día** de noviembre a enero: el workflow de despliegue descarga los charts diarios de Spotify desde kworb a las 13:23 UTC, guarda los datos nuevos en el repositorio y vuelve a publicar la página. Si kworb falla, se publica igual con los datos del día anterior.
- Cada canción enlaza a Spotify: se puede escuchar en la misma página (reproductor embebido) o abrir en la app.
- Para cada país se tomaron las canciones claramente navideñas (por su título) mejor posicionadas dentro del Top 200 diario. La ficha muestra la posición de cada una en ese chart.
- Hay datos propios para **72 países** más el chart mundial. Spotify no publica charts para el resto: allí se muestra el top navideño mundial y se indica.
- En algunos países (por ejemplo, gran parte de Latinoamérica) a mediados de diciembre todavía no entra ningún villancico, o entran menos de 5, en el Top 200. La ficha lo dice y completa con el chart mundial.
- Se descartaron Andorra (la página no cargó), Chipre, Malta y Rusia (sus charts dejaron de actualizarse hace años).
- La clasificación "es navideña" se basa en el título (palabras clave en varios idiomas, más los títulos ya reconocidos en días anteriores), así que puede haber algún error u omisión puntual.

Los datos crudos están en `data/raw/` y se regeneran con:

```bash
npm run data:countries                          # src/data/countries.json
npm run data:update                             # descarga los charts de hoy y regenera src/data/christmas-charts.json
npm run data:songs -- data/raw/<archivo>.json   # regenera a partir de un archivo crudo ya descargado
```

## Limitaciones conocidas

- Una sola zona horaria por país: en países grandes (EE. UU., Rusia, Brasil, Canadá, Australia) Santa llega a todo el país a la vez.
- El marcador de cada país está en su centro geográfico aproximado, no en la capital.
- La posición del Sol es aproximada (sin ecuación del tiempo), suficiente para el efecto día/noche.

## Despliegue

Cada push a `main` ejecuta las pruebas y publica el build en GitHub Pages (`.github/workflows/deploy.yml`). En local, `vite.config.ts` usa la ruta raíz; en GitHub Actions, `/santa-tracker-3d/`.

### Vista previa al compartir

`index.html` incluye etiquetas Open Graph y de X/Twitter (`summary_large_image`) con URLs absolutas de GitHub Pages, que es lo que exigen WhatsApp, Telegram, Slack, X o LinkedIn para mostrar la tarjeta. La imagen `public/og-image.png` (1200×630) se genera por código, sin capturas, con:

```sh
python3 scripts/og-image.py   # requiere Pillow y NumPy, y haber hecho npm install
```

Si cambia el dominio del sitio, hay que actualizar esas URLs en `index.html`. Las apps guardan la vista previa en caché, así que un enlace ya compartido puede tardar en mostrar la nueva.

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos conservan la licencia de sus fuentes (ver tabla).
