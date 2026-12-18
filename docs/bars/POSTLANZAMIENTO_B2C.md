# B2C de postlanzamiento · Bares y Discotecas

## Tandas informativas de Sanber y Fin de Año

Partir de la versión vigente y conservar el catálogo anterior. Contrastar las filas aprobadas del maestro con las fichas activas y ocultas. Para cada operación pedir el nombre, la acción, la ciudad, el identificador o URL si ya existe, los cambios confirmados y los medios originales. Separar los canales de consultas, reservas y venta externa. Estas fichas no habilitan cobros en TAIRET.

**Locales.** Usar la [plantilla V1](../../infra/sql/admin/informational_local.example.json) y el [procedimiento informativo](LOCALES_INFORMATIVOS.md). Validar con `functions/api/scripts/informationalLocal.ts`. Comprobar nombre, UUID, slug y `panel_handle` antes del alta. En el destino con `panel_handle` obligatorio, usar la misma adaptación de alta del lote anterior para asignar el identificador único durante el INSERT. No crear usuarios de panel.

1. Preparar originales optimizados en `local-gallery/locales/<slug>/` con hash en el nombre y verificar su lectura. Usar `opening_hours` para semanas completas y `hours` para turnos parciales, meses o fechas.
2. Dar de alta con `commercial_mode=informational`, `visibility=hidden` y `create`. Probar cada operación con `--dry-run` antes de aplicarla. Publicar con `visibility=published` y la acción `visibility`.
3. Corregir con `update` sobre el mismo UUID, slug y tipo. [Ejemplo de corrección](../../apps/web-b2c/content/asuncion/mala-vecina.json). Los arrays sustituyen el campo entero. Retirar con `visibility=hidden` y la acción `visibility`. Conservar filas, medios e historial.

Los datos de locales se leen de la API. Una ficha ya cubierta por la plantilla no necesita desplegar el B2C para cambiar horarios o contacto. Publicar el B2C si cambian miniaturas de `public/venue-previews`, índices de imágenes, estilos, rutas o metadatos estáticos.

**Fiestas.** En `apps/web-b2c/src/components/yearEnd/guide/`, tomar como modelo en [program.json](../../apps/web-b2c/src/components/yearEnd/guide/program.json) la fila `ox-grupo-flo` para ticketera externa o `liv-xmas` para consultas. Para un alta, asignar ID y slug nuevos, renovar los ID de entradas y mesas y cargar el JPEG 1080 × 1350 en `apps/web-b2c/public/fin-de-ano/2026/fiestas/`. Verificar fecha civil y hora paraguaya, coordenadas y cobertura del mapa, precios, vigencia y enlace oficial. Las fechas sin hora anunciada llevan `start` vacío.

Mantener [routes.json](../../apps/web-b2c/src/components/yearEnd/guide/routes.json) en el mismo orden con `slug, title, date, place, city`. Corregir sin cambiar ID ni slug. Para retirar, quitar la entrada de ambos archivos y conservar el original en el historial. Actualizar los recuentos comprobados de `tests/yearEnd.test.ts`. Cada cambio de la guía requiere compilar y publicar el B2C. Esto regenera páginas y metadatos. Revisar el sitemap si cambia una sección indexable. Comprobar la URL directa, la guía, la imagen y el destino en móvil y escritorio. La convocatoria sigue en `/fin-de-ano`.

Antes de publicar, actualizar `origin/main`, comprobar el despliegue vigente y preservar el acceso privado de certificación, las variables de Auth, el checkout y los retornos. Ejecutar `pnpm -C apps/web-b2c test`, `typecheck` y `build`. Verificar la salida pública sin enviar mensajes ni iniciar compras.

## Catálogo y convocatoria publicados

