# SEO de TAIRET · Guía del B2C

Usá esta guía para retomar el trabajo de búsqueda orgánica. Antes de editar, leé el [índice de contexto](../CONTEXT_INDEX.md), el [manual de la web](../bars/MANUAL_WEB_B2C.md) y el [último cierre](../bars/REGISTRO_TANDAS_B2C.md). Identificá la versión que sirve el dominio, el objetivo del cambio y una página comparable que deba permanecer igual.

## Estado de referencia

**Publicado · `VERIFIED_RUNTIME` al 01/01/2027, 13:15 de Paraguay.** El B2C sirve `fa245f1`. Hay 22 locales informativos y seis categorías. El [sitemap oficial](https://www.tairet.com.py/sitemap.xml) contiene 34 URL. La guía, 16 fiestas de Año Nuevo y 11 de Navidad se conservan en archivo y quedan fuera del sitemap. Estos números corresponden a ese corte y cambian con cada tanda.

**Etapas 14.3.1 a 14.3.3.** Se publicaron las descripciones de [Chinchilla](https://www.tairet.com.py/bar/chinchilla), [Cé La Vie](https://www.tairet.com.py/club/ce-la-vie) y [Ko’ape Rooftop](https://www.tairet.com.py/bar/koape-rooftop) según los servicios de cada ficha. La medición por intención está en el repositorio y se ejecuta fuera del sitio. Se conservan títulos, diseño, URL y modalidades comerciales. El próximo rastreo de Google y el efecto sobre los clics siguen pendientes de verificación.

## Qué se hizo

La tabla resume los [cierres registrados](../bars/REGISTRO_TANDAS_B2C.md) de diciembre de 2026. Cada SHA identifica la versión publicada del B2C. El historial de febrero se conserva en el [plan inicial](SEO_ROLLOUT_PLAN.md) y el [procedimiento de dominio](SEO_FASE3_RUNBOOK.md).

| Etapa | Fecha y versión | Alcance |
| --- | --- | --- |
| Base | 25/12 · `d6e8c4d` | Perfiles con HTML inicial, canónica, imagen y datos estructurados. |
| 1 | 26/12 · `f22f0e8` | Separación de horarios y agenda de discotecas. Archivo de Navidad con enlaces y planes conservados. |
| 2 | 26/12 · `b793989` | Directorios por nombre y coherencia del estado de apertura. |
| 3 | 26/12 · `227aa78` | Categorías por ciudad y tipo, buscador y distinción entre reservas y consultas. |
| 4 | 26/12 · `647218e` | Guía, fichas de fiestas, datos de evento, sedes y navegación. |
| 5 | 26/12 · `f6da390` | Identidad del sitio, encabezados y rutas de navegación en datos estructurados. |
| 6 | 27/12 · `8acd92e` | Carga selectiva de imágenes y módulos, mapa diferido y miniaturas de la guía. |
| Categorías | 27/12 · `756a73c` | Listados, horarios, agenda de Sanber y ubicación de Papaya Park. |
| 7 | 27/12 · `9d1397a` | Atribución en GA4, clics a ticketeras externas y control del dominio de Meta. |
| 8 y 9 | Seguimiento y preparación | Revisión de medición e indexación y preparación de altas de locales. Sin versión propia atribuida en el registro. |
| 10 | 28/12 · `e5e8e72` | Búsqueda por día, horarios de las fichas y canónica de los listados filtrados. |
| 11.3 y 11.4 | 28/12 · `90e95f9` | Enlaces, atributos confirmados y búsquedas por artista y fecha en Sanber. |
| 11.5 | 28/12 · `8717b6b` | Búsquedas por nombre y secciones confirmadas de cada perfil. |
| 11.6.1 y 11.6.2 | 28/12 · `d4e1866` | Identidad institucional en Qué es TAIRET y atribución de fuentes externas. |
| 12.3 | 29/12 · `e417c0f` | Descripciones adaptadas a las secciones disponibles al cambiar la modalidad del local. |
| 13.1 y 13.2 | 30/12 · `c0f857d` | Textos de categorías nacionales y locales y enlaces entre ciudades, categorías y perfiles. |
| 13.3 | 31/12 · `4a79b61` | Fecha del último cambio sustancial por URL en el sitemap. |
| 14.1 y 14.2 | Investigación | Inspección de URL, solicitudes prioritarias y análisis por búsqueda, destino y dispositivo. |
| 14.3.1 y 14.3.2 | 31/12 · `83b2a78` | Plantilla de descripción y tres variantes. No se cambian los títulos ni el diseño. |
| 14.3.3 | 31/12 · `83b2a78` | Comparación de consultas por intención a partir de CSV de Search Console. |
| 14.4.1 a 14.4.3 | 31/12 · `3155269` | Zonas de bares de Asunción, búsqueda de servicios y medición por zona e intención. |

Las tareas de inspección, análisis y retirada de resultados en las etapas 11 y 12 se siguen por URL y fecha de observación. Una solicitud a Google puede quedar en cola aunque el sitio ya esté publicado.

## Qué mantener en cada tanda

- **Identidad.** El dominio canónico es `https://www.tairet.com.py`. Conservá UUID, tipo, slug y ruta cuando un local se adhiera. Las páginas de país comparan ciudades. Los listados locales responden a su ciudad. Los filtros conservan la canónica de la categoría.
- **Perfiles.** Seguí el [procedimiento de actualización de perfiles](../bars/POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores). Verificá en la ficha cada servicio que se menciona. Una consulta por WhatsApp, una reserva externa y una reserva dentro de TAIRET son modalidades distintas. Conservá «Sin reservas» cuando corresponda. Evitá teléfonos, precios variables, cupos y promociones en los metadatos.
- **Fiestas.** Separá sede permanente, noche especial, [guía pública](https://www.tairet.com.py/fin-de-ano/guia) y [convocatoria](https://www.tairet.com.py/fin-de-ano). Respetá las [reglas de la tanda](../bars/POSTLANZAMIENTO_B2C.md#tandas-informativas), los horarios de Paraguay, el cruce de medianoche y los vínculos confirmados. Al archivar una jornada, conservá URL y código de plan, verificá `noindex` y retirá las acciones de venta y el marcado de evento activo.
- **HTML y React.** Compará el [documento inicial](../../apps/web-b2c/publicPageEntries.ts), los [metadatos](../../apps/web-b2c/src/lib/publicSeo.ts), la [cabecera al navegar](../../apps/web-b2c/src/lib/publicPageHead.ts) y los [datos de las fiestas](../../apps/web-b2c/src/lib/holidaySeo.ts). Revisá título, H1, descripción, canónica única, imagen social y JSON-LD al entrar directamente, recargar y volver desde otra página.
- **Sitemap.** Contrastá `dist/sitemap.xml` con la versión pública. Cada ruta indexable debe aparecer una sola vez. Revisá [las fechas por ruta](../../apps/web-b2c/scripts/sitemapDates.ts) de las fichas y listados que cambiaron de forma sustancial. Usá el día civil de la publicación comprobada en Paraguay. Si falta evidencia, omití la fecha, como en la agenda dinámica de Eventos. Una compilación o un rastreo no justifican cambiarla.

## Cómo medir y decidir

1. **Definí la pregunta.** Separá el nombre de un local, la marca TAIRET, las categorías genéricas y la demanda estacional. Registrá la consulta, URL, país, dispositivo, período y versión de referencia. Un resultado de fiesta puede aparecer al buscar una discoteca.
2. **Revisá la lectura de Google.** Anotá por separado el envío del sitemap, la última lectura, la solicitud de rastreo, la indexación y la canónica elegida. Compará el título del HTML rastreado con el vigente y, cuando puedas observarlo, con el que aparece en la búsqueda. Google puede elegir otro título o fragmento. Antes de reintentar, revisá la vigencia y evitá repetir solicitudes aceptadas.
3. **Compará segmentos equivalentes.** El CTR es `100 × suma de clics / suma de impresiones`. Sin impresiones, dejá el CTR sin dato. No sumes las filas de varias URL para estimar usuarios o el total de la propiedad. Mantené aparte las búsquedas con «near me» para medir cuánto pesan. Su origen sigue sin determinar.
4. **Contrastá la intención posterior.** En [GA4 y medición del B2C](../bars/MEDICION_B2C.md), separá sesiones de Google orgánico de pauta, Instagram y referidos. Un clic de contacto indica intención. Para confirmar una reserva hace falta evidencia aparte. Respetá el consentimiento y bloqueá los envíos reales durante las pruebas.
5. **Evaluá una variable por vez.** La propuesta inicial es observar 14 días completos comparables antes y después del rastreo actualizado y ampliar a 28 si hay poca muestra. Separá feriados, cambios de posición y períodos de temporada. Si cambia la mezcla de búsquedas, dejá el efecto del texto como inconcluso.

## Descripciones por servicio

Los formatos de prueba se eligen por ruta en `profileLeads` de [publicSeo.ts](../../apps/web-b2c/src/lib/publicSeo.ts). La ruta elige la redacción. El [índice de fichas](../../apps/web-b2c/scripts/venue-seo.ts), el canal de reservas y las [secciones públicas](../../apps/web-b2c/src/lib/profileTopics.ts) determinan qué se puede decir. El texto para buscadores se comparte con Open Graph y Twitter. La descripción visible y el JSON-LD del establecimiento conservan el texto del local.

| Caso | Cuándo se menciona |
| --- | --- |
| Chinchilla y Ko’ape Rooftop | La carta debe figurar en la galería, con horarios y un canal real de reserva por WhatsApp. Se usan las referencias geográficas confirmadas de cada ficha. |
| Cé La Vie | Mencionar entradas y mesas solo si existe la sección correspondiente. La noche y la edad dependen del horario y del requisito de ingreso informados. |
| Cambio de canal o adhesión | Volver al resumen basado en datos vigentes. Una reserva directa requiere que la ficha permita solicitarla. Un teléfono de consultas no alcanza. |
| Entradas, Free Pass y mesas | Comprobar modalidad, identidad y catálogos públicos. Una sección con información no acredita cupo, precio vigente ni permiso de venta. No prometer que se puede comprar o solicitar un pase por el mero hecho de que exista una ficha. |

Si el texto del bar es largo, preservar la mención de su carta y el canal confirmado sin recortar frases. El presupuesto de 160 caracteres es editorial. Google puede [elegir otro fragmento](https://developers.google.com/search/docs/appearance/snippet?hl=es) según la consulta. Para retirar una variante, quitar su entrada en `profileLeads` y volver a comprobar las tres etiquetas, la navegación y las páginas de control.

## Medición local por intención

1. En Search Console, elegí la propiedad de TAIRET, búsqueda Web, país y período. Si analizás móvil y escritorio, exportalos por separado. Filtrá **Página exacta** por la URL canónica. Activá clics, impresiones y posición. Exportá la tabla de **Consultas** en CSV UTF-8, un período por archivo. Conservá los datos privados fuera de Git.
2. Desde la raíz, ejecutá el [clasificador](../../apps/web-b2c/scripts/seo_ctr.py) con Python 3.9 o posterior. Sustituí los archivos de ejemplo por tus rutas locales. Omití `--previous` si solo hay un corte.

```sh
python -B apps/web-b2c/scripts/seo_ctr.py actual.csv --page /discotecas --previous anterior.csv
python -B -m unittest discover -s apps/web-b2c/tests -p test_seo_ctr.py
```

3. El mismo comando sirve para perfiles como `/bar/chinchilla`. Si combinás filas de exportaciones con los mismos filtros, añadí una columna `Página` con la URL de cada fila y omití `--page`. Cada pareja de consulta y página debe ser única. La herramienta acepta cabeceras en español o inglés y coma o punto y coma. No uses filas de totales, la tabla de páginas, varios períodos en una misma tabla ni un resumen ya agrupado.
4. El JSON incluye `actual` y, cuando corresponde, `anterior`. Por ruta, `total` contiene las filas aportadas y `segmentos` las separa por prioridad. Primero «near me», después «tairet» exacto, términos genéricos seleccionados, nombres del catálogo y alias reconocidos, intención de apertura y otras consultas. Una marca con «hoy» cuenta solo como marca. Las coincidencias por palabra pueden ser ambiguas. Revisá los alias al cambiar el catálogo y conservá la misma versión del clasificador para ambos cortes.
5. Se pondera la posición por impresiones sobre los valores exportados, que Google puede entregar redondeados. Si falta posición en una fila con impresiones, el resultado queda sin dato. El CTR se recalcula. Un segmento sin impresiones no equivale a un CTR del 0 %. Compará siempre filas equivalentes. La [tabla de rendimiento](https://support.google.com/webmasters/answer/7576553?hl=es) puede ser parcial.

Para guardar un informe en PowerShell, elegí una carpeta privada fuera del repositorio. Sustituí los nombres por los CSV exportados y conservá cada corte con su período y dispositivo.

```powershell
python -B apps/web-b2c/scripts/seo_ctr.py "$HOME/actual.csv" --page /bar/chinchilla --previous "$HOME/anterior.csv" | Set-Content -Encoding utf8 "$HOME/ctr-chinchilla.json"
```

## Bares de Asunción · 14.4.1 a 14.4.3

**Cobertura.** En las tarjetas, los filtros y el mapa, usar la zona de salida que identifica la sede. En la ficha mostrar el barrio confirmado y la dirección exacta. Mantener los nombres, ID, URLs y pines. La [categoría local](https://www.tairet.com.py/asuncion/bares) y la nacional usan la misma zona. San Bernardino conserva la ciudad en la tarjeta.

- Ko’ape Rooftop usa **Félix Bogado**, la zona indicada en la dirección del [Edificio Zenith](https://www.abc.com.py/edicion-impresa/suplementos/comercial/inauguracion-edificio-zenith/2020/11/28/se-inauguro-el-primer-edificio-work-living-del-paraguay/).
- Mala Vecina muestra **Zona Shopping del Sol** al explorar. «Zona» indica cercanía. El local está en **Ycuá Satí**, en [Austria 1688](https://map.grandparaguay.com/es/asuncion/lugares/gastronomia/mala-vecina/), segundo piso de 1688 Resto. La referencia de barrio se contrastó con el pin y la [cartografía del INE](https://geonode.ine.gov.py/catalogue/csw_to_extra_format/04b32266-3850-4b06-9873-f43d4910eda9/asuncion-barrios-y-localidades.html). Comprobar también «Ykua Sati», «Shopping del Sol», la calle y los enlaces filtrados por el barrio anterior.
- **Carga.** La ubicación del establecimiento tiene prioridad. Para un bar informativo sin zona en la API, elegir una etiqueta aprobada en `discoveryAreas` del [generador del índice](../../apps/web-b2c/scripts/venue-seo.ts). Usar `discoveryArea` para esa etiqueta y `district` solo cuando se haya verificado un barrio distinto. Estos campos corresponden a la proyección del B2C. Omitirlos en el JSON del cargador de base de datos.
- Regenerar el índice con cada cambio. Una nueva zona del local, un cambio de sede o la adhesión descartan la referencia editorial anterior. Pasar `discoveryArea: null` para retirarla con su barrio. Revisar las dos categorías, el buscador general, el filtro, el mapa, la ficha y el destino de «Cómo llegar». Mantener la canónica de la categoría en los filtros.
- Comprobar «bares en Asunción con carta», «coctelería», «bares con patio», «terrazas con reserva» y «sin reservas» con y sin horario. La carta requiere una galería informativa con menú, los cócteles un atributo y el patio una mención afirmativa en la descripción. Conservar las condiciones de entradas y mesas de discotecas.

**Medición.** Usar las mismas exportaciones y filtros del procedimiento anterior. El parámetro es opcional.

```sh
python -B apps/web-b2c/scripts/seo_ctr.py actual.csv --page /asuncion/bares --previous anterior.csv --asuncion-bars
```

Cada período mantiene la serie de 14.3 y agrega `bares_asuncion` en las rutas elegibles. En `/bares` se exige una mención de Asunción, Asu o una zona reconocida. La zona proviene de la consulta, nunca del domicilio de la ficha. `sin_zona` y `varias_zonas` evitan adjudicar una búsqueda a un barrio arbitrario. Se excluyen del desglose consultas de TAIRET, proximidad y otros destinos identificados. Revisá manualmente los nombres ambiguos.

Leé `zonas`, `intenciones` y `por_zona` por separado. Cada fila elegible cuenta una sola vez por eje, según la primera intención de `BAR_INTENTS`. Por ejemplo, «carta y reservas» cuenta como carta. No sumes los tres ejes. Un grupo ausente indica que no hay filas clasificadas en la muestra. No permite inferir que nadie buscó ese término.

**14.4 · `VERIFIED_RUNTIME` · 31/12/2026.** La publicación `3155269` conserva títulos, canónicas, descripciones, H1 y JSON-LD en la comparación de 93 documentos con `838573e`. Cambiaron el contenido inicial y la fecha de tres páginas, `/bares`, `/asuncion/bares` y `/bar/mala-vecina`. Se adaptó el selector a zonas largas. Las 49 URL del sitemap, las búsquedas, los filtros, el mapa y la vuelta desde la ficha se verificaron en el [cierre](../bars/REGISTRO_TANDAS_B2C.md). Las 62 filas históricas de nueve rutas conservaron la serie anterior. Para medir el efecto de 14.4 se requieren períodos comparables tras el rastreo.

## San Bernardino · 14.5.1 a 14.5.3

**Publicación · 31/12/2026 · `693ee0c`.** Se conservan títulos, rutas, enlaces internos y estructura visual. La ciudad orienta hacia los dos listados. La categoría local de discotecas asocia fecha, apertura y artista en el HTML inicial. En bares se indexan solo planes acreditados por la descripción y los atributos visibles. «Admite mascotas» y «Tiene mesa de pool» se comprueban en las notas públicas de la sede. Evitar inferir reservas de un teléfono de consultas.

- **Programación.** Contrastar la sede en Locales de Sanber y cada actuación en Otras fechas. En la [plantilla de Amelia](../../apps/web-b2c/content/san-bernardino/sanber-amelia.json) cargar una línea por noche. El primer separador « · » distingue apertura de programación. Un show de madrugada con fecha civil explícita se encuentra también por artista y fecha del show. Solo hay una noche de servicio. El 06/02 de Amelia es un anuncio de cierre sin horario ni destino confirmado.
- **Vigencia.** Asociar cada noche al [enlace externo de la misma sede y fecha](../../apps/web-b2c/src/components/club-profile/clubTicketLinks.ts). Revisar por separado tarifas y mesas. Los paquetes de apertura de Amelia solo aplican al 02/01. La cartelera interactiva retira enlaces, afiches fechados y acciones al cambiar la jornada en Paraguay. El corte de las 06:00 no representa el cierre del local. El HTML estático documenta el calendario con año, sin afirmar disponibilidad. Al cerrar la temporada revisar el texto, retirar enlaces caducos y regenerar el índice. No reutilizar datos editoriales en perfiles adheridos.
- **Horarios.** PuraPinta usa turnos con mes y año explícitos. Cada rango se limita al mes correspondiente. Villa Aurora sigue con semana de temporada sin fecha final y HETŪ con apertura de jueves a sábado sin cierre confirmado. Ninguno de estos dos genera horarios anuales. Kessel mantiene el sábado partido.
- **Control.** Probar «Papaya fechas», «boliches Sanber enero», «Lauta 3 de enero», «FMK 16/01», «dónde merendar en Sanber», «vista al lago» y «pet friendly». Verificar el regreso al listado, los destinos por fecha y la transición de jornada. Comparar con Asunción y un perfil adherido.

**VERIFIED_REPOSITORY · Validación local sobre `1105754`.** Se compararon 93 documentos y las 49 URLs del sitemap. Se verificaron 192 pruebas unitarias, 32 escenarios SEO de navegador y los recorridos de las fichas y categorías en Chromium a 390, 768 y 1440 px y WebKit a 390 px. Las consultas se probaron con datos locales y las fechas con reloj simulado. Sin verificación física ni evidencia de resultados nuevos en Google. El lint global reproduce los seis errores y diez advertencias de la base. El análisis de los archivos modificados pasó.

**VERIFIED_RUNTIME · 31/12/2026.** Pasaron los controles de 49 páginas y 124 comprobaciones de navegación y contenido en el sitio público. [Cierre de la tanda](../bars/REGISTRO_TANDAS_B2C.md). En futuras actualizaciones, conservar identidad, visibilidad, coordenadas y medios. Regenerar el índice desde el detalle completo, revisar los destinos y actualizar las fechas del sitemap solo donde corresponda al cambio efectivo.

## San Bernardino · 14.5.4 y cierre de Fin de Año

**01/01/2027 · `fa245f1`.** [La Carossa](https://www.tairet.com.py/bar/sanber-la-carossa) y [TAO × Bruja](https://www.tairet.com.py/club/sanber-tao) completan cinco bares y tres discotecas de Sanber. [Registro y recuperación](../bars/REGISTRO_TANDAS_B2C.md).

- Para una [programación sin horario](../../apps/web-b2c/src/lib/clubPosterDates.ts), comprobar la identidad informativa de la sede y el afiche vigente. Cargar las fechas y los artistas anunciados, dejar la hora vacía y regenerar el índice. Probar «FARO 16/01» y «FARO 09/01». Una noche anunciada permite encontrar el local por fecha. No acredita que esté abierto, que tenga entradas a la venta o que exista un evento independiente. Al terminar el ciclo, revisar la descripción, la programación y los medios antes de regenerar las páginas.
- En el bar, conservar el turno excepcional del 01/01 y el inicio del horario de verano del 02/01 en el HTML de la ficha y las categorías. No proyectar la semana estacional como horario anual. Si cambia el régimen, revisar tanto el horario de la sede como la excepción.
- Al cerrar la última noche confirmada en [calendar.ts](../../apps/web-b2c/src/components/yearEnd/guide/calendar.ts), probar el modo `--closed` de los controles SEO. Verificar portada, guía, planes compartidos y fichas por URL directa. Las páginas archivadas conservan canónica y códigos, llevan `noindex` y salen del sitemap. El cambio del índice de Google depende de un rastreo posterior.

## Control y continuidad

Antes de publicar, repetí los [controles del manual](../bars/MANUAL_WEB_B2C.md#5-antes-de-publicar) en la versión revisada, con datos simulados y recorridos afectados y de control. Distinguí celular físico, emulación y escritorio. Con autorización, seguí el [cierre de publicación](../bars/MANUAL_WEB_B2C.md#6-publicar-y-cerrar), preservá el panel, API, worker, Auth, checkout y retornos, y registrá la versión observada en ambos dominios.

Para 14.3, contrastá [las pruebas de perfiles](../../apps/web-b2c/tests/venue-seo.browser.cjs) y [las pruebas de SEO](../../apps/web-b2c/tests/public-seo.test.ts) con la versión de referencia. Solo se esperan descripciones distintas en las tres fichas. Verificá una retirada de servicios y usá como controles Papaya, Wynwood y Los López. Se conservaron las fechas del sitemap porque el contenido visible y los datos estructurados siguen iguales.

**Verificación local · `VERIFIED_REPOSITORY` · 31/12/2026.** Sobre la base `11a57ed` se contrastaron 93 documentos HTML y el sitemap. En las tres fichas solo cambiaron los resúmenes de búsqueda y de redes. Se verificaron entrada directa, navegación, recarga, vuelta, retirada de servicios, variantes de adhesión y comparación visual en escritorio y dispositivos emulados. Las pruebas con datos locales no demuestran un cambio de CTR en Google.

Para la próxima revisión, mantené los resultados de Search Console y las exportaciones privadas fuera de Git. Anotá fecha, URL, cambio puntual, lectura anterior y posterior, controles, límites y decisión de conservar o revertir. Quedan pendientes la evaluación de 14.3 y 14.4, las altas verificadas de Asunción (14.4.4), la temporada de Sanber (14.5) y la transición de fin de año (14.6). La transición requiere confirmar el último cierre de la jornada.
