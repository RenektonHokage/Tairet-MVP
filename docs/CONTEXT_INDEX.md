# TAIRET · Contexto técnico canónico

Para búsqueda orgánica, consultá la [guía de SEO del B2C](seo/SEO_B2C.md). Separa las publicaciones verificadas, las pruebas locales y el seguimiento en Search Console.

El catálogo informativo tiene corte del **31/12/2026**, hora de Asunción. Las demás áreas conservan su corte del **04/12/2026** salvo fecha indicada. Para la web pública, comenzar por el [manual de cambios y publicación](bars/MANUAL_WEB_B2C.md) y el [último cierre verificado](bars/REGISTRO_TANDAS_B2C.md). Para cargas, consultar además el [procedimiento de tandas](bars/POSTLANZAMIENTO_B2C.md#tandas-informativas).

| Área | Último cierre aceptado | Alcance operativo |
| --- | --- | --- |
| [TAIRET informativo y Fin de Año](bars/POSTLANZAMIENTO_B2C.md#tandas-informativas) | `3155269` · 20 locales, 14 en Asunción y 6 en San Bernardino. Son 9 bares y 11 discotecas. La guía muestra 16 fiestas de Año Nuevo en una misma noche (31/12 y 01/01) y conserva 11 de Navidad en archivo. | Contactos y destinos externos. Convocatoria separada de la guía. Las cargas son informativas. Halloween y Navidad permanecen como archivo con `noindex`. |
| [Bares](bares/CURRENT_STATE.md) | B-01 a B-03 publicados. El ensayo privado de QA cubrió una reserva y tres correos. | Primer piloto comercial con un bar real pendiente. El titular de TAIRET está diseñando el panel definitivo. |
| [Discotecas](discotecas/CURRENT_STATE.md) | Perfiles informativos publicados. El ensayo de entradas pagadas de D’Lirio corresponde a Bancard Staging. | El titular de TAIRET está diseñando el panel definitivo de Discotecas. |
| [Free Pass individual](discotecas/CURRENT_STATE.md#free-pass-individual--publicación-y-ensayo-del-03122026) | Migración 056 y versión `9059aa3` publicadas. Ensayo sintético en producción aprobado el 03/12. | Club de ensayo oculto y ticket inactivo al cierre. Los cupos y la habilitación de clubes reales requieren su propia decisión. |
| [Events](events/CURRENT_STATE.md) | Panel de organizador R2.2 y perfil público R1.1 publicados en `9cf684c5`. | R5 cerrado. La primera edición comercial y sus ventas siguen pendientes. |
| [Access Core](access-core/CURRENT_STATE.md) | Último cierre de producto propio `9E.5B4B`. Un worker compartido atiende la primera entrega de Local y Events bajo la continuidad acordada. | B6 y B7 siguen bloqueados y requieren autorización separada. |
| [Medición pública](bars/MEDICION_B2C.md) | Desde el 28/12, GA4 reconoce tres orígenes adicionales y normaliza `ig`. Se conservan las acciones por fiesta y los clics a ticketeras externas. | Meta restringido a tairet.com.py y sus subdominios, con permiso publicitario independiente. El cierre distingue emisiones interceptadas de recepciones reales. |
| [Bancard Pago Ocasional](events/OPERACION_COMERCIAL.md#certificación-de-pago-ocasional) | R1 aceptada. Acceso privado R2 implementado y comprobado en local sobre `7583cdb2`. | Pendientes la publicación de R2, la disposición privada de claves, el cotejo del Portal y la autorización de operaciones. Los cobros comerciales siguen cerrados. |

**Cómo leer la evidencia.** `VERIFIED_REPOSITORY` identifica código, objetos o relaciones Git comprobados. `VERIFIED_RUNTIME` va acompañado del entorno, la fecha y la observación concreta. Cuando procede de un recibo archivado, la fecha es la del ensayo o despliegue. `REPORTED` identifica la constancia humana y `UNKNOWN` significa **NO VERIFICADO**. Un resultado de ensayo conserva su vertical, revisión y entorno. La [política documental](DOCUMENTATION_STATUS_POLICY.md) y [AGENTS.md](../AGENTS.md) rigen la actualización al siguiente hito material.

## Publicaciones de referencia

`VERIFIED_RUNTIME` El 01/01/2027 a las 13:15 de Paraguay se comprobó `fa245f1` en ambos dominios. San Bernardino suma La Carossa y TAO × Bruja, con ocho locales informativos. La guía y las 27 fiestas de fin de año están archivadas. [Cierre 14.5.4](bars/REGISTRO_TANDAS_B2C.md) · [Guía SEO](seo/SEO_B2C.md).

`VERIFIED_RUNTIME` El 31/12/2026 a las 20:53 de Paraguay quedó publicado `693ee0c`. SEO 14.5.1 a 14.5.3 comprende la ciudad y categorías de Sanber, la agenda de Amelia y Papaya, las búsquedas de bares y los horarios de temporada. [Cierre de la tanda](bars/REGISTRO_TANDAS_B2C.md) · [Guía SEO](seo/SEO_B2C.md).

`VERIFIED_RUNTIME` El 31/12/2026 a las 18:29 de Paraguay se publicó `3155269` en el B2C. SEO 14.4.1 a 14.4.3 distingue las zonas de salida de la dirección exacta, amplía las búsquedas de bares y permite medir intención por zona. [Guía de SEO](seo/SEO_B2C.md) · [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 31/12/2026 a las 16:34 de Paraguay se publicó `83b2a78` en el B2C. Las etapas 14.3.1 a 14.3.3 actualizan las descripciones de Chinchilla, Ko’ape Rooftop y Cé La Vie e incorporan la medición por intención fuera del sitio. [Guía de SEO](seo/SEO_B2C.md) · [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 31/12/2026 a las 13:33 de Paraguay se publicó `9529e5b` en el B2C. La guía mantiene 16 fiestas. Se actualizaron diez fichas y se aclaró la sede de Vértigo. Boticario y Zazil dejan de mostrar el retiro de vouchers a las 16:00 y pasan a venta en puerta sin precio a las 21:00. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 31/12/2026 a las 01:54 de Paraguay se publicó `4a79b61` en el B2C. SEO 13.3 conserva las 49 URLs del sitemap y añade fechas verificadas a 48. La agenda dinámica de Eventos sigue sin fecha. Google confirmó el reenvío y aún mostraba la lectura del 30/12 al cierre. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 29/12/2026 a las 15:33 de Paraguay se publicó `27d985c` en el B2C. El Último Mordisco abre el 31/12 a las 23:30, OX el 01/01 a las 00:00. Se actualizaron Wynwood, los vencimientos, favoritos, planes y búsqueda. Sigue pendiente el flyer de Vértigo. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 29/12/2026 a las 15:16 de Paraguay se publicó `e417c0f` en el B2C. SEO 12.3 alinea la descripción y los horarios con las secciones disponibles de cada perfil. Se conservaron los títulos y las URLs de los 20 locales. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 29/12/2026 a las 12:10 de Paraguay se publicó `5dcb0ec`. Se actualizaron seis fiestas. COVER abre el 31/12 a las 23:59. Vértigo pasó a Terraza D’Lirio y su flyer anterior queda pendiente de reemplazo. [Cierre y recuperación](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 28/12/2026 a las 20:41 de Paraguay se publicó `9f31899`. Cinco bares ocultos sin eliminar sus registros y una fiesta de Año Nuevo retirada de la guía. 49 URL en el sitemap. [Cierre y recuperación](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 28/12/2026 se publicaron 11.6.1 y 11.6.2 con `d4e1866`. A las 19:25 de Paraguay se comprobó `ef7868e` con la corrección del domingo de Chinchilla. Se conserva la URL de Qué es TAIRET y se incorpora al sitemap, que contiene 55 páginas. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 28/12/2026 a las 17:48 de Paraguay se publicó `8717b6b`. SEO 11.5 del B2C. Búsquedas por nombre y servicios verificados, metadatos de las 25 fichas y las mismas 54 URL del sitemap. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 28/12/2026 a las 17:10 de Paraguay se publicó `90e95f9`. SEO 11.3 y 11.4 del B2C. Seis categorías, búsqueda de locales por características y fechas, artistas y horarios de temporada de Sanber. Se conservan las 54 URL del sitemap. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 28/12/2026 a las 15:00 de Paraguay quedó vigente `9840ad5`. Reservas en los 14 bares, seis correcciones de datos y las mismas URLs y modalidades informativas. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 28/12/2026 a las 13:06 de Paraguay se publicó `e5e8e72`. Etapa 10 del B2C. Búsqueda por día, tarjetas simplificadas y 74 turnos semanales estructurados en 19 fichas. Sin cambios de catálogo ni de permisos comerciales. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 27/12/2026 a las 19:40 de Paraguay se publicó `9d1397a`. Etapa 7 de medición del B2C. Sin cambios de campañas, catálogo ni permisos comerciales. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 27/12/2026 a las 15:12 de Paraguay se verificó `756a73c` en www y dominio raíz. Seis categorías de bares y discotecas, horarios y fechas, buscador y ubicación de Papaya en los listados. Se mantienen las 54 URLs del sitemap. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 27/12/2026 a las 01:36 de Paraguay ambos dominios servían `056c241`. La guía incorpora Mamba y KÖVA × KREAM. Se actualizaron cinco fiestas y tres bares de San Bernardino. TAO × Bruja continúa en borrador. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 27/12/2026 a las 00:45 de Paraguay ambos dominios servían `8acd92e`. Etapa 6 de rendimiento y comprobación conjunta de las seis etapas del B2C. Se mantienen el catálogo, las URLs y el marcado de la etapa 5. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 26/12/2026 a las 23:13 de Paraguay ambos dominios servían `f6da390`. Etapa 5 de SEO con identidad de TAIRET, rutas de exploración del catálogo y conservación del encuadre de C29 en tablet. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 26/12/2026 a las 22:22 de Paraguay ambos dominios servían `4357bd2`. COVER figura el 1 de enero a las 00:00 por decisión editorial. La guía oculta el selector cuando queda una sola fecha. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 26/12/2026 a las 21:59 de Paraguay ambos dominios servían `647218e`. Etapa 4 de SEO de la guía, búsqueda por fecha y hora de apertura, sincronización con el mapa y metadatos de las fichas. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 26/12/2026 a las 19:23 de Paraguay ambos dominios servían `227aa78`. Etapa 3 de SEO de categorías, canales de reserva y búsquedas de locales en el B2C. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 26/12/2026 a las 18:18 de Paraguay ambos dominios servían `b793989`. Etapa 2 de SEO, directorios por ciudad, horarios y retiro del atributo nocturno en el B2C. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 26/12/2026 a las 16:53 de Paraguay ambos dominios servían `f22f0e8`. Horarios y condiciones de discotecas, archivo de Navidad, [SEO de fichas](bars/POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores) y enlaces desde las fiestas hacia sus sedes. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 25/12/2026 a las 23:51 de Paraguay se publicó `d6e8c4d` en ambos dominios. [Perfiles en buscadores](bars/POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores), COVER, condiciones de temporada y horarios especiales de San Bernardino. [Cierre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 24/12/2026 a las 20:54 de Paraguay ambos dominios pasaron a `7306af3`. Se verificó la emisión por fiesta en la web publicada, con colectores interceptados y el mismo catálogo del 23/12. [Cierre](bars/REGISTRO_TANDAS_B2C.md) · [Cómo consultar una fiesta](bars/MEDICION_B2C.md).

`VERIFIED_RUNTIME` El 23/12/2026 a las 19:08 de Paraguay ambos dominios servían `9c7cc5e`. Consultas y reservas con origen TAIRET, cambios de sede, canales y condiciones de fiestas. [Cierre y controles](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 23/12/2026 a las 14:00 de Paraguay ambos dominios servían `6977d57`. Carga de tarjetas en ambas ciudades, búsqueda con apóstrofos y aviso único de apertura de la guía desde Eventos. [Cierre y comprobaciones](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 22/12/2026 a las 20:38 de Paraguay ambos dominios servían `3ec8b52` con los enlaces cortos de Mis fiestas y tres flyers corregidos. [Cierre y comprobaciones](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 22/12/2026 a las 16:51 de Paraguay ambos dominios servían `11ea246` con 25 fiestas. La guía volvió a ofrecer el 25/12 y el 01/01 como únicas fechas de inicio. [Cierre del retiro](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 22/12/2026 a las 16:19 de Paraguay ambos dominios servían `45e4423`. La guía incorporó Nápoles y la rotación diaria. Amelia Sanber está publicada como discoteca informativa. [Cierre del 22 de diciembre](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 21/12/2026 a las 21:13 de Paraguay el B2C `be3a544` servía NAVIKILK y After Navi y las dos tarifas de JACK’S. Sitemap de 61 URL. [Cierre de las 25 fiestas](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 21/12/2026 a las 19:55 el B2C `a71a547` servía tres nuevas fichas de Navidad y las actualizaciones de Vértigo, JACK’S, SPINOEL y Papaya. El sitemap contiene 59 URL. [Cierre de temporada](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 21/12/2026 el B2C `d6bce2a` completó las fichas de JACK’S y Volantis. Las 56 URL del sitemap son accesibles desde los enlaces del HTML inicial. [Cierre y seguimiento de indexación](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 19/12/2026 el B2C `ec29fe0` incorporó los filtros por celebración en el mapa de fiestas, el regreso a la selección y el encuadre, los flyers completos y la carga diferida de imágenes. [Cierre de la publicación](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 19/12/2026 el B2C `1796b10` actualizó las portadas de ciudad y las fichas de locales. Se mantuvieron los 24 locales y las 20 fiestas. [Cierre de la publicación](bars/REGISTRO_TANDAS_B2C.md).

`VERIFIED_RUNTIME` El 19/12/2026 el dominio público sirvió el B2C `03450ef`. Se verificaron los metadatos iniciales de las 44 fichas y 56 URLs en el sitemap. [Registro y pendientes de la tanda](bars/REGISTRO_TANDAS_B2C.md). Estos números describen ese cierre. Para preparar la siguiente tanda, contrastar la rama y la publicación vigentes con los datos actuales.

`REPORTED` Events y certificación Bancard avanzan en paralelo. Preservar el acceso privado, Auth, checkout y retornos. El estado de la certificación y cualquier habilitación comercial se determinan en su propio circuito.

`VERIFIED_RUNTIME` El primer lote informativo y la convocatoria se publicaron en `b5dc54d`. El segundo lote llevó el catálogo a 19 establecimientos en `a4dd0ea`. La recuperación de navegación se publicó en `54a93ed`. En `212b8d9` se comprobaron 34 documentos públicos, ocho URLs en el sitemap y la exclusión de la guía de Halloween y sus ocho fiestas. [Operación del catálogo](bars/LOCALES_INFORMATIVOS.md) · [Cierres del B2C](bars/POSTLANZAMIENTO_B2C.md)

`VERIFIED_RUNTIME` El cierre de Free Pass individual del 03/12 vinculó API, panel y B2C a `9059aa3` y conservó el worker fijado a `9cf684c5`. `VERIFIED_REPOSITORY` La entrega de la miniatura de WhatsApp incorpora los dos archivos aceptados en `facaa33` sobre esa base. [Free Pass individual](discotecas/CURRENT_STATE.md#free-pass-individual--publicación-y-ensayo-del-03122026) · [Imagen pública](../apps/web-b2c/public/tairet-social-512.png)

## Antecedentes de noviembre

El 24/11 el remoto anunció `main` en `0df4ab745dfafe3b101613e1d75947717210757a`, que incluye el prelanzamiento público v3. El commit local revisado de Events `dbf5fcc87e5cc47c195f611b0e1e2e2f3c385021` tiene ese padre. En aquel corte ambas webs servían `0df4ab7` y la API servía `b5a23f4`. Los tres despliegues siguen main. La lectura de Tairet-DB acreditó la diferencia de esquema y la población Local que debe conservarse antes de la habilitación. [Decisión y evidencia de Events](events/CURRENT_STATE.md)

El 20/11 `git ls-remote --heads origin` devolvió `b5a23f4b4f1eb941ff7faff2f2e7fedebcfbfb83` para `main`. Su línea de producto contiene, en orden, Bares `4c40aa3`, Free Pass `c55bcc2`, recuperación B2C `d77674a` y retirada del catálogo `b5a23f4`. Events `b17a1cc` está en una rama local independiente. El mapa y las fuentes del 02/11 se recuperaron del candidato original y de su copia documental local del 03/11 (`eea290e`), que quedó fuera de esta línea de `main`.

La portada pública recuperada en `d77674a3be5727c509c83058874b8bc883f5267d` ofrece acceso a Bares, Discotecas y Eventos. En producción, el 19/11, `tairet.com.py` y `www.tairet.com.py` respondieron 200 con esa portada y `/halloween` respondió 200 con ocho fichas históricas. `TemporaryLanding` corresponde a la portada anterior a esa publicación. El recibo de Free Pass del 20/11 vincula la siguiente publicación de API, B2C y panel a `b5a23f4` y registra 200 en la portada. La inspección de las ocho fichas corresponde a `d77674a`. [Rutas B2C](../apps/web-b2c/src/App.tsx) · [Portada](../apps/web-b2c/src/pages/Index.tsx)

El recorrido público quedó en `publicacion-ui.json`, expediente **Recuperar la web pública B2C** (SHA-256 `a800e68569194db8c563a92938e923a4e97ae2cc37798e845a7501ebf9068665`). El último despliegue figura en el [cierre de Free Pass](discotecas/CURRENT_STATE.md). La guía Halloween es contenido público histórico. Tener una ruta a Eventos acredita navegación, sin acreditar el E2E transaccional de Events V1.

## Fronteras compartidas

| Contrato | Quién lo usa y qué preserva |
| --- | --- |
| Locales, horarios y autorización | Bares y Discotecas comparten `locals`, perfil y panel por establecimiento. Bares usa `is_published` para alta pública y sus reglas de reserva. Discotecas usa `is_club_catalog_hidden` para retirar el club del catálogo. Events tiene entidad y membresía por evento. [Panel local](../functions/api/src/middlewares/panelAuth.ts) · [Panel de Events](../functions/api/src/middlewares/eventPanelAuth.ts) |
| Reservas, entradas y check-in | Bares registra solicitudes en `reservations`. Free Pass individual registra en `orders` la emisión gratuita por cédula, local y noche y el primer uso. Las entradas pagadas de Discotecas y el flujo canónico de Events usan `access_entries`, con su propio origen, permisos y estado. Un QR o un ensayo de un recorrido no acredita los demás. |
| Pagos y correo | Access conserva por separado confirmación, emisión, entrega y uso. Bares intenta notificar cambios de reserva después de persistirlos. Bares tiene su correo de reservas. El ensayo individual confirmó la entrega del correo gratuito. La primera entrega durable de Local y Events corresponde al worker de Access. [Invariantes de Access](access-core/INVARIANTS.md) · [Comunicaciones de Bares](bars/B03_RESERVATION_MANAGEMENT.md) |

**Migraciones con números coincidentes.** El nombre, la línea Git, el manifiesto de instalación y el entorno identifican cada migración.

| Número | Bares/Discotecas en el corte `b5a23f4` | Rama histórica de Events `b17a1cc` |
| --- | --- | --- |
| 050 | [Publicación de Bares](../infra/sql/migrations/050_add_bar_publication.sql) | Scope y tandas de Events |
| 051 | [Motivo de cancelación de reservas](../infra/sql/migrations/051_add_bar_reservation_cancel_reason.sql) | Autorización tipada y revisiones de Events |
| 052 | [Visibilidad de Discotecas](../infra/sql/migrations/052_add_club_catalog_visibility.sql) | Ledgers de actividad y reintegros de Events |
| 053–054 | Fuera de la secuencia Bares/Discotecas de este corte | Checkout, confirmación y fulfillment (053), catálogo y check-in canónico (054) |

En R5 se utilizó la selección física del manifiesto `b17a1cc:infra/sql/profiles/events-hosted-r8/manifest.json`. El orden numérico por sí solo no da una correspondencia entre bases, una secuencia para fusionarlas ni permiso para aplicarlas. Para reconstruir un contrato, seguir el archivo y el commit de su área.