| Cierre en producción | Resultado aceptado |
| --- | --- |
| `b5dc54d` · 02/12 | Doce fichas informativas y convocatoria de Navidad y Año Nuevo 2026. Se ocultaron las cinco demos de discotecas autorizadas y se conservaron sus registros, operaciones y membresías. |
| `a4dd0ea` · 02/12 | Siete altas además de las doce existentes. El recibo del catálogo contó 10 bares y 9 discotecas, y el de medios verificó los 93 objetos del lote. Se publicaron las mejoras de rendimiento, carga y preferencias de cookies preparadas en `0cb3866`. |
| `4aa596a` y `54a93ed` | Siete logos con tamaños adaptados a la pantalla. La corrección posterior aisló los avisos de la navegación. El recorrido móvil por un perfil, Eventos y Atrás pasó en producción. |
| `212b8d9` · 03/12 | Dominio canónico `www.tairet.com.py`, 34 documentos prerenderizados y ocho URLs vigentes en el sitemap. La guía de Halloween y sus ocho fiestas permanecen accesibles con `noindex`. El formulario de Fin de Año abrió y cerró en el paso 1 de 4. |

`VERIFIED_RUNTIME` Estas comprobaciones constan en los expedientes de publicación del B2C, incluidos `publicacion-a4dd0ea/catalogo-publicado.json` y `publicacion-212b8d9/cierre.json`. La convocatoria recibe propuestas de organizadores. Los perfiles informativos derivan las consultas de reserva por WhatsApp. Cada local requiere adhesión y habilitación propias para operar dentro de TAIRET. [Modalidades](LOCALES_INFORMATIVOS.md) · [Estado de la medición](MEDICION_B2C.md)

## Favicon oficial de TAIRET

