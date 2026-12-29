# TAIRET · Publicación del catálogo informativo del B2C

## Tandas informativas

Para modificar la web o publicar una tanda, usar el [manual de cambios y publicación](MANUAL_WEB_B2C.md) junto con este procedimiento de carga.

**Procedimiento vigente.** Empezar por el [último cierre](REGISTRO_TANDAS_B2C.md). Para pedir una tanda alcanza con identificar las filas o URLs, el cambio, su vigencia y si corresponde preparar o publicar. Recuperar de las fuentes disponibles los datos ya aportados. Una corrección conserva ID, tipo, slug y URL. Usar la plantilla aprobada de cada tipo en ambas ciudades.

### 1. Delimitar la tanda

1. Comprobar `git status`, actualizar la referencia con `git fetch origin main` y contrastar el SHA con el despliegue que sirve [el dominio público](https://www.tairet.com.py/). Una actualización documental puede adelantar Git respecto del B2C. Identificar la API, el almacenamiento y la base de cada entorno antes de probar escrituras. Respetar cambios ajenos.
2. Preparar una lista por ficha con operación, ID o URL, fuente, valor anterior y nuevo, medios, vigencia y destino. Contrastar con el catálogo actual, también con los registros ocultos cuando se trate de altas. Una fila movida, un nombre parecido o una foto nueva por sí solos no justifican crear ni retirar una ficha.
3. Separar las filas listas de las pendientes. Omitir datos opcionales sin confirmar. Si hay conflicto en identidad, ubicación, precio, horario, edad o canal, aislar la parte afectada y continuar con las demás. No inventar cierres ni usar datos de otra sede. Conservar las excepciones ya aprobadas hasta su revisión.

### 2. Leer la fuente correcta

Usar la planilla maestra de TAIRET indicada por el titular. Para la temporada 2026–27 se identifica en Drive como **TAIRET · Sanber, Navidad y Año Nuevo 2026–27**. Confirmar archivo, pestañas y encabezados antes de usar letras de columna. Si cambia la estructura, identificar los campos por nombre. Usar la principal, no las copias de consulta. Mantener en privado enlaces internos, credenciales y datos sin publicar.

| Fuente | Aplicación |
| --- | --- |
| Locales de Sanber o ficha de local aprobada | Leer estado, tipo, horario, reservas, contacto, galería, carta, logo y coordenadas. Confirmar las altas con la selección autorizada. «Publicado» identifica lo ya expuesto. Una fecha especial de una discoteca no es un horario semanal. |
| Guía de carga y Lectura Codex | Consultar las reglas de canales y tarifas. Para fiestas seleccionar tipo `evento` y uso `Guía con hora` o `Guía sin hora`. Separar `REVISAR`, restricciones y pendientes. |
| Perfiles, Entradas y Mesas | Unir desde la fila 4 por ID de evento, `Lectura Codex!AB` = `Perfiles!AA` = `Entradas!P` = `Mesas!X`. Una ficha por ID, una tarifa por `Entradas!Q` y una mesa por `Mesas!Y`. Estas tablas prevalecen sobre resúmenes libres. |
| Medios y destinos | Verificar flyer principal en `Perfiles!U`, entradas en V, alternativas de mesa en W/X y consultas en Y. Comprobar el destino de cada tarifa, fecha o sector. Usar latitud y longitud en ese orden, con la referencia de la sede. |

La carga es informativa. Separar consultas, reservas y venta externa. Confirmar importe, cargos, disponibilidad y vencimiento por lote. Omitir lo histórico y distinguir una referencia del precio vigente. Una tarifa publicada no garantiza cupo. En mesas, distinguir pases incluidos de entradas aparte y aplicar una sola condición de precio. No habilitar cobros de TAIRET, cuentas de panel ni herramientas comerciales.

### 3. Usar los recursos de cada ficha

**Locales.** Seguir los [comandos y controles del cargador V1](LOCALES_INFORMATIVOS.md#cargar-una-ficha) con la [plantilla](../../infra/sql/admin/informational_local.example.json). Validar formato, UUID, slug, tipo y posibles duplicados. `validate` es local. `--dry-run` ejecuta una transacción que termina en rollback en la base elegida. Confirmar el destino y el alcance autorizado antes de usarlo. Para cambios parciales, omitir lo que se conserva y revisar los arrays completos, incluida la galería. [Ejemplo de corrección](../../apps/web-b2c/content/asuncion/mala-vecina.json).

- Verificar los originales y preparar versiones optimizadas en `local-gallery/locales/<slug>/` con nombre versionado. Respetar la marca, el encuadre y las categorías. En discotecas usar el logo o los afiches confirmados por fecha. Comprobar portada, miniatura y ampliación.
- Usar `opening_hours` para semanas confirmadas y `hours` para fechas o turnos parciales. La semana estructurada tiene prioridad. Si se aprobó sustituirla por fechas, enviar en el mismo cambio `opening_hours: null` y el calendario completo en `hours`. Al volver a una semana, revisar las fechas anteriores y usar `hours: []` solo si se deben borrar. [Ejemplos de horarios](../../apps/web-b2c/tests/informationalHours.test.ts).
- Revisar madrugada, turnos partidos y cierres diarios. Distinguir días sin datos de días cerrados. Verificar que tarjeta, ficha y mapa concuerden. Las [reglas de contacto](../../apps/web-b2c/src/lib/profileContacts.ts) distinguen «Sin reservas», consultas y reserva externa.
- Alta informativa con `create` y `visibility: hidden`. Verificar con `verify` y publicar mediante `visibility` con `published` solo al ejecutar la tanda autorizada. Una corrección usa `update`. Una baja usa `visibility` con `hidden` y conserva historial y medios. Ensayar la operación antes de aplicarla. Una promoción se identifica por UUID y se retira con `is_active: false`.

**Fiestas de Fin de Año.** Editar la ficha en [program.json](../../apps/web-b2c/src/components/yearEnd/guide/program.json). Conservar ID y slug al corregir. Para una ticketera usar como ejemplo `ox-grupo-flo`, para consultas `liv-xmas` y para pago en el local o por transferencia `kova-kream`. En este último caso, separar el aviso de pago de la reserva por WhatsApp y dejar vacía la URL de compra. Para retirar, quitar la ficha, regenerar el índice y comprobar la URL anterior, la guía y los favoritos.

- Para reprogramar, cambiar `date` y `start` y revisar los vencimientos por separado. Conservar el ID, el slug y el código para mantener favoritas y planes previos. En la tanda publicada el 29/12, COVER abre el 31/12/2026 a las 23:59 con el ID original `2026-12-31-cover-new-year` y el código `cv`. Sus tarifas individuales vencen el 01/01/2027 a las 02:00. El 31/12 y el 01/01 siguiente forman una sola noche a efectos del selector. Con una sola noche, ignorar filtros antiguos de `?fecha=` y conservar la fecha civil de cada fiesta en búsqueda, tarjeta, ficha, mapa, planes y SEO.
- En un traslado, confirmar sede, dirección, pin, flyer y paquetes vigentes. Si dos fiestas comparten dirección, probar ambos pines y sus respectivos destinos de compra y consulta. Una mesa suspendida se retira de la oferta. Si todas se agotaron, conservar el aviso de agotadas sin enlaces de reserva y revisar que la descripción SEO tampoco ofrezca mesas.

- Si la fuente confirma un local del catálogo, copiar su UUID de [venueDetails.public.json](../../apps/web-b2c/src/content/venueDetails.public.json) en `venueId`. Confirmar identidad, sede y ciudad. La dirección o el teléfono compartidos no alcanzan. Omitir el campo cuando falte confirmación, como en COVER. Si hay dos identidades confirmadas, `venueId` corresponde a la sede y `seriesVenueId` al ciclo. Ver `the-last-of-anormal` en Wynwood. Para quitar el vínculo retirar el campo sin borrar la fiesta ni la sede.
- Desde la raíz ejecutar `pnpm -C apps/web-b2c exec tsx scripts/holiday-routes.ts`. Regenera únicamente [routes.json](../../apps/web-b2c/src/components/yearEnd/guide/routes.json) con los campos públicos de navegación. El build verifica las referencias y detecta un índice desactualizado. No editar a mano el sitemap.
- Comparar el listado de la guía con su marcado `ItemList`. Las posiciones siguen el orden visible en cada vista, incluida la rotación diaria. Al filtrar, comprobar que el contador, las tarjetas y el mapa correspondan a la misma jornada. Probar «31/12», «1 de enero», ciudad y nombre de sede. Una búsqueda por hora usa solo la apertura confirmada, aunque el cartel anuncie un DJ a otra hora.
- Contrastar cada descripción con los canales de entradas y mesas de esa fiesta. Verificar el proveedor y las acciones de consulta sin enviar nada. Mantener precios, vencimientos, teléfonos y enlaces de contacto fuera de los metadatos. Probar en local la entrada directa con carga demorada, el regreso a la guía y la limpieza de filtros. Desde `apps/web-b2c`, con la compilación local de prueba, ejecutar `node tests/holiday-seo.browser.cjs dist <playwright-core> <chrome>`.
- Para archivar una jornada completa, confirmar el último cierre en Paraguay, incluidas las madrugadas. El [calendario](../../apps/web-b2c/src/components/yearEnd/guide/calendar.ts) identifica el 25/12/2026 como archivo tras el cierre de Volantis el 26 a las 06:30. Conservar las fichas, sus ID, URLs, imágenes y códigos de planes. Comprobar que desaparecen de guía, mapa, perfiles y sitemap, y que un enlace previo abre la ficha finalizada con `noindex`, sin venta ni marcado de evento activo. Revisar los textos y filtros de la campaña, los planes compartidos y el cupo de favoritas. Publicar solo con autorización.
- Abrir guía → fiesta → perfil de la sede y volver con el navegador. Confirmar que las fichas de locales mantienen el enlace a su categoría sin listar fiestas en Ubicación. En el HTML inicial y tras navegar comprobar título, canónica, imagen social del flyer, fecha, dirección, un solo `Event` y una ruta `BreadcrumbList` en cada fiesta vigente. Las archivadas no incluyen ninguno de esos bloques. La [plantilla de evento](../../apps/web-b2c/src/lib/holidaySeo.ts) conserva las fechas sin hora y diferencia la edad informada por el local de un requisito específico de la fiesta. Excluir precios, contactos y disponibilidad del marcado. Usar una página propia por evento confirmado. Las fechas de la agenda de un local sin ficha individual permanecen en su perfil.

- Registrar fecha civil en `America/Asuncion`. Inicio desconocido se representa con `start` vacío. Reservar `00:00` para medianoche confirmada. Confirmar las condiciones de esa noche por separado del perfil habitual. Verificar que el día figure correctamente en tarjeta, filtro, ficha, mapa y enlace compartido.
- Si la planilla confirma «Finalizada» sin hora de cierre, usar `finalizedAsOf` con el corte verificado en Paraguay (`YYYY-MM-DD HH:mm`). Mantener la ficha y su URL, sin completar `end` con ese corte. Para una lista gratuita, guardar la URL del formulario en la tarifa de precio cero y su vencimiento en `until` y `untilTime`. Separar consultas, mesas y pago posterior. Una tarifa con fecha sola vence al empezar el día siguiente. Probar el minuto anterior y el posterior, también si cambia el año.
- Leer «Prioridad editorial» de `Perfiles!AF` por ID de evento. Copiar a `priority` en el programa del B2C en cada tanda. Los valores son Alta, Normal y Estándar. Si se omite, usar Estándar. La prioridad es independiente de la aprobación. Los cambios manuales requieren publicar el B2C. El orden de las tarjetas rota automáticamente a medianoche en Paraguay, con Navidad primero dentro de cada nivel hasta el 25/12 inclusive y Año Nuevo desde el 26/12. Las fiestas terminadas quedan al final. Verificar que filtrar y volver conserve el orden.
- Incluir el JPEG 1080 × 1350 en [fiestas](../../apps/web-b2c/public/fin-de-ano/2026/fiestas/). Revisar que el arte y el texto se vean completos. Mantener separados [guía pública](https://www.tairet.com.py/fin-de-ano/guia), [convocatoria](https://www.tairet.com.py/fin-de-ano) y [Eventos](https://www.tairet.com.py/eventos). No duplicar estas fiestas en el catálogo comercial.
- Para aligerar la lista, con FFmpeg y libwebp disponibles en la máquina de preparación, ejecutar `pnpm -C apps/web-b2c exec tsx scripts/holiday-previews.ts` después de cambiar el original y antes de compilar. Revisar e incluir las variantes de 480 y 864 px de [tarjetas](../../apps/web-b2c/public/fin-de-ano/2026/tarjetas/) de la tanda. Se eligen por la huella del JPEG. Sin variante válida o si falla la descarga, se usa el original. La compilación no necesita FFmpeg. Mantener el JPEG en la ficha, la ampliación, las imágenes sociales y el marcado de evento.

**Cierre de edición.** Añadir a `archivedDates` únicamente las fechas de inicio cuyo cierre total haya sido confirmado. Una tarifa vencida o un horario de artista no determina el final de una jornada. No retirar registros del programa ni códigos de planes. Al archivar la última jornada, la guía y sus fichas quedan con `noindex`, fuera del sitemap y sin eventos activos. La portada deja de ofrecer el acceso de temporada. La convocatoria conserva su ruta y se revisa por separado.

Para ensayar el cierre integral, usar una copia local aislada con todas las jornadas confirmadas en esa simulación. Compilarla y repetir el control de navegador con `--closed` al final. Probar también un plan con varias fechas y una ficha individual. Antes del cierre real, ajustar las cantidades y fechas de las pruebas del catálogo vigente al corte autorizado y repetir los controles.

### 4. Decidir qué publicar

| Cambio | Entrega en la misma tanda |
| --- | --- |
| Contactos, estados de apertura o promociones que solo se consultan en vivo | Verificar los datos y la web. Si no cambian recursos estáticos, basta la operación de datos. |
| Zona, coordenadas, atributos, edad, semana habitual o fechas anunciadas | Regenerar el detalle SEO del local. Si cambia el índice o una excepción incluida en código, publicar también el B2C en la tanda autorizada. |
| Alta, baja o cambio de nombre, ciudad, dirección, descripción pública o imagen principal | Sincronizar [las rutas y los nombres](../../apps/web-b2c/src/content/venues.public.json) y [el detalle público](../../apps/web-b2c/src/content/venueDetails.public.json) con el [procedimiento de perfiles](#perfiles-en-buscadores). Publicar también el B2C en la tanda autorizada. |
| Imágenes o enlaces incorporados al frontend | Revisar [miniaturas](../../apps/web-b2c/public/venue-previews/), [anchos](../../apps/web-b2c/src/lib/venuePreviewWidths.json), [iconos](../../apps/web-b2c/src/lib/venueLogoIcons.json), [dimensiones de promociones](../../apps/web-b2c/src/lib/venuePromoDimensions.json) y [entradas por fecha](../../apps/web-b2c/src/components/club-profile/clubTicketLinks.ts) según corresponda. Publicar el B2C si cambian. |
| Alta, edición o retiro de fiesta de la guía | Incluir datos, rutas, flyer y recuentos contrastados en [las pruebas de la guía](../../apps/web-b2c/tests/yearEnd.test.ts). Compilar y publicar el B2C. |

[La compilación](../../apps/web-b2c/publicPageEntries.ts) genera el HTML, los [metadatos](../../apps/web-b2c/src/lib/publicSeo.ts) y `dist/sitemap.xml` a partir del sitemap base y los índices. No duplicar fichas a mano en el XML base. Comprobar que cada ruta nueva figure una vez, cada retirada esté ausente y que el HTML inicial entregue título, descripción, canonical y datos sociales correctos. Preservar favicon y miniatura social.

#### Perfiles en buscadores

Una sede conserva su UUID, tipo, slug y URL al pasar de informativa a adherida. La verificación y las herramientas se gestionan en el circuito de locales. La ficha, la categoría y el sitemap no dependen del modo comercial. Mantener separadas la página permanente del local y las de cada fiesta. Una fecha que termine no debe retirar la ficha del local.

1. Usar el cargador V1 para el local y comprobar primero la identidad. En altas o cambios de nombre editar la ruta y el nombre en `venues.public.json`. Al retirar una ficha, sacarla de ese índice y del archivo de entrada del generador. Mantener las rutas ajenas.
2. Preparar fuera de Git un JSON con los detalles públicos aprobados, un objeto o lista. Combinar correcciones parciales con los valores vigentes. Usar `id`, `slug`, `type`, `name`, `city`, `address`, `description`, `gallery`, `location`, `latitude`, `longitude`, `attributes`, `min_age`, `commercial_mode`, `opening_hours` y `hours` del detalle autorizado. Conservar una descripción estable visible en la ficha. Las variantes de `hero` o `cover` alimentan la imagen social. El modo sirve para interpretar el horario y las opciones de reserva y no se publica en el índice.
   - En las fichas informativas, incluir la galería completa y las notas públicas vigentes. Para discotecas pasar `additional_info` con las líneas de Entradas y Mesas y `ticket_price` si la entrada se muestra por ese campo. El generador calcula `topics` a partir de los datos confirmados. Solo guarda la existencia de carta, entradas o mesas y la fecha límite de la apertura cuando corresponde. No cargar esas marcas a mano. Si se retiran los medios o las condiciones, regenerar el índice, revisar los resultados por nombre y publicar el B2C cuando corresponda. [Controles de la ficha](MANUAL_WEB_B2C.md#búsquedas-por-nombre--etapa-115).
   - Para cada bar editado incluir también `additional_info`, `whatsapp` y `phone` vigentes, con `[]` o `null` donde corresponda. El [criterio de la ficha](../../apps/web-b2c/src/lib/profileContacts.ts) genera solo la etiqueta pública y, cuando consta, si acepta reservas. Un teléfono de consultas no acredita reservas. «Sin reservas» tiene prioridad en informativos. La adhesión por sí sola no anuncia solicitudes por TAIRET. Si faltan datos, el generador omite el canal anterior.
   - Al cambiar un canal, contrastar el HTML inicial, la descripción tras abrir la ficha y el destino del botón sin enviar mensajes. En [`acceptsReservations`](https://schema.org/acceptsReservations), verificar `true` para reservas admitidas, `false` para «Sin reservas» y ausencia para consultas o datos insuficientes. La ficha cargada usa el detalle vigente. Si cambia el índice, regenerar y publicar el B2C con autorización para actualizar el HTML inicial y las vistas compartidas. Conservar título, UUID y canónica al cambiar solo el canal.
   - Probar «bares con reservas» y «bares sin reservas» en el buscador y los resultados de cada ciudad afectada. Ambos usan la política del índice publicado solo si coinciden ruta, UUID, nombre y ciudad. Un bar con consultas solamente queda fuera de ambos grupos. Al cambiar esta política, incluir el índice actualizado en la misma publicación. «Terraza» y «terrazas» deben encontrar los mismos locales.
   - Para corregir una semana o agenda, pasar ambos campos de horarios juntos. Una actualización parcial informativa que omite ambos conserva el horario anterior. Limpiar valores retirados con `null` o listas vacías según el tipo. Ante una mudanza revisar sede, zona, ambas coordenadas y fiestas asociadas. Al ocultar un local, quitar sus vínculos del programa, regenerar rutas y retirar el local de los índices. Si solo hay bajas se puede entregar una lista vacía al generador.
   - Para HETŪ y PuraPinta, conservar la plantilla de horarios en `content/san-bernardino` junto con el índice de fichas. La lista y el mapa usan esa misma plantilla cuando el resumen de la API no trae una semana fija. Publicar el B2C al modificarla. Comprobar la noche operativa antes y después de las 06:00 en Paraguay, incluido el cambio de mes. Una hora de apertura sin cierre no confirma que el local siga abierto. Al terminar febrero, verificar la próxima semana de PuraPinta antes de extenderla.
   - Al pasar a `affiliated` o `affiliated_active`, regenerar con el modo y el detalle público vigente de la misma sede. Si faltan horarios, agenda, edad o atributos, el generador omite esos datos sin heredarlos de la etapa informativa. Verificar que se mantienen UUID, URL y canónica. Una edición desde el panel no regenera por sí sola el HTML inicial. Si cambia el índice, incluir el B2C en la próxima publicación autorizada.
   - Contrastar la semana habitual con la ficha, incluidos turnos partidos. Mostrar la franja cargada sin añadir «aprox.». Para bares y discotecas informativos, comprobar que «Abierto ahora» corresponda al instante en Paraguay y «Abierto hoy» a la jornada. Probar la apertura, la madrugada y el cierre en tarjeta, mapa y ficha. Mantener la vista abierta durante un cambio de turno, con el mismo reloj en la API de prueba y el navegador. Una apertura sin cierre confirmado no acredita el estado actual.
   - En Sanber, comparar las fechas de Papaya y Amelia con las visibles en su perfil. En las fechas de discoteca el separador « · » distingue la hora de la información del espectáculo. Conservar la etiqueta completa para las entradas por fecha. Solo proyectar el artista por separado si se consulta en la ficha.
3. Desde la raíz, revisar primero las rutas que cambiarían. El segundo comando solo regenera el índice local. Revisar el diff, verificar que las rutas pertenecen a la tanda y probar el B2C. Conservar capturas, fuentes y datos de contacto fuera del índice.

```sh
pnpm -C apps/web-b2c exec tsx scripts/venue-seo.ts /ruta/absoluta/perfiles.json
pnpm -C apps/web-b2c exec tsx scripts/venue-seo.ts /ruta/absoluta/perfiles.json --write
pnpm -C apps/web-b2c test
pnpm -C apps/web-b2c build
```

4. Abrir la URL directa y desde su categoría. Verificar título con ciudad, dirección, imagen, enlaces, tipo de negocio, una sola canónica y una entrada en el sitemap. Probar Atrás, recarga y enlace antiguo. El control de navegador usa una compilación local con `VITE_API_URL=/api` y datos simulados. Ejecutar desde `apps/web-b2c` con `node tests/venue-seo.browser.cjs dist <playwright-core> <chrome>`.
   - Comparar los enlaces por nombre al pie del mapa de cada ciudad con los del HTML inicial. Incluir también las fichas que no están destacadas. Probar nombre, apóstrofos y «boliche» en el buscador. No crear rutas alternativas por apodo.
   - Revisar la categoría de la ciudad y la de Paraguay. El orden inicial de las fichas, sus nombres, ubicaciones y enlaces deben coincidir en HTML y React. Verificar también los enlaces entre categorías, el regreso desde una ficha y que la URL canónica quede sin filtros. Una búsqueda por barrio, «Sanber» o «boliches» no requiere otra página en el sitemap.
   - Comprobar los enlaces de «Bares» y «discotecas» en el texto del pie sin cambiar el selector de Inicio. En las seis categorías, comparar horarios habituales, fechas con año y modalidad de reserva con la ficha. Las aperturas por mes no son una semana permanente. No fijar «abierto ahora» en el HTML inicial.
   - En las tarjetas de discotecas de Sanber, probar la fecha anunciada antes y después de las 06:00 de Paraguay. Conservar solo día y hora, respetar cierres y ocultar la fecha al terminar la agenda. En el buscador, comprobar que los descriptores de la ficha (rooftop, pub irlandés o bar flotante) correspondan a la sede y funcionen combinados con ciudad y filtros de apertura.
   - Cargar la zona confirmada en `location`. Si falta, se usa la dirección publicada solo cuando coinciden ruta, UUID, nombre y ciudad. No convertir coordenadas ni códigos de mapa en barrios. Si la referencia es una ruta, mostrar la ciudad en la tarjeta y omitir la ruta del filtro de zonas. Conservar la dirección en la ficha y en la búsqueda por texto. Al cambiar de zona, dirección o modalidad, regenerar el índice y comprobar la referencia de la tarjeta, la búsqueda y el filtro en móvil y escritorio. Al retirar o mover una sede, revisar también el texto de su categoría en `src/lib/venueCategories.ts`.
   - Para una sede de temporada, revisar descripción, agenda y título al cerrar la fecha anunciada. Regenerar el detalle tras actualizar el perfil. Conservar su URL. En Año Nuevo contrastar sede, ciudad, fecha y hora de Paraguay entre tarjeta, ficha, HTML y datos estructurados. Conservar la fecha sin hora si falta confirmación y separar la edición que se celebra del día de apertura.
   - Al cambiar la temporada, revisar el texto de alcance de la guía y las ciudades incluidas. Probar el enlace de la convocatoria a la guía. Mantener las fiestas archivadas fuera de la guía y del sitemap.
5. Comprobar la [jerarquía pública](../../apps/web-b2c/src/lib/publicSeo.ts) en el HTML y al navegar. Inicio identifica a TAIRET con `WebSite` y su editor `Organization`. En una ficha de local revisar ciudad → categoría → local. En una fiesta revisar Eventos → guía → fiesta. Cada paso apunta a una canónica pública enlazada desde el paso anterior. Al cambiar una sede, verificar también la retirada del vínculo anterior. Mantener filtros, planes, archivos y rutas privadas fuera del sitemap. La convocatoria conserva su propia URL.
   - Desde `apps/web-b2c`, con la misma compilación local y navegador del punto 4, ejecutar `node tests/site-seo.browser.cjs dist <playwright-core> <chrome>`. Comprueba Inicio, enlaces desde campañas, Eventos y la agenda vacía. Para la simulación de cierre usar el directorio de esa compilación y añadir `--closed`. El control de la guía y sus fichas sigue en `tests/holiday-seo.browser.cjs`.
6. Tras una publicación autorizada, anotar en el cierre el estado de cada URL en Search Console, sus impresiones, clics y consultas por local y ciudad. Diferenciar «publicada», «descubierta» e «indexada». Las mediciones del sitio se leen aparte con el permiso de Estadísticas.

### 5. Verificar y cerrar

- **Antes.** Mostrar las diferencias por ficha. Para el B2C ejecutar desde la raíz `pnpm -C apps/web-b2c test`, `pnpm -C apps/web-b2c typecheck` y `pnpm -C apps/web-b2c build`. Revisar el cambio limitado a la tanda. Probar los recorridos afectados con datos de prueba en escritorio y móvil, incluida la primera carga. Explicitar qué se emuló.
- **Publicación.** Respetar la autorización vigente. Verificar de nuevo la base, el destino y los despliegues automáticos. Coordinar cambios compartidos con Events y certificación Bancard. Conservar acceso privado, Auth, checkout, retornos, medición y preferencias de privacidad. Preservar API, panel y worker si están fuera del alcance. Una revisión documental no requiere publicar la web.
- **En el dominio.** Abrir cada URL afectada en sesión nueva, recargar y volver. Revisar listado, búsqueda, ciudad, mapa, imágenes, horarios y enlaces aplicables. Confirmar el destino sin enviar consultas ni comprar. Comparar una ficha intacta del mismo tipo cuando cambie una plantilla compartida. Si algo falla, aislar la ficha, restaurar los valores previos u ocultar el alta según corresponda. Para un fallo común, coordinar la vuelta a una versión compatible y verificarla.
- **Registro.** Aplicar la [plantilla de cierre](REGISTRO_TANDAS_B2C.md#plantilla-de-cierre). Actualizar únicamente los estados y controles autorizados de la planilla después de verificar lo publicado. Conservar fórmulas, enlaces y formatos. Releer los resultados y conciliar los totales. Si hay una diferencia, dejar constancia del estado real y la acción pendiente. No marcar como publicado lo que quedó en preparación.

## Catálogo y convocatoria publicados

El [registro de tandas](REGISTRO_TANDAS_B2C.md) contiene el cierre aceptado desde Sanber. Las siguientes referencias conservan el alcance y las fechas de las entregas anteriores.

| Cierre en producción | Resultado aceptado |
| --- | --- |
| `b5dc54d` · 02/12 | Doce fichas informativas y convocatoria de Navidad y Año Nuevo 2026. Se ocultaron las cinco demos de discotecas autorizadas y se conservaron sus registros, operaciones y membresías. |
| `a4dd0ea` · 02/12 | Siete altas además de las doce existentes. El recibo del catálogo contó 10 bares y 9 discotecas, y el de medios verificó los 93 objetos del lote. Se publicaron las mejoras de rendimiento, carga y preferencias de cookies preparadas en `0cb3866`. |
| `4aa596a` y `54a93ed` | Siete logos con tamaños adaptados a la pantalla. La corrección posterior aisló los avisos de la navegación. El recorrido móvil por un perfil, Eventos y Atrás pasó en producción. |
| `212b8d9` · 03/12 | Dominio canónico `www.tairet.com.py`, 34 documentos prerenderizados y ocho URLs vigentes en el sitemap. La guía de Halloween y sus ocho fiestas permanecen accesibles con `noindex`. El formulario de Fin de Año abrió y cerró en el paso 1 de 4. |

`VERIFIED_RUNTIME` Estas comprobaciones constan en los expedientes de publicación del B2C, incluidos `publicacion-a4dd0ea/catalogo-publicado.json` y `publicacion-212b8d9/cierre.json`. La convocatoria recibe propuestas de organizadores. Cada ficha conserva su canal confirmado o la indicación de que el local no toma reservas. Cada local requiere adhesión y habilitación propias para operar dentro de TAIRET. [Modalidades](LOCALES_INFORMATIVOS.md) · [Estado de la medición](MEDICION_B2C.md)

## Favicon oficial de TAIRET

`VERIFIED_REPOSITORY` El favicon oficial es el símbolo blanco centrado sobre fondo negro opaco. La URL estable es [www.tairet.com.py/favicon.png](https://www.tairet.com.py/favicon.png). La cabecera declara esta misma imagen cuadrada de 256 × 256 px para `icon` y `apple-touch-icon`. Todas las páginas públicas generadas heredan esas dos referencias. [Cabecera del B2C](../../apps/web-b2c/index.html)

El [ICO aprobado](../../apps/web-b2c/public/favicon.ico) contiene exactamente el [PNG oficial](../../apps/web-b2c/public/favicon.png). El panel sirve una copia del mismo ICO en su propio dominio. Para cambios de marca se requiere aprobación expresa. Mantener las URL, verificar las imágenes y actualizar las huellas del [control de compilación](../../apps/web-b2c/scripts/verifyFavicons.ts) solo tras aprobar el nuevo diseño.

El logo transparente `tairet-mark.png` se usa para marca y Twitter. Para WhatsApp, la corrección aceptada en `facaa33` declara `/tairet-social-512.png` como imagen Open Graph de 512 × 512 px. En Inicio se reutiliza esa versión con fondo oscuro para el logo de la organización, de forma que el símbolo blanco conserve contraste sobre resultados claros. El favicon y los flyers de las fichas mantienen sus recursos propios.

Antes de publicar, ejecutar `pnpm -C apps/web-b2c build`. La compilación valida ambos archivos y las cabeceras generadas, incluida `venue-entry.html`. Tras publicar, contrastar los SHA-256 de ambas URL con los del build y revisar las dos etiquetas en el HTML servido por el dominio canónico. La actualización del resultado de búsqueda depende de un nuevo rastreo de Google.

## Navegación móvil y buscador · 13/12/2026

`VERIFIED_RUNTIME` Vercel publicó `c00d6ff` en `tairet.com.py` y `www.tairet.com.py` mediante `dpl_EhFBBBaNXdyYac3wWzy4HAWz1HdR`. La portada conservó los cinco accesos móviles. En Chrome se comprobaron los 19 logos del catálogo, los tres resultados de «Carmelitas» y la apertura de Ko’ape Rooftop desde las sugerencias con toque y teclado. Railway omitió el despliegue de la API y el panel conservó su versión.

`VERIFIED_REPOSITORY` El encabezado y la barra inferior permanecen fijos. Desde `d3e5acd`, un dedo dentro del mapa mueve el plano en ambos ejes. El desplazamiento de página se inicia fuera del mapa. Las sugerencias usan el logo registrado, el tipo y la ciudad de cada ficha. El barrio sigue participando en la búsqueda. [Buscador](../../apps/web-b2c/src/components/discovery/HeaderSearch.tsx) · [Pruebas](../../apps/web-b2c/tests/public-interactions.browser.mjs)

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

En móvil, Inicio, Ciudades, Mapa, Eventos e Información comparten una única barra. El footer de escritorio y sus grupos desplegables en Información móvil siguen la organización del sitio público. Hasta 760 px, Información reúne los grupos plegables. Desde 761 px, el pie se muestra en columnas, también en las páginas de zonas próximas. «Ver todos» mantiene la ciudad elegida al abrir Bares o Discotecas. Conserva el encabezado y la navegación inferior activos. En escritorio se vuelve con «Volver» junto al título y en móvil con la X. También funcionan Escape y Atrás. Las tarjetas de Asunción se recorren con puntos o deslizando. Con dos o más promociones vigentes, la fila se desplaza en bucle a 28 píxeles por segundo mientras esté visible, tanto en escritorio como en móvil. Una sola promoción permanece fija. Los lectores de pantalla y el recorrido con Tab encuentran cada promoción una vez. Se pueden recorrer deslizando o con el teclado. La fila mantiene el ritmo al pasar el mouse sobre las tarjetas. Se puede arrastrar con el mouse o deslizar con el dedo. La rotación continúa desde la posición elegida al soltar y se pausa mientras un enlace tenga foco. Respeta la preferencia de movimiento reducido.

El mapa local admite rueda centrada en el cursor, arrastre, pinza y teclado. Durante un gesto reutiliza la cartografía ya dibujada mientras cubra la vista y vuelve a dibujarla a resolución nativa al terminar. Los botones de zoom se muestran en escritorio. En móvil la pinza permite acercar y alejar. La ruta Mapa aprovecha el alto disponible entre el encabezado y la barra inferior. La ampliación conserva la escala elegida. Las ubicaciones y la atribución cartográfica proceden de las mismas fuentes de la ficha.

Al entrar a Asunción, las tarjetas aparecen en secuencia al llegar al área visible. La preferencia de movimiento reducido muestra directamente su contenido. La tarjeta «Asunción no duerme» de Inicio enlaza a la ciudad desde toda su superficie. La portada de Inicio rota sus tres fotografías cada tres segundos mientras sea visible. Inicio y Asunción priorizan la primera foto de la ruta y sirven variantes AVIF de las fotos aprobadas según el tamaño de pantalla, con WebP como alternativa. La transición espera a que la siguiente imagen esté decodificada. Al abrir un bar o una discoteca, una espera prolongada de datos muestra la marca. La foto principal tiene prioridad y su propio estado de carga y error. Los datos y el contacto se pueden consultar mientras la imagen se descarga.

### Cartografía local

En la candidata local, los mapas de Asunción y San Bernardino cubren 8 columnas por 10 filas. Las dos filas adicionales al norte y al sur de cada ciudad proceden del extracto OpenFreeMap `20261214_190122_pt`. La cobertura en el nivel 14 es 5567–5574 y 9377–9386 para Asunción, 5581–5588 y 9378–9387 para San Bernardino. El encuadre respeta los cuatro límites incluso con el zoom mínimo. El detalle del área central de Asunción conserva sus coordenadas originales.

Las 48 teselas de calles, áreas verdes y agua proceden del extracto OpenFreeMap `20261101_080013_pt` del HTML aprobado. Corresponden al nivel 14 de Web Mercator, columnas 5567–5574 y filas 9379–9384. A partir del nivel 15 se cargan por zona las huellas de edificios de 20 teselas locales del extracto `20261122_124456_pt`, columnas 5568–5572 y filas 9380–9383. El zoom de detalle llega al nivel 18. La cámara permite volver al establecimiento seleccionado. La vista general usa geometría simplificada para la escala de ciudad. Al llegar al nivel 14 se leen sólo los sectores visibles de calles, con sus coordenadas originales. Los nombres y sus anclajes son los mismos en ambas vistas.

En móvil, los créditos se leen justo debajo del mapa. En escritorio aparecen al abrir el mapa y se pueden volver a consultar desde el botón de información. [Guía de atribución para mapas interactivos](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines#Interactive_maps)

Los datos derivados conservan la licencia ODbL 1.0 y la atribución a OpenStreetMap, OpenMapTiles y OpenFreeMap. Las utilidades de preparación leen archivos locales y no se ejecutan en el navegador. [Licencia de los datos](https://www.openstreetmap.org/copyright) · [Esquema de OpenMapTiles](https://openmaptiles.org/docs/schema/) · [Preparación del plano](../../apps/web-b2c/scripts/prepare-asuncion-map.py) · [Preparación de edificios](../../apps/web-b2c/scripts/prepare-asuncion-buildings.mjs)

## Incorporar establecimientos informativos

Seguir el [procedimiento de tandas](#tandas-informativas) y la [operación del cargador](LOCALES_INFORMATIVOS.md#cargar-una-ficha). Para recuperar una ficha oculta, comprobar primero su identidad y usar la misma fila.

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
