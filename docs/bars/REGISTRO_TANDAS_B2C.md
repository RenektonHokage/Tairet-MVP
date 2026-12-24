# TAIRET · Registro de tandas informativas

[Manual de la web](MANUAL_WEB_B2C.md) · [Procedimiento vigente](POSTLANZAMIENTO_B2C.md#tandas-informativas) · [Plantilla de cierre](#plantilla-de-cierre)

Añadir el nuevo cierre encima del anterior. Usar la versión que efectivamente sirvió el dominio. Para una actualización de datos, identificar el lote y el B2C que siguió vigente. Conservar la evidencia histórica. El commit que registra el cierre puede ser posterior al de la web.

## 24/12/2026 · Medición por fiesta

`VERIFIED_RUNTIME` · 20:54 de Paraguay. [Web 7306af3](https://github.com/RenektonHokage/Tairet-MVP/commit/7306af31e8163c952ee402791a0d761a29d493ee) en ambos dominios. Vercel `dpl_AZKdGHAunwzWN5WMSLDx6oUL1bB1`. Se mantuvieron los 25 locales y las 25 fiestas del 23/12. La tanda de contenido pendiente sigue separada.

- **Medición.** [Consulta por ficha y ranking](MEDICION_B2C.md). Con Estadísticas se distinguen tarjetas vistas, aperturas, visitas, guardados y clics en WhatsApp, Instagram, ticketeras y Cómo llegar. Vercel conserva las vistas del aviso 2 e incluye acciones con el aviso 3. Quedan fuera las listas de favoritos, datos de contacto, mensajes, publicidad de fiestas y recorridos privados.
- **Pruebas.** Compilación, tipos del proyecto, 87 pruebas del B2C, 3 de presentación de Eventos y 50 pruebas de medición. El análisis estricto adicional conserva los 54 diagnósticos de la base. En el dominio se comprobaron las 25 canónicas, el sitemap idéntico, el 308 al dominio con www, la guía, la convocatoria, Eventos y Asunción. Chrome a 390 y 1440 px, sin celular físico. Se verificaron La Dulcería XMAS desde la guía y por URL directa, WhatsApp y ubicación, la ticketera de SPINOEL e Instagram de LIV. Sin mensajes, reservas ni compras.
- **Recepción.** Emisiones de prueba interceptadas antes de los colectores. A las 20:56 Vercel aún no devolvía datos por fiesta. La recepción de visitas reales queda pendiente de tráfico con permiso. No hay recuento histórico recuperado.
- **Continuidad.** Panel `c99f454`, API `8b9ad8b2` y worker `9cf684c5` conservados. Sin cambios en Auth, Bancard, checkout, datos productivos ni planilla. Recuperación de la web anterior con `9c7cc5e` si fuera necesario.

## 23/12/2026 · WhatsApp y condiciones de las fiestas

`VERIFIED_RUNTIME` · 19:08 de Paraguay. [Web 9c7cc5e](https://github.com/RenektonHokage/Tairet-MVP/commit/9c7cc5e596cd592ed552001b5dab251f521c008f) en ambos dominios, con `1e2acfa` sobre `2ad7e25`. Sin altas ni bajas. Se conservaron los ID y enlaces de 25 locales y 25 fiestas, 11 de Navidad y 14 de Año Nuevo. Se contrastaron las cuatro tablas de la planilla por ID, con 29 tarifas de la guía y 56 opciones de mesa. [Programa de la versión publicada](https://github.com/RenektonHokage/Tairet-MVP/blob/9c7cc5e596cd592ed552001b5dab251f521c008f/apps/web-b2c/src/components/yearEnd/guide/program.json) · [Rutas](https://github.com/RenektonHokage/Tairet-MVP/blob/9c7cc5e596cd592ed552001b5dab251f521c008f/apps/web-b2c/src/components/yearEnd/guide/routes.json).

- **Mensajes.** El contacto con el local identifica TAIRET y la intención. Se eliminaron campos vacíos y solicitudes de datos personales. Se comprobaron 136 combinaciones de WhatsApp en el dominio, 74 de locales y 62 de fiestas. Se conservaron el enlace corto de Mis fiestas y los destinos externos. Sin envíos, compras ni reservas.
- **Sede y canales.** [Zazil](https://www.tairet.com.py/fin-de-ano/fiesta/zazil) pasa al Salón del Centro de Convenciones Mariscal, con flyer y pin actualizados, tres artistas y apertura a las 00:30. Entradas por Ticketea, precios de lanzamiento hasta el 24/12 inclusive y mesas por WhatsApp o Instagram. [LIV Navidad](https://www.tairet.com.py/fin-de-ano/fiesta/liv-xmas) y [LIV Año Nuevo](https://www.tairet.com.py/fin-de-ano/fiesta/liv-new-year) pasan a consultas solo por Instagram. Esos cambios explican las ocho opciones de WhatsApp menos respecto a la primera candidata.
- **Fiestas.** Vértigo pasa a Tier 2 de ₲150.000 y mantiene la mesa en Entry. OX anuncia 00:30 con la discrepancia de Ticketea visible. Starlight incluye el after de 06:00 a 10:00. Se precisaron condiciones de SPINOEL, JACK’S, La Dulcería y D’Lirio, se omitió el cierre fijo de Boticario y se diferenciaron las edades tomadas del perfil del local. Siete fiestas siguen sin hora de apertura confirmada.
- **Controles.** Compilación, tipos del proyecto, 87 pruebas del B2C y 3 de presentación de Eventos. Los 25 JPEG y el sitemap de 62 URL coincidieron con la compilación revisada. Chrome de escritorio, Chrome y WebKit móviles emulados. Se probaron filtros, fichas, enlaces, selección de los dos pines del Mariscal y regreso al mapa. Sin prueba física ni confirmación de recepción o cupos de terceros.
- **Servicios y recuperación.** El panel mantuvo `c99f454` y Railway omitió la API. El worker de Access ya figuraba caído antes del envío y quedó fuera del alcance. Sin intervención en Auth, checkout, certificación, datos productivos, planilla o Drive. Si se recupera la versión previa `6977d57`, preservar la nueva sede de Zazil y los canales vigentes de LIV antes de activarla. Revisar los siguientes lotes de precios al recibir confirmación.

## 23/12/2026 · Carga de ciudades y guía, búsqueda con apóstrofos

`VERIFIED_RUNTIME` · 14:00 de Paraguay. [B2C 6977d57](https://github.com/RenektonHokage/Tairet-MVP/commit/6977d572627353dafa003f07907cfb4a98451158) activo en ambos dominios. Incluye `9f56a3f` sobre `0e4c959`. La versión web anterior recuperable es `3ec8b52`. Se conservan 25 locales, 14 bares y 11 discotecas, y 25 fiestas, 11 de Navidad y 14 de Año Nuevo. Sin altas, bajas ni cambios de precios, planilla, medios o base de datos.

- **Ciudades.** En [Asunción](https://www.tairet.com.py/asuncion) y [San Bernardino](https://www.tairet.com.py/san-bernardino) se frenaron por separado catálogo e imágenes en el navegador. Una consulta inicial por recorrido. La sección mantuvo la altura en celular y escritorio, con un píxel de diferencia en tablet. Probados carrusel, recarga, categorías, regreso, mapas con 19 y 6 pines, McCarthy’s como discoteca y los seis enlaces externos de Papaya a Passline.
- **Búsqueda y guía.** Se comprobaron 19 consultas por motor, incluidas variantes de Ko’ape y McCarthy’s. Desde [Eventos](https://www.tairet.com.py/eventos) el acceso a la [guía](https://www.tairet.com.py/fin-de-ano/guia) muestra un solo aviso. Se verificaron las 25 tarjetas, el filtro de texto, tres fichas, los enlaces de plan y las 62 URL del sitemap frente al archivo generado.
- **Pruebas.** Compilación, control de tipos del proyecto, análisis de los archivos modificados y 85 pruebas aprobadas. Se probaron Chrome en escritorio, tablet y móvil emulados, y WebKit móvil emulado. Sin prueba en teléfono físico. El control estricto adicional conserva 54 diagnósticos previos ajenos al cambio. Revisar la fecha simulada de la prueba de acceso desde Eventos al terminar la temporada.
- **Servicios.** Se canceló la compilación automática del panel vinculada únicamente a esta versión antes de que reemplazara la activa. Sus tres dominios mantuvieron `c99f454`. Railway omitió la API y se conservaron los despliegues de API y worker. Sin cambios de certificación, Auth, checkout ni retornos.

## 22/12/2026 · Mis fiestas y avisos de reserva en los flyers

`VERIFIED_RUNTIME` · 20:38 de Paraguay. [B2C 3ec8b52](https://github.com/RenektonHokage/Tairet-MVP/commit/3ec8b528ae9033b7903f5adc6b1375bc38b777f9) en ambos dominios. Incluye `f76ccc8` sobre `3e2a404`. Se mantienen las 25 fiestas de la [guía](https://www.tairet.com.py/fin-de-ano/guia), 11 de Navidad y 14 de Año Nuevo, con los mismos ID, URL, orden editorial y condiciones. Sin cambios de filas, estados ni originales en Drive.

- **Mis fiestas.** Límite de cinco desde tarjetas y mapa. Las listas anteriores más largas se conservan. Al compartir por WhatsApp o copiar el plan, [una fiesta](https://www.tairet.com.py/plan?f=nk) abre su ficha y [varias](https://www.tairet.com.py/plan?f=wy.jk) abren la selección ordenada sin modificar los favoritos del destinatario. Mantener los códigos ya asignados en [planLinks.ts](../../apps/web-b2c/src/components/yearEnd/guide/planLinks.ts).
- **Medios.** Se quitaron los avisos y números de reserva impresos en los flyers de [NAVIKILK](https://www.tairet.com.py/fin-de-ano/fiesta/navikilk), [La Fernetería](https://www.tairet.com.py/fin-de-ano/fiesta/la-ferneteria) y [After Navi](https://www.tairet.com.py/fin-de-ano/fiesta/after-navi-capitao). Se eliminó también el sticker de NAVIKILK. Las fichas conservan los contactos.
- **Comprobaciones.** Compilación, tipos y 83 pruebas aprobadas. En producción, Chrome y WebKit con escritorio y móviles emulados. Se probaron selección, límite, copia, enlace anterior, recarga, regreso y contacto sin enviar mensajes. Los tres JPEG de 1080 × 1350 coincidieron con la candidata. El HTML de `/plan` tiene `noindex` y canónica de la guía. El sitemap conserva 62 URL. El envío desde WhatsApp en teléfono físico sigue sin probar.
- **Despliegue.** Vercel reasignó automáticamente el panel al mismo commit. Tras comprobar que los archivos del panel y sus dependencias eran idénticos, se restableció el despliegue previo `c99f454` y se verificaron sus tres dominios. La API omitió la compilación y el worker mantuvo su versión. Sin cambios en base de datos, certificación, Auth, checkout ni retornos.
- **Recuperación.** El B2C previo `11ea246` carece de la ruta corta. En caso de reversión, preservar la resolución de los enlaces ya compartidos y la clave local de favoritos.

## 22/12/2026 · Retiro de la única fiesta con inicio el 26/12

`VERIFIED_RUNTIME` · 16:51 de Paraguay. [B2C 11ea246](https://github.com/RenektonHokage/Tairet-MVP/commit/11ea246a91d7b95588e8bcb2a980198ee8d00561) sobre `a5683ae`. La [guía](https://www.tairet.com.py/fin-de-ano/guia) conserva 25 fiestas con los mismos ID, URL, prioridades y datos que antes del retiro. Son 11 de Navidad y 14 de Año Nuevo. Se conservan el cierre de Volantis de madrugada y las excepciones horarias de los locales.

- **Baja.** Se retiraron la ficha de Nápoles, las tres tarifas, la ruta y el flyer público. La ficha y el archivo devuelven 404. Se conciliaron los 25 ID y sus prioridades con la planilla maestra. Se conservaron las demás fichas y los enlaces a las filas del archivo. Amelia sigue publicada. Los originales de Drive permanecen intactos.
- **Comprobaciones.** Pasaron las 79 pruebas, la compilación y el control de tipos del proyecto. Se verificaron 62 URL con metadatos, 61 redirecciones, los 25 flyers, los tres filtros, favoritos, la rotación y 1300 selecciones del mapa en 78 combinaciones. Escritorio y móvil emulado en Chrome y WebKit. Sin cambios en la base, el panel, la API ni el worker.
- **Recuperación.** Versión anterior `45e4423`. Una eventual reposición debe conservar la identidad de la ficha y conciliarse con la planilla antes de volver a publicarla.

## 22/12/2026 · Nápoles, Amelia Sanber y orden diario de la guía

`VERIFIED_RUNTIME` · 16:19 de Paraguay. [B2C 45e4423](https://github.com/RenektonHokage/Tairet-MVP/commit/45e4423cbe6d94b6a34debb8af46391ffe23870a) en ambos dominios, incluye `6df7eca` sobre `9440d1e`. Las 26 fiestas (12 de Navidad y 14 de Año Nuevo) y los 25 locales informativos (19 en Asunción y 6 en San Bernardino) tienen identidades únicas. BORA y demás pendientes siguen afuera.

- **[Guía](https://www.tairet.com.py/fin-de-ano/guia)**. [Nápoles](https://www.tairet.com.py/fin-de-ano/fiesta/napoles-el-grinch-quiere-perreo) el 26/12 sin hora. General ₲20.000, mujeres sin cargo en General, VIP ₲40.000. Solo consultas y reservas. [Zazil](https://www.tairet.com.py/fin-de-ano/fiesta/zazil) anuncia entradas desde el 23/12 y últimas mesas sin disponibilidad por sector. Se verificó la rotación dentro de los tres niveles y el cambio de celebración. La planilla maestra conserva las 26 prioridades en Perfiles, columna AF.
- **[Amelia Sanber](https://www.tairet.com.py/club/sanber-amelia)**. Alta oculta, verificación y publicación con el pin de la nueva sede. Apertura pública +18 el 02/01 a las 21:30 y Lauta el 03/01 a las 03:00. Linke-Arte desde el 23/12 y tres mesas por Instagram con consumición del 100 % y entradas aparte. Sin confirmar cargos ni cupos. Tres medios verificados. Locales de Sanber fila 21 y Lectura Codex fila 39 conciliadas.
- **Horarios y datos**. Excepciones de PuraPinta, Chinchilla, Ko’ape, Kilkenny y Capitão Carmelitas en [el calendario del B2C](../../apps/web-b2c/src/lib/specialHours.ts). Se preservaron las semanas habituales. [McCarthy’s](https://www.tairet.com.py/club/mccarthys-irish-pub) sigue como discoteca, viernes y sábados desde las 22:00, sin inferir cierre. Se quitó únicamente el aforo de [La Fernetería](https://www.tairet.com.py/bar/la-ferneteria).

**Verificación.** Compilación, tipos y 79 pruebas aprobadas. El control estricto adicional conserva los 54 diagnósticos anteriores. Se ensayó la carga con reversión y la adaptación documentada de `panel_handle`, con verificación de los valores antes y después de cada operación. En producción se probaron las diez fichas y dos controles en escritorio y celular emulado con Chrome y WebKit. Se validaron 26 flyers, 63 URL con metadatos, 62 redirecciones y 1352 selecciones del mapa. Los inicios de venta del 23/12 y la rotación de fechas futuras se probaron con reloj simulado. Sin mensajes enviados, compras ni teléfono físico.

**Recuperación.** El panel conservó su despliegue, la API omitió el despliegue y el worker siguió en su versión. Sin cambios en certificación, Auth, checkout o retornos. Si se vuelve al B2C `be3a544`, coordinar la visibilidad de Amelia y verificar las dos correcciones de datos de forma independiente. Conservar UUID, medios e historial.

## 21/12/2026 · NAVIKILK, After Navi y tarifas de JACK’S

`VERIFIED_RUNTIME` · 21:13 de Paraguay. Ambos dominios sirvieron el [B2C be3a544](https://github.com/RenektonHokage/Tairet-MVP/commit/be3a544de26ee14d5974e9ca9811d35950e72832) sobre `d2f74a9`. La [guía](https://www.tairet.com.py/fin-de-ano/guia) pasó de 23 a 25 fiestas con ID y rutas únicos, 11 de Navidad y 14 de Año Nuevo. Coincide con la selección de Lectura Codex hasta la fila 37. Sin bajas ni altas de pendientes.

- **Navidad.** Fila 36, [NAVIKILK · Kilkenny](https://www.tairet.com.py/fin-de-ano/fiesta/navikilk) el 25/12 a las 00:30. Fila 37, [After Navi · Noche Retro Latina](https://www.tairet.com.py/fin-de-ano/fiesta/after-navi-capitao) en Capitão el 25/12 con Jadiyi, sin hora. Ambas +18, consultas y reservas por WhatsApp, sin tarifa individual. Se revisaron los dos originales de Drive. Se ajustó la nitidez del centro del calendario de Capitão y la posición de los controles para dejar libres los logos.
- **Año Nuevo.** [JACK’S 2027](https://www.tairet.com.py/fin-de-ano/fiesta/jacks-ologram-groovers) mantiene URL, Ticketea y cuatro mesas. General ₲150.000 y Backstage ₲220.000 incluyen Ologram y Groovers.

**Verificación.** Pasaron compilación, tipos del proyecto, lint de los archivos TypeScript modificados y 72 pruebas. El control estricto adicional conserva los 54 diagnósticos previos. En el sitio se validaron las 61 URL del sitemap, sus enlaces en HTML, las 60 redirecciones internas y los 25 flyers completos de 1080 × 1350. Se comprobaron tarjetas entre 320 y 1440 px y las tres fichas en escritorio y móvil emulado con Chrome y WebKit, incluidos destinos, mensajes de reserva y ubicaciones. En las fichas móviles la etiqueta del mapa queda encima del pin para evitar los créditos. El mapa de la guía pasó 1300 comprobaciones en 78 combinaciones. Sin teléfono físico, mensajes enviados ni compras.

**Alcance y recuperación.** Solo B2C. Panel cancelado para este commit, API omitida y worker sin cambios. Sin escrituras en la base, planilla ni Drive. Se conservan Auth, certificación, checkout y retornos. La versión pública anterior es `a71a547`.

## 21/12/2026 · Tres altas de Navidad y actualización de canales

`VERIFIED_RUNTIME` · 19:55 de Paraguay. [B2C a71a547](https://github.com/RenektonHokage/Tairet-MVP/commit/a71a54710ebfcad50ff9c717b85fbf3f591b1e20) sobre `b5a6461`. La [guía](https://www.tairet.com.py/fin-de-ano/guia) pasó de 20 a 23 fiestas, 9 de Navidad y 14 de Año Nuevo, sin bajas. Coincide con los 23 ID seleccionados en la planilla. Siguen los 24 locales informativos, 19 de Asunción y 5 de San Bernardino. No se incorporaron pendientes.

- **25 de diciembre.** [SAOKO XMAS](https://www.tairet.com.py/fin-de-ano/fiesta/saoko-xmas) a la 01:00 con cuatro paquetes de mesas. [Q House](https://www.tairet.com.py/fin-de-ano/fiesta/q-house-merry-xmas) a la 01:00 y [The Last of aNormal](https://www.tairet.com.py/fin-de-ano/fiesta/the-last-of-anormal) sin hora anunciada, ambas solo consultas. Los tres flyers originales se exportaron completos en 4:5. [SPINOEL](https://www.tairet.com.py/fin-de-ano/fiesta/spinoel) identifica como vendidas al 21/12 únicamente las mesas 18 y 08. Comprobar novedades antes de la fiesta.
- **1 de enero.** [Vértigo](https://www.tairet.com.py/fin-de-ano/fiesta/vertigo-austria) en Casa Austria usa Entry para la general y la mesa de pista de diez personas con catering. WhatsApp queda para consultas. [JACK’S](https://www.tairet.com.py/fin-de-ano/fiesta/jacks-ologram-groovers) informa la referencia de Ticketea de Gs. 150.000 a 220.000. Revisar antes de cambiar de tanda de precio.
- **Sanber.** [Papaya Park](https://www.tairet.com.py/club/sanber-papaya-park) enlaza cada uno de sus seis sábados con Passline desde Gs. 100.000. Los enlaces de mesas siguen en WhatsApp. Se validó y ensayó con reversión la actualización informativa. En la ficha pública solo cambió `additional_info`. Se preservaron UUID, galería, fechas, edad y visibilidad.

**Verificación.** Pasaron compilación, tipos del proyecto y 71 pruebas. La verificación estricta adicional conserva los 54 diagnósticos del cierre anterior. En producción se validaron las 59 URL únicas del sitemap y sus enlaces en HTML, las 58 redirecciones internas, los 23 JPEG de 1080 × 1350, y las siete fichas en escritorio y móvil emulado con Chrome y WebKit. El mapa de fiestas en vista normal y ampliada pasó 78 combinaciones con los tres filtros y 1196 comprobaciones de selección. Sin teléfono físico, compras ni mensajes. El recuento del sitemap no acredita indexación en Google.

**Alcance y recuperación.** Se canceló la compilación del panel de este commit. La API omitió el despliegue y el worker mantuvo su versión. Sin cambios en Auth, checkout, retornos o acceso privado. El B2C anterior es `d6bce2a`. Si se revierte la ticketera, coordinar también las notas de la misma ficha de Papaya con el archivo de datos anterior y comprobar el destino y el importe en el sitio.

## 21/12/2026 · Enlaces públicos, JACK’S y Volantis

`VERIFIED_RUNTIME` · 14:06 de Paraguay. Ambos dominios sirvieron el [B2C d6bce2a](https://github.com/RenektonHokage/Tairet-MVP/commit/d6bce2a1290ab7e7e7c34e65baf7145d3b4f90e9), integrado sobre `722d38f`. Versión anterior recuperable `ec29fe0`. Se canceló la compilación automática del panel de este commit y Railway omitió la API. Panel, API y worker mantuvieron sus despliegues. Sin cambios en Auth, acceso privado de certificación, checkout, retornos, base de datos ni planilla.

**Dos correcciones contrastadas por ID con la planilla.** [JACK’S 2027](https://www.tairet.com.py/fin-de-ano/fiesta/jacks-ologram-groovers) muestra el 01/01/2027 de 00:30 a 11:00 y conserva Ticketea. [Volantis · XMAS Trip](https://www.tairet.com.py/fin-de-ano/fiesta/volantis-xmas-trip) incorpora sus cinco sets y mantiene el horario del 25/12 a las 23:00 al 26/12 a las 06:30. Sin altas, bajas ni cambios de URL, flyer, precio o canal. Se mantienen 20 fiestas (6 de Navidad y 14 de Año Nuevo) y 24 locales informativos (19 de Asunción y 5 de San Bernardino).

**Comprobaciones.** Compilación, tipos del proyecto y 68 pruebas aprobadas. El análisis estricto adicional conserva los 54 diagnósticos previos. En el dominio se alcanzaron las 56 URL únicas del [sitemap](https://www.tairet.com.py/sitemap.xml) desde Inicio sin JavaScript. Todas devolvieron 200, título propio y canónica correcta. Las 55 rutas internas sin www redirigieron con 308 a su canónica. Se preservó el comportamiento de la raíz. En Chrome de escritorio y Chrome y WebKit móviles emulados se probaron la apertura, recarga y vuelta desde ambas fichas, el acceso desde portada, búsqueda, mapas y navegación de Sanber. Sin teléfono físico, envíos de formularios ni compras.

**Search Console.** Tras el reenvío, el 21/12 a las 14:11 el informe de sitemaps indicaba lectura del día, estado correcto y 56 páginas descubiertas. Google aceptó nueve solicitudes de rastreo prioritario. La consulta individual posterior de las 14:11 mostró la guía, San Bernardino y Volantis indexadas. LIV XMAS figuraba descubierta sin indexar. Google aún no reconocía las URL de JACK’S, McCarthy’s Merry Grinchmas, Space XMAS, La Dulcería XMAS y SPINOEL. Revisar esas seis URL antes de Navidad. Esta observación se limita a las nueve prioridades.

## 19/12/2026 · Mapa de fiestas y carga de la guía

`VERIFIED_RUNTIME` · 20:58 de Paraguay. [B2C ec29fe0](https://github.com/RenektonHokage/Tairet-MVP/commit/ec29fe08a808541b06b4372bbbd55c307601f2d4) en la [guía de Fin de Año](https://www.tairet.com.py/fin-de-ano/guia). El mapa normal y ampliado ofrece Todas, Navidad y Año Nuevo. Al regresar de una ficha recupera la celebración, la fiesta, el encuadre y el zoom. Los flyers del mapa se muestran completos en proporción 4:5. Se difiere la descarga de los afiches y los fondos fuera de pantalla. Los corazones y la lista «Mis fiestas» siguen disponibles.

**Comprobación.** Pasaron las 67 pruebas del B2C, la compilación y el control de tipos del proyecto. El análisis estricto adicional conserva los 54 diagnósticos de la base. En el dominio se verificaron 78 combinaciones de tamaño, filtro y vista del mapa, los 20 perfiles, sus imágenes, títulos y enlaces, y 56 URL únicas en el sitemap. Se comprobó el regreso desde Vértigo y Space en Chrome y WebKit con emulación móvil. En la prueba de 384 × 636 px se descargaron dos flyers inicialmente y los 20 al recorrer el catálogo. Sin dispositivos físicos, compras ni consultas.

**Alcance.** El B2C anterior fue `1796b10`. Se canceló la compilación automática del panel y Railway omitió la de la API. El worker mantuvo su versión. Sin cambios de fichas, planilla, precios, medios originales, permisos de venta ni configuración de certificación.

## 19/12/2026 · Portadas de ciudad y fichas de locales

`VERIFIED_RUNTIME` · 19:58 de Paraguay. [B2C 1796b10](https://github.com/RenektonHokage/Tairet-MVP/commit/1796b10b67619be598e598a02959c67cdbdecbf3) en [Asunción](https://www.tairet.com.py/asuncion) y [San Bernardino](https://www.tairet.com.py/san-bernardino). Se ocultó la fila «Atrás» y «Ver mapa» de las portadas en celular y tablet. Se conservan «Atrás» en escritorio y los controles del mapa dedicado. [Papaya Park](https://www.tairet.com.py/club/sanber-papaya-park) mantiene seis enlaces de venta externa bajo «Ver fechas» y reservas de mesas independientes. [Wynwood](https://www.tairet.com.py/club/wynwood-asuncion) mantiene el precio mínimo. Se ajustaron las tarjetas de locales y el encabezado en modo claro.

**Comprobación.** 64 pruebas del B2C. Se verificaron las portadas, el regreso desde el mapa, las entradas y las mesas con Chrome y los recorridos de ciudad en WebKit emulado. Sin dispositivos físicos, compras ni envíos de consultas. Se conservan 24 locales y 20 fiestas en las 56 URL únicas del sitemap. El formato de entradas y mesas de Fin de Año se mantiene separado del de las discotecas. Sin altas, bajas, cambios de planilla ni habilitación comercial.

**Despliegue.** El panel conservó su versión al cancelar su compilación automática. Railway omitió la API y el worker conservó su despliegue. La versión anterior del B2C fue `c99f454`. Continúan los pendientes de la tanda previa.

## 19/12/2026 · Navidad y Año Nuevo · Tres altas en Asunción

`VERIFIED_RUNTIME` · 19:07 de Paraguay. [Guía pública](https://www.tairet.com.py/fin-de-ano/guia) actualizada de `03d6e78` a [03450ef](https://github.com/RenektonHokage/Tairet-MVP/commit/03450ef2800e6a57a43ca72ae17a66e4e866c68e). Las 17 fiestas anteriores se conservaron sin cambios. La guía pasó de 4 a 6 fiestas de Navidad y de 13 a 14 de Año Nuevo. No hubo bajas ni modificaciones en los 24 locales.

| Alta | Fecha local | Comprobación |
| --- | --- | --- |
| [Space · XMAS Edition](https://www.tairet.com.py/fin-de-ano/fiesta/space-xmas) | 25/12/2026 · 01:00 | Consultas de mesas por WhatsApp. Tarifas y paquetes de Año Nuevo separados. |
| [SPINOEL · Spin0rama](https://www.tairet.com.py/fin-de-ano/fiesta/spinoel) | 25/12/2026 · 01:30 a 10:00 | Under Access para anticipadas. Tarifa de puerta separada. Cuatro opciones de mesa por Instagram. Main Box y Upper Floor tienen crédito de consumo. Private Box y Mesa VIP figuran a consultar. |
| [La Fernetería · The New Year’s Party](https://www.tairet.com.py/fin-de-ano/fiesta/la-ferneteria) | Madrugada del 01/01/2027 | Mesa por WhatsApp. La 01:00 corresponde a DJ Monte. Se omitió el inicio exacto. |

**Verificación.** Pasaron 64 pruebas, el control de tipos del proyecto, ESLint en los archivos modificados y la compilación. La comparación adicional en modo estricto con los alias del proyecto mantuvo los 54 diagnósticos de la base. En Chrome de escritorio y con ancho móvil emulado se comprobaron navegación, recarga, búsquedas, filtros, mapas, fechas, precios y destinos. Se cotejaron los tres archivos publicados con los originales preparados. Se verificaron en producción las opciones de mesa, los mensajes y los destinos de las tres altas, además de los canales preexistentes de Space y JACK’S. Sin compras, envíos de mensajes ni cambios de habilitación comercial.

**Conciliación.** 20 eventos, 29 tarifas y 52 opciones de mesa con identificadores coincidentes en el maestro y en el [programa](https://github.com/RenektonHokage/Tairet-MVP/blob/03450ef2800e6a57a43ca72ae17a66e4e866c68e/apps/web-b2c/src/components/yearEnd/guide/program.json). La guía y las 44 fichas respondieron con título y canonical. El sitemap contiene 56 URLs únicas. California quedó fuera de selección.

**Pendientes y recuperación.** `UNKNOWN` · SPINOEL no publicó edad ni pases incluidos por mesa en las fuentes revisadas. Revisar esos campos y las tarifas al recibir un anuncio actualizado. La disponibilidad se consulta a cada organizador. La prueba móvil fue emulada. Si alguna ficha requiere corrección, conservar su ID y su URL. Para revertir toda la tanda, recuperar el B2C anterior y conciliar el maestro.

## 18/12/2026 · Sanber y Fin de Año · Estabilización aceptada

`VERIFIED_RUNTIME` · [www.tairet.com.py](https://www.tairet.com.py/) · B2C [03d6e78](https://github.com/RenektonHokage/Tairet-MVP/commit/03d6e785eb9024d22a511d852d92099cf6495174). Primera publicación de Sanber en `7ad876f` y cierre de estabilización en `03d6e78`. El panel conservó su versión previa. Railway omitió la publicación de la API y el worker conservó su versión. Sin habilitación comercial.

| Superficie | Resultado del cierre |
| --- | --- |
| [Asunción](https://www.tairet.com.py/asuncion) | 19 locales conservados, 10 bares y 9 discotecas. Se actualizaron Kilkenny, Chinchilla y Mala Vecina. |
| [San Bernardino](https://www.tairet.com.py/san-bernardino) | 5 altas, 4 bares y 1 discoteca. [HETŪ](https://www.tairet.com.py/bar/sanber-hetu), [Kessel](https://www.tairet.com.py/bar/sanber-kessel), [PuraPinta](https://www.tairet.com.py/bar/sanber-purapinta), [Villa Aurora](https://www.tairet.com.py/bar/sanber-villa-aurora) y [Papaya Park](https://www.tairet.com.py/club/sanber-papaya-park). |
| [Guía](https://www.tairet.com.py/fin-de-ano/guia) | 17 fiestas, 4 de Navidad y 13 de Año Nuevo. [Eventos](https://www.tairet.com.py/eventos) da acceso a la guía. La [convocatoria](https://www.tairet.com.py/fin-de-ano) conserva su ruta. |
| Catálogo y [sitemap](https://www.tairet.com.py/sitemap.xml) | 24 locales y 17 fiestas. Las 41 fichas respondieron con título y canonical propios. El sitemap incluyó 53 URLs distintas. |
| Control de carga | Cinco estados «Publicado» en Locales de Sanber y en sus controles de Lectura Codex. Los 17 IDs de evento, 27 de tarifa y 48 de mesa del lote coinciden con las tablas del maestro. |

**Evidencia reutilizable.** Los inventarios de [locales](https://github.com/RenektonHokage/Tairet-MVP/blob/03d6e785eb9024d22a511d852d92099cf6495174/apps/web-b2c/src/content/venues.public.json) y [fiestas](https://github.com/RenektonHokage/Tairet-MVP/blob/03d6e785eb9024d22a511d852d92099cf6495174/apps/web-b2c/src/components/yearEnd/guide/routes.json) corresponden a la versión de este cierre. Las fichas de fiesta usan `/fin-de-ano/fiesta/<slug>`. Los recuentos describen este lote y cambian con las siguientes altas o bajas.

**Comprobaciones.** Pasaron 62 pruebas, tipos y compilación. En producción se verificaron diez búsquedas, los estados de los 14 bares, Bar Nacional en ficha y mapa, los filtros de la guía, la vuelta desde LIV y los seis destinos de Papaya separados de la reserva de mesa. Se usaron Chrome de escritorio y móvil emulado, y WebKit móvil emulado para la guía. No se enviaron formularios ni se realizaron compras.

**Pendientes independientes.** `UNKNOWN` · Quedan pendientes la confirmación del organizador por la diferencia de ticketera en los afiches de Papaya, el cierre exacto de HETŪ y la hora de inicio de O’Leary, Cé La Vie, Zazil, McCarthy’s First Night y SAOKO. Mantener el cierre de HETŪ identificado como aproximado y las horas desconocidas vacías. Revisar PuraPinta para enero sin adelantar el cambio de diciembre. Falta validación en un teléfono físico. Estos puntos no frenan otras fichas listas.

## Plantilla de cierre

Copiar únicamente los campos aplicables. Si ya se indicó la fila o la URL y el cambio esperado, Codex completa el resto con las fuentes disponibles.

- **Fecha y alcance** · Hora de Paraguay, operación, referencia de la tanda y alcance autorizado.
- **Versión efectiva** · SHA previo y publicado o lote de datos, superficies actualizadas y preservadas.
- **Fichas** · Por cada alta, corrección o retiro, anotar nombre, clave pública estable, URL, diferencia verificada y vigencia. Para lotes grandes se puede enlazar el inventario del commit exacto.
- **Verificación** · Qué se probó en local y en el dominio público, dispositivos reales o emulados, medios, destinos y comprobaciones pendientes. Separar observaciones del sitio de confirmaciones de terceros.
- **Conciliación** · Totales anteriores, altas, bajas y totales finales por ciudad y categoría o fecha. Las correcciones no suman altas. Contrastar con la planilla y las páginas publicadas, registrar cualquier desajuste y corregir el índice del proyecto si cambió el estado.
- **Recuperación y pendientes** · Versión o datos anteriores recuperables, filas separadas, confirmación necesaria y próxima fecha de revisión. Mantener los respaldos privados fuera del repositorio.