`VERIFIED_REPOSITORY` El favicon oficial es el símbolo blanco centrado sobre fondo negro opaco. La URL estable es [www.tairet.com.py/favicon.png](https://www.tairet.com.py/favicon.png). La cabecera declara esta misma imagen cuadrada de 256 × 256 px para `icon` y `apple-touch-icon`. Todas las páginas públicas generadas heredan esas dos referencias. [Cabecera del B2C](../../apps/web-b2c/index.html)

El [ICO aprobado](../../apps/web-b2c/public/favicon.ico) contiene exactamente el [PNG oficial](../../apps/web-b2c/public/favicon.png). El panel sirve una copia del mismo ICO en su propio dominio. Para cambios de marca se requiere aprobación expresa. Mantener las URL, verificar las imágenes y actualizar las huellas del [control de compilación](../../apps/web-b2c/scripts/verifyFavicons.ts) solo tras aprobar el nuevo diseño.

El logo transparente `tairet-mark.png` se usa para marca y Twitter. Para WhatsApp, la corrección aceptada en `facaa33` declara `/tairet-social-512.png` como imagen Open Graph de 512 × 512 px. Reservar esos recursos para sus usos respectivos.

Antes de publicar, ejecutar `pnpm -C apps/web-b2c build`. La compilación valida ambos archivos y las cabeceras generadas, incluida `venue-entry.html`. Tras publicar, contrastar los SHA-256 de ambas URL con los del build y revisar las dos etiquetas en el HTML servido por el dominio canónico. La actualización del resultado de búsqueda depende de un nuevo rastreo de Google.

## Navegación móvil y buscador · 13/12/2026

`VERIFIED_RUNTIME` Vercel publicó `c00d6ff` en `tairet.com.py` y `www.tairet.com.py` mediante `dpl_EhFBBBaNXdyYac3wWzy4HAWz1HdR`. La portada conservó los cinco accesos móviles. En Chrome se comprobaron los 19 logos del catálogo, los tres resultados de «Carmelitas» y la apertura de Ko’ape Rooftop desde las sugerencias con toque y teclado. Railway omitió el despliegue de la API y el panel conservó su versión.

`VERIFIED_REPOSITORY` El encabezado y la barra inferior permanecen fijos. El mapa insertado permite desplazar la página con un dedo. Las sugerencias usan el logo registrado, el tipo y la ciudad de cada ficha. El barrio sigue participando en la búsqueda. [Buscador](../../apps/web-b2c/src/components/discovery/HeaderSearch.tsx) · [Pruebas](../../apps/web-b2c/tests/public-interactions.browser.mjs)

`UNKNOWN` Quedan por validar la franja inferior, los toques y el teclado en un iPhone físico al cambiar las barras del navegador, y los gestos con el proveedor cartográfico externo activo.

## Pruebas locales previas a la publicación

`VERIFIED_RUNTIME` local · 02/12/2026. La candidata sobre `b5dc54d` conserva las fotos originales para ampliar y sirve miniaturas proporcionales por ancho de pantalla y densidad. El listado y el detalle informativo pueden reutilizarse durante 45 segundos. El detalle se revalida al recuperar el foco y las funciones comerciales requieren un detalle vigente. La convocatoria conserva la película original e incorpora versiones transparentes de 864 y 1280 píxeles. Las pantallas de carga respetan el movimiento reducido. [Medición pública y dominio canónico](MEDICION_B2C.md)

`VERIFIED_RUNTIME` local · Segundo lote sobre `0cb3866`. La API de laboratorio devuelve 19 fichas informativas. En escritorio y móvil se verificaron las siete altas, la carta de cada bar, las 16 mesas de las tres discotecas nuevas y los dos pines de Plaza Moiety. Las cartas de Capitão, Bar Nacional y Los López incorporan la selección editorial revisada. Mokäi y Recoleto usan su logo de portada. Los López muestra la vista nocturna y los dos turnos del sábado y del domingo. Space presenta la noche del viernes de 00:00 a 06:00. El filtro «Abierto ahora» atribuye este intervalo a la madrugada del sábado. Los 19 locales usan sus logos de Drive con el fondo de marca, un encuadre horizontal y un icono cuadrado para los detalles y el mapa. El lote local incluye siete altas, doce fichas existentes actualizadas y 93 objetos de medios. El SHA-256 de `lote.json` es `ee93e466def29be9b6c9fa974be4188f5517387944260a814f30d13e7068dc32`.

`VERIFIED_RUNTIME` local · Las 19 fichas tienen horario semanal y edad mínima. Cé La Vie (+20) abre los sábados de 23:00 a 05:00, Qmas los viernes de 23:00 a 05:00 y McCarthy’s Irish Pub de martes a domingo de 22:00 a 05:00. La Ferneteria (+21) abre a las 12:00 del mediodía. Mokäi indica +21.

`VERIFIED_REPOSITORY` · El HashRouter conecta Inicio, Asunción, ambos catálogos y el mapa con los perfiles existentes. Las rutas generales `/#/bares` y `/#/discotecas` admiten todas las ciudades. `/#/asuncion/bares` y `/#/asuncion/discotecas` filtran Asunción. `/#/explorar` comparte el catálogo y conserva búsqueda, tipo, filtros y orden en la URL. El mapa de Asunción conserva también la categoría y el pin seleccionado. Eventos y Halloween tienen sus rutas propias.

## Qué se muestra

- El listado público admite `discovery=1` para incorporar promociones vigentes, apertura a la hora de la consulta y medias de reseñas autorizadas. La lectura habitual conserva su formato. La búsqueda, los contadores, las tarjetas y los mapas parten de las filas publicadas. Los bares necesitan `is_published = true` y las discotecas `is_club_catalog_hidden = false`. Un local sin clasificación también está sujeto a esa regla.
- «Abierto ahora» usa el horario estructurado, la fecha de apertura del tramo y las excepciones diarias en America/Asuncion. Un horario desconocido queda fuera del filtro. Asunción muestra, en orden, Wynwood, Mala Vecina, Cé La Vie y Ko’ape Rooftop. Si falta alguno, completa los espacios con otros locales publicados de la ciudad. El título «Para esta noche» se usa cuando todos los destacados están abiertos y «Para explorar» cuando la selección es mixta. Las promociones usan los períodos de `promos`.
- El perfil utiliza la galería del UUID persistido. Una ficha informativa ofrece su contacto confirmado y un apartado de promociones sólo cuando hay contenido vigente. Las reseñas y herramientas comerciales siguen la modalidad y las reglas de admisión de V1. Una adhesión posterior usa el mismo UUID y slug.
- El mapa sitúa cada pin en las coordenadas del registro. El plano predeterminado es vectorial y se dibuja en Canvas a la resolución de la pantalla. Los nombres conservan su tamaño de lectura y cambia el detalle de calles, parques y edificios al acercar. Fuera de la zona cartografiada siguen disponibles el pin, sus indicaciones y, con configuración y consentimiento, el proveedor externo Mapbox GL JS.
- Las ocho fotografías generales, la marca y las fuentes Inter y Barlow Condensed proceden del HTML aprobado. Las fotos de establecimientos siempre provienen de sus registros. Las utilizadas por el laboratorio pertenecen a su paquete de pruebas.

## Interacción pública

La carga inicial lenta muestra la marca TAIRET. Las navegaciones conservan la pantalla anterior mientras llega el módulo siguiente. Una línea discreta indica una espera prolongada. Los listados y los productos autorizados usan estados de carga parciales. La revalidación de una ficha abierta conserva su galería mientras se consulta y retira la ficha si el servidor informa su baja.

En móvil, Inicio, Asunción, Mapa, Eventos e Información comparten una única barra. El footer de escritorio y sus grupos desplegables en Información móvil siguen la organización del sitio público. Hasta 760 px, Información reúne los grupos plegables. Desde 761 px, el pie se muestra en columnas, también en las páginas de zonas próximas. «Ver todos» abre la página de categorías de Asunción. Conserva el encabezado y la navegación inferior activos. En escritorio se vuelve con «Volver» junto al título y en móvil con la X. También funcionan Escape y Atrás. Las tarjetas de Asunción se recorren con puntos o deslizando. Con dos o más promociones vigentes, la fila se desplaza en bucle a 28 píxeles por segundo mientras esté visible, tanto en escritorio como en móvil. Una sola promoción permanece fija. Los lectores de pantalla y el recorrido con Tab encuentran cada promoción una vez. Se pueden recorrer deslizando o con el teclado. La fila mantiene el ritmo al pasar el mouse sobre las tarjetas. Se puede arrastrar con el mouse o deslizar con el dedo. La rotación continúa desde la posición elegida al soltar y se pausa mientras un enlace tenga foco. Respeta la preferencia de movimiento reducido.

El mapa local admite rueda centrada en el cursor, arrastre, pinza y teclado. Durante un gesto reutiliza la cartografía ya dibujada mientras cubra la vista y vuelve a dibujarla a resolución nativa al terminar. Los botones de zoom se muestran en escritorio. En móvil la pinza permite acercar y alejar. La ruta Mapa aprovecha el alto disponible entre el encabezado y la barra inferior. La ampliación conserva la escala elegida. Las ubicaciones y la atribución cartográfica proceden de las mismas fuentes de la ficha.

Al entrar a Asunción, las tarjetas aparecen en secuencia al llegar al área visible. La preferencia de movimiento reducido muestra directamente su contenido. La tarjeta «Asunción no duerme» de Inicio enlaza a la ciudad desde toda su superficie. La portada de Inicio rota sus tres fotografías cada tres segundos mientras sea visible. Inicio y Asunción priorizan la primera foto de la ruta y sirven variantes AVIF de las fotos aprobadas según el tamaño de pantalla, con WebP como alternativa. La transición espera a que la siguiente imagen esté decodificada. Al abrir un bar o una discoteca, una espera prolongada de datos muestra la marca. La foto principal tiene prioridad y su propio estado de carga y error. Los datos y el contacto se pueden consultar mientras la imagen se descarga.

### Cartografía local

En la candidata local, los mapas de Asunción y San Bernardino cubren 8 columnas por 10 filas. Las dos filas adicionales al norte y al sur de cada ciudad proceden del extracto OpenFreeMap `20261214_190122_pt`. La cobertura en el nivel 14 es 5567–5574 y 9377–9386 para Asunción, 5581–5588 y 9378–9387 para San Bernardino. El encuadre respeta los cuatro límites incluso con el zoom mínimo. El detalle del área central de Asunción conserva sus coordenadas originales.

Las 48 teselas de calles, áreas verdes y agua proceden del extracto OpenFreeMap `20261101_080013_pt` del HTML aprobado. Corresponden al nivel 14 de Web Mercator, columnas 5567–5574 y filas 9379–9384. A partir del nivel 15 se cargan por zona las huellas de edificios de 20 teselas locales del extracto `20261122_124456_pt`, columnas 5568–5572 y filas 9380–9383. El zoom de detalle llega al nivel 18. La cámara permite volver al establecimiento seleccionado. La vista general usa geometría simplificada para la escala de ciudad. Al llegar al nivel 14 se leen sólo los sectores visibles de calles, con sus coordenadas originales. Los nombres y sus anclajes son los mismos en ambas vistas.

En móvil, los créditos se leen justo debajo del mapa. En escritorio aparecen al abrir el mapa y se pueden volver a consultar desde el botón de información. [Guía de atribución para mapas interactivos](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines#Interactive_maps)

Los datos derivados conservan la licencia ODbL 1.0 y la atribución a OpenStreetMap, OpenMapTiles y OpenFreeMap. Las utilidades de preparación leen archivos locales y no se ejecutan en el navegador. [Licencia de los datos](https://www.openstreetmap.org/copyright) · [Esquema de OpenMapTiles](https://openmaptiles.org/docs/schema/) · [Preparación del plano](../../apps/web-b2c/scripts/prepare-asuncion-map.py) · [Preparación de edificios](../../apps/web-b2c/scripts/prepare-asuncion-buildings.mjs)

## Incorporar establecimientos informativos

1. Preparar una ficha por local con la plantilla V1. Asignar UUID y slug estables, indicar `visibility: "hidden"`, cargar sólo medios y datos comerciales confirmados. Para Bares, asignar categorías a las fotos. Para Discotecas, usar portada, hero y carrusel. Verificar que las coordenadas y el WhatsApp pertenecen al establecimiento.
2. En el entorno administrativo autorizado, ejecutar `validate`, `create --dry-run`, `create` y `verify` según el procedimiento V1. Si hay cambios editoriales, usar `update` sobre los mismos identificadores. Una promoción se vincula por `local_id`.
3. Tras la autorización de publicación, pasar la ficha a `published` mediante `visibility`. Comprobar el listado, la búsqueda por nombre, el mapa cuando existan coordenadas, el perfil por slug y el contacto. Comprobar que un informativo carece de reseñas y de controles de compra o reserva. La adhesión y la habilitación comercial requieren decisiones independientes. [Plantilla](../../infra/sql/admin/informational_local.example.json) · [Comandos y conversión](LOCALES_INFORMATIVOS.md)

## Retirar demostraciones autorizadas

1. Antes de exponer el B2C rediseñado, inventariar los locales públicos de las dos verticales. Revisar también las discotecas visibles que quedaban fuera de la antigua lista editorial. TAIRET identifica expresamente cada demo por UUID, tipo y slug y aprueba la lista de retiro. El nombre, la modalidad y la pertenencia a aquella lista son insuficientes para decidirlo.
2. Para una ficha informativa, verificar el manifiesto y utilizar `visibility` con `hidden`. Para un bar histórico, comprobar primero UUID y slug en la fila, y luego ejecutar el script existente con `local_id=<UUID>`, `expected=true` y `publish=false`. Exige exactamente una fila y devuelve su slug. [Retirada de Bares](../../infra/sql/admin/set_bar_publication.sql)
3. Para una discoteca histórica visible, usar la siguiente transacción con el UUID y el slug aprobados como variables de psql. En el ensayo terminar con `ROLLBACK`. Para efectuar el retiro autorizado, repetir y confirmar con `COMMIT` después de verificar que `RETURNING` muestra exactamente la fila aprobada.

```sql
BEGIN;
UPDATE public.locals
SET is_club_catalog_hidden = true, updated_at = now()
WHERE id = :'local_id'::uuid AND type = 'club' AND slug = :'slug'
  AND is_club_catalog_hidden = false
RETURNING id, slug, type, is_club_catalog_hidden;
```

4. Leer de nuevo el detalle por slug y comprobar HTTP 404. Comprobar ausencia en el listado público paginado, búsqueda, Asunción, recomendaciones, promociones agregadas, mapas y reseñas públicas. Comprobar que órdenes, reservas e historial siguen asociados al UUID. Inicio contiene accesos a categorías y carece de una lista fija de establecimientos.
5. Para revertir una retirada autorizada, emplear el indicador de la vertical sobre la misma fila y el estado previo esperado. La publicación editorial, la atención de operaciones históricas y la deshabilitación de un circuito comercial son decisiones distintas. El contrato histórico de lectura directa de `access-catalog` de una discoteca operativa puede seguir devolviendo 200 después del retiro de su perfil. [Contrato de visibilidad](../../functions/api/tests/free-pass/catalog-visibility.cjs)

`VERIFIED_RUNTIME` local · El ensayo de retirada usó aliases sintéticos. La operación real del primer lote se limitó a `morgan`, `celavie`, `dlirio`, `fresa` y `mambo`. La API pasó a devolver 404 en sus fichas y las filas históricas conservaron sus UUID. Los bares históricos `killkenny-pub` y `koape-bar` ya estaban ocultos.

## Reproducir el recorrido local

El laboratorio entregado arranca PostgreSQL, PostgREST y la API de este checkout en loopback. Abrir la vista compilada y ejecutar la suite con las rutas de la máquina. El último argumento es el ejecutable de Chromium o Chrome.

```sh
node apps/web-b2c/tests/postlaunch.browser.mjs http://127.0.0.1:43872 <directorio-lab> <evidencias> <playwright-core/index.mjs> <chromium>
```

La suite verifica las dos resoluciones, reproduce una interrupción de transporte, alterna la visibilidad de las diez fichas sintéticas del laboratorio con su ejecutor y restituye las ocho publicaciones iniciales. Recorre el formulario de reserva y el inicio del checkout local. La prueba termina antes del envío de cualquier solicitud comercial.

Para repetir las pruebas de interacción contra la vista local compilada, usar el mismo módulo de Playwright y ejecutable de Chromium. Cuando la vista contiene exclusivamente fichas informativas, el argumento final `--informational-only` conserva las comprobaciones de catálogo y revalidación de perfiles. El ensayo de carga parcial de productos se ejecuta con el fixture mixto. El ensayo incluye carga inicial lenta, rotación y pausa, gestos táctiles, rueda, navegación persistente y footer en ambos formatos.

```sh
node apps/web-b2c/tests/public-interactions.browser.mjs http://127.0.0.1:43872 <evidencias> <playwright-core/index.mjs> <chromium>
```

El ensayo de cartografía y medios comprueba el detalle real al ampliar, la carga de portadas lentas o fallidas, las entradas escalonadas y la cadencia del hero con el mismo navegador local.

```sh
node apps/web-b2c/tests/cartography-media.browser.mjs http://127.0.0.1:43872 <evidencias> <playwright-core/index.mjs> <chromium>
```
