# TAIRET · Manual de cambios y publicación de la web

Usar antes de modificar la web pública, incluso para cambios pequeños. El [último cierre verificado](REGISTRO_TANDAS_B2C.md) identifica la versión y los totales de referencia. Si hay una decisión nueva del titular, aplicarla al alcance pedido y actualizar el punto correspondiente de este manual en el cierre.

## 1. Cómo pedir una tanda

> **Preparar** o **publicar** · URL, local o fila · cambio exacto · desde cuándo y hasta cuándo · fuente o archivo nuevo · qué se conserva.

Ejemplo de contenido. «Prepará el nuevo horario de PuraPinta según la fila confirmada. Conservá ubicación, contacto, galería y URL». Ejemplo de interfaz. «Corregí la espera en las tarjetas de ambas ciudades. Conservá selección, orden, gestos y aspecto final. Mostrame la prueba».

Codex recupera los datos disponibles. Si se pide revisar, inspecciona y presenta hallazgos sin editar. Si se pide preparar cambios, entrega una candidata local. Para publicar hace falta autorización para esa tanda. Una aprobación de diseño o una fila lista no habilitan una publicación ni ventas.

## 2. Antes de editar

- [ ] **Delimitar.** Anotar el resultado esperado, las rutas y los campos o archivos que pueden cambiar. Registrar una referencia que debe quedar igual, por ejemplo otra ficha de la misma plantilla. Separar otros hallazgos.
- [ ] **Verificar la base.** Comprobar repositorio, rama, cambios locales y preparados. Actualizar `origin/main` y cotejarlo con el despliegue que sirve cada dominio. Una actualización documental puede adelantar Git. Conservar el trabajo ajeno.
- [ ] **Reproducir.** Abrir la URL directa y entrar desde la pantalla anterior. Guardar el estado previo en celular y escritorio. Para una carga, probar con caché vacía y retrasar por separado los datos y las imágenes.
- [ ] **Elegir la intervención mínima.** Revisar quién más usa el componente, la consulta o el estilo. Si el cambio pertenece a una sola vista, limitarlo a ella. Evitar cambios globales de tema, tipografía, navegación o formato por una corrección puntual.

## 3. Qué se actualiza

| Pedido | Procedimiento |
| --- | --- |
| Horarios, atributos, contacto o promoción de un local | Usar el [cargador informativo](LOCALES_INFORMATIVOS.md#cargar-una-ficha). Conservar UUID, tipo, slug y URL. Validar el JSON, revisar el destino y ensayar la operación autorizada. El ensayo usa una transacción en la base elegida. Revisar también [el índice de perfiles](POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores) si cambian atributos, edad, ubicación, horarios, fechas, modalidad o canal de consultas y reservas. |
| Alta, baja, nombre, ubicación pública, descripción o medios de un local | Seguir las [tandas informativas](POSTLANZAMIENTO_B2C.md#tandas-informativas). Crear oculto, verificar y dar visibilidad en la publicación autorizada. Retirar ocultando. Revisar originales, variantes y [perfiles en buscadores](POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores). Publicar el B2C cuando cambien páginas, metadatos, enlaces o medios estáticos. |
| Fiesta de la guía | Cruzar tablas por ID. Actualizar [programa](../../apps/web-b2c/src/components/yearEnd/guide/program.json), vínculos confirmados de sede, flyer 1080 × 1350 y pruebas. [Regenerar rutas](POSTLANZAMIENTO_B2C.md#tandas-informativas) y comprobar la ficha y su imagen social. Preservar los [códigos compartidos](../../apps/web-b2c/src/components/yearEnd/guide/planLinks.ts). Publicar el B2C solo con autorización. |
| Interfaz, navegación o rendimiento | Reproducir el defecto, corregirlo en la vista responsable y añadir una prueba que lo detecte. Conservar el catálogo, los medios y los contratos de datos. |

En altas y bajas comprobar duplicados, índices, título, descripción, canónica, imagen social y sitemap generado. Cada URL vigente debe aparecer una vez donde corresponda. Las correcciones mantienen identidad y enlaces. Trabajar en hora de Paraguay. Omitir datos sin confirmar y separar los pendientes del lote listo.

### Horarios y búsquedas por día · etapa 10

- Para una semana parcial cargar únicamente los días comprobados. Se admiten líneas como `Mié y Jue: 21:00–05:00 hs`, `Sáb: 12:00–15:00 hs / 18:00–01:00 hs` o `Vie: Desde las 18:00`. Un día ausente queda sin confirmar. Si ese día solo se admiten eventos privados, cargar `Cerrado` para el público. Mantener los requisitos y el teléfono de grupos en Contacto.
- Para temporada delimitar el mes y año. Para una noche aislada usar fecha completa, por ejemplo `02/01/2027: 21:30 hs`. Una nota en texto libre no reemplaza una fecha calculable. Actualizar el índice de perfiles en la misma tanda. La disponibilidad actual respeta las excepciones de la API y la jornada de Paraguay hasta las 06:00.
- Comprobar en cabecera y catálogo el nombre del local, «hoy», «ahora», un día y «este fin de semana». El fin de semana abarca las noches restantes de viernes a domingo. La tarjeta muestra el primer turno aplicable. Una apertura sin cierre puede figurar en «hoy», pero no acredita «abierto ahora». Probar cambio de mes, madrugada y fin de vigencia.
- En los listados y el mapa usar la zona registrada o la [zona de salida revisada](../seo/SEO_B2C.md) para la misma sede informativa. A falta de ambas, mostrar la ciudad. En la ficha, distinguir el barrio de la dirección exacta y conservar el pin. San Bernardino se muestra como ciudad. Mantener la dirección y las referencias buscables en la ficha. La tarjeta muestra únicamente estado y horario de la jornada, o el horario del filtro elegido. Sin filtro, conservar las fechas futuras en la ficha sin presentarlas como apertura diaria.
- Para Google generar `openingHoursSpecification` desde los turnos semanales visibles con apertura y cierre confirmados. Verificar turnos partidos, cruce de medianoche y `start_day_offset` en las discotecas. Excluir turnos privados, fechas sueltas y temporadas sin límites confirmados. Para horarios de un mes y año explícitos comprobar `validFrom` y `validThrough` con el primer y último día del mes. Si una semana estacional no tiene fin confirmado, marcar `seasonalHours: true` solo en la proyección pública del índice, fuera del cargador de locales. Quitar la marca con `false` al confirmar la semana permanente. Contrastar el HTML inicial y la ficha cargada.
- Las consultas generales de ciudad y tipo llevan a su categoría. Las variantes filtradas conservan la misma canónica y quedan fuera del sitemap. Los seis destinos, las fichas y el directorio de ciudad deben resolver los mismos nombres, tipos y URLs.

### Categorías y agenda de Sanber · comprobaciones 11.3 y 11.4

- Mantener las seis categorías y sus rutas. Las páginas de país comparan ciudades. Las de Asunción y San Bernardino resuelven la búsqueda local. Verificar que ciudad y perfil enlacen su categoría, que la lista use el título visible y que los filtros conserven la canónica. Si cambia el catálogo, comprobar cualquier nombre de local citado en los textos de categoría.
- Usar solo descriptores del propio perfil que estén confirmados. La descripción de una sede, una fiesta y el artista de una noche no acreditan el género habitual, la zona ni el tipo de otro local.
- En una discoteca informativa con fechas, conservar el formato de agenda aprobado. El buscador toma los anuncios vinculados a su fecha de entrada. Para una apertura con artista, el texto `02/01/2027: 21:30 hs · Apertura con Lauta` solo aporta el nombre si también figura en la descripción pública. Volver a generar el índice de perfiles. Confirmar el día operativo de Paraguay, la hora de apertura y la fecha del show por separado. No habilitar ventas ni crear eventos a partir de estos datos.
- Probar nombre, artista solo y con fecha correcta e incorrecta, por ejemplo «Darell», «Darell 30/01» y «Darell 02/01». El artista deja de aparecer al finalizar la jornada a las 06:00. En las tarjetas conservar solo el turno correspondiente.
- Para horarios mensuales, contrastar la semana que ve el usuario con el mes y año de cada turno del HTML inicial. No presentar una temporada como semana permanente en los datos estructurados. Si la semana de verano aún no tiene fin conocido, la búsqueda por fecha usa la misma ventana cercana de siete días que la búsqueda semanal. Las fechas expresas y los meses confirmados conservan su vigencia.

### Búsquedas por nombre · etapa 11.5

- Preparar el [índice de perfiles](POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores) con la ficha pública completa. El nombre y la ciudad identifican al local. Usar en el título y el resumen los servicios que figuran en esa ficha. Mantener los números de contacto, precios variables, cupos y promociones fuera del texto generado.
- Comparar HTML inicial, cabecera después de navegar y recarga directa. Verificar título, descripción, canónica, imagen social y el enlace de la entidad con su página. La identidad del negocio y su ficha se mantienen aunque se retire una opción de reservas o cambie la modalidad comercial.
- En cabecera y listado probar nombre, nombre con ciudad, horarios, ubicación y las secciones publicadas. Probar también una sede incorrecta, una fecha vencida y un servicio ausente. Comprobar la carta de los bares y la información de entradas y mesas de las discotecas por separado. Una consulta por mesas no habilita compras. Evitar asignar a un local el nombre o el horario de una fiesta o de otra sede.

### Seguimiento y adhesiones · etapa 12

Para cambios de metadatos, revisá el [historial y procedimiento de SEO](../seo/SEO_B2C.md). Para comparar el CTR de categorías o perfiles, usá la [medición por intención](../seo/SEO_B2C.md#medición-local-por-intención) fuera del sitio.

- Registrar por URL el último rastreo, la canónica y el título del HTML que leyó Google. Separar la prueba de URL publicada de la indexación y del envío a la cola prioritaria. Si se agota la cuota, retomar las pendientes después de comprobar si ya se rastrearon. Una ficha que ya entró en la cola no requiere un nuevo envío por seguir sin indexar.
- Para una adhesión seguir la [proyección del perfil](POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores). Conservar las identidades y verificar que el catálogo público corresponda al mismo local. Probar una carta válida y su retirada, las reservas y las consultas por separado y un club sin productos, con entradas y con mesas. Usar datos simulados y bloquear escrituras en las pruebas.
- En una tanda de compatibilidad, contrastar los títulos de las fichas vigentes y el sitemap con la versión publicada. Mantener separados los experimentos de títulos, el seguimiento de clics y la habilitación comercial.

### Identidad pública y atribución · etapa 11.6

- Mantener [Qué es TAIRET y las redes del pie](../../apps/web-b2c/src/content/tairet.ts) alineados con las ciudades públicas, la revisión de datos, el canal de corrección y las modalidades disponibles. Una ficha informativa no acredita adhesión ni habilita cobros. Usar únicamente perfiles propios confirmados para `sameAs`. Mantener el mismo identificador de organización en portada y en la página institucional.
- Comparar el contenido y los enlaces del HTML inicial con la vista interactiva. Probar Información → Qué es TAIRET → ambas ciudades, propuesta para locales y contacto. Revisar el regreso, la recarga directa, la canónica, el sitemap y la retirada de los datos estructurados de la página anterior al navegar. Usar Cómo funciona como vista de control.
- Si se modifica la [atribución de GA4](MEDICION_B2C.md#adquisición-externa-en-ga4--etapa-1162), probar orígenes externos, etiquetas válidas y parciales, consentimiento, revocación y rutas privadas en una compilación aislada. Interceptar los envíos. Registrar por separado la recepción real cuando corresponda verificarla después de publicar.

### Bajas y reactivación

- Usar `visibility: hidden` en la ficha existente. Conservar el UUID, el slug y los originales. Retirar el local de índices, destacados, vínculos y miniaturas de uso exclusivo. Probar lista, detalle de API, mapa, buscador y enlaces limpios y antiguos.
- Para recuperar un bar con aprobación, verificar la ficha vigente por UUID y retirar su slug tanto de `withdrawnAsuncionBars` en `publicPaths.ts` como de la regla temporal en `vercel.json`. Si era el último, quitar la regla vacía. Recuperar solo los medios vigentes y sus entradas de índice. Para las bajas del 28/12, la referencia anterior es `a3c160a`. Regenerar los índices desde los datos actuales y revisar los vínculos de sede. Mantener los cambios de otras tandas.
- La recuperación de una fiesta es independiente. Solo para la misma edición, conservar ID, slug y código de plan. Revisar su vigencia, la selección de la maestra y los medios, quitar la redirección temporal de esa fiesta y regenerar las rutas. No reasignar `lf` a otra fecha. Comprobar selección, planes, sitemap y canónicas antes de la publicación autorizada.

### Estructura fija de las fichas

Usar la misma plantilla por tipo en Asunción y San Bernardino. Una carga editorial cambia datos y canales dentro de la plantilla. Conservar orden, rótulos, componentes y distribución en ambas ciudades.

- **Bares.** Identidad, galería, Reservas, promociones vigentes si existen y Ubicación. El bloque Reservas siempre se conserva. Los botones de reserva en la ficha y en Ubicación dicen «Reservar», sin el nombre del canal. En HETŪ mantener «Consultá la disponibilidad directamente con el bar.» y el enlace de Fiweex. Una mesa confirmada por WhatsApp usa `whatsapp`. Fiweex usa el enlace verificado. Para un canal de consultas usar `phone` y la marca `Consultas por WhatsApp`, sin afirmar que se puede reservar. Si el bar declara `Sin reservas`, conservar el aviso y desactivar el botón sin enlace. La ausencia de un contacto no prueba esa política.
- **Horarios.** Mantener la semana en Ubicación. Horarios especiales se muestra dentro del mismo apartado, encima de la semana habitual, solo durante su vigencia. Los horarios de temporada reemplazan la semana del período que corresponda. Omitir cierres desconocidos y separar la hora de cocina del cierre del local.
- **Información adicional de bares.** Solo diferencias útiles para decidir, una por línea. Ejemplos válidos son bar flotante, música en vivo, microteatro, mascotas o accesibilidad. Omitir el bloque si está vacío. Evitar repetir categorías de galería, direcciones o contactos. Las marcas técnicas de `additional_info` se interpretan y nunca se muestran como notas. Para grupos con mínimo confirmado usar `Reservas para grupos: 10` con la cantidad real y `phone` como número de llamada.
- **Discotecas.** Conservar identidad, galería, Entradas, Mesas y Ubicación según la información disponible. Las fechas de temporada de Sanber siguen en la agenda del perfil. No agregar la tarjeta de reservas del bar ni Información adicional.
- **Eventos.** Mantener la plantilla de la ficha de evento y su modalidad autorizada. Una fecha especial de un local no se convierte automáticamente en evento ni habilita ventas.

Antes de entregar, contrastar los enlaces, la política de reservas y los horarios entre ficha, búsqueda, mapa, HTML inicial y datos estructurados. Probar también los estados de consulta y sin reservas en celular y escritorio con las [pruebas del B2C](../../apps/web-b2c/tests/public-interactions.browser.mjs).

## 4. Qué debe seguir funcionando

Elegir las filas afectadas y una vista de control. Comparar antes y después con el mismo tamaño, tema, datos y fecha.

| Superficie | Comprobación de regresión |
| --- | --- |
| Inicio y ciudades | Conservar «¿Dónde salimos hoy?», póster y secuencia A16 → B48 → C29, accesos y selector. Desde Inicio, Bares y Discotecas permiten elegir ciudad. Desde «Ver todos» se conserva la ciudad. Probar enlace directo, recarga y vuelta. |
| Para explorar | En ambas ciudades, mantener el carrusel en celular, dos columnas en tablet y cuatro en escritorio. Sin huecos negros entre catálogo y logo. Una consulta inicial compartida en el catálogo vigente. Probar deslizamiento, indicadores, reintento, ahorro de datos y movimiento reducido. |
| Categorías por ciudad | En la introducción nacional, Asunción y Sanber abren la misma categoría de la ciudad elegida. En la categoría local y en la ubicación del perfil, el nombre de la ciudad abre su página. Al editar las seis introducciones en [venueCategories.ts](../../apps/web-b2c/src/lib/venueCategories.ts), conservar esos nombres y comprobar los destinos en HTML inicial y en pantalla. Validar la vuelta a una lista filtrada y que teléfonos, reservas y «Cómo llegar» conserven su aspecto y destino. |
| Buscador y mapas | Comparar sugerencias y resultados de Ko’ape y McCarthy’s con apóstrofo recto, curvo y sin él. Probar arrastre en ambos ejes, zoom, bordes y pines cercanos separados. Comprobar que la ficha corresponde al pin. |
| Bares y discotecas | Misma plantilla por tipo en ambas ciudades. Comparar horarios, madrugada y estado en tarjeta, ficha y mapa. Revisar galería y contacto. Mala Vecina conserva «Sin reservas». McCarthy’s sigue como discoteca. Papaya conserva sus enlaces informativos de Passline por fecha. Horarios solo muestra fechas y horas. En discotecas, revisar las condiciones en Entradas y Mesas. Reservar Información adicional para bares. |
| Entradas y mesas | Distinguir Free Pass, entradas pagas, reservas, puerta y venta externa. Mantener el verde para Free Pass y el acento lateral de las entradas pagas. Las fichas de fiestas conservan su propio formato de Entradas y Mesas. |
| Fin de Año | Separar [guía](https://www.tairet.com.py/fin-de-ano/guia), [convocatoria](https://www.tairet.com.py/fin-de-ano) y [Eventos](https://www.tairet.com.py/eventos). Un solo aviso de carga al abrir la guía. Verificar vigencia del acceso en Eventos según las fechas. Probar flyer completo, filtros, mapa con las celebraciones vigentes, hasta cinco favoritos y [plan compartido](https://www.tairet.com.py/plan?f=wy.jk) sin reemplazar los favoritos del destinatario. |
| Elementos compartidos | Verificar cabecera, navegación móvil, pie, temas claro y oscuro, preferencias y apertura y cierre de formularios. Conservar medición, acceso privado de certificación, Auth, checkout y retornos. Las pruebas públicas de esta clase son de lectura, sin mensajes, reservas ni compras. |

**Mensajes a locales y organizadores.** Usar el [saludo común](../../apps/web-b2c/src/lib/whatsapp.ts) «¡Hola! Vengo de TAIRET.» y una consulta breve según el botón. Incluir local o fiesta y solo datos conocidos de fecha, mesa, entrada, sector o cantidad. Omitir formularios y datos personales. Verificar número, vista previa, copia y texto del enlace sin enviar. Mantener separados los mensajes de «Mis fiestas», Instagram y los formularios dirigidos a TAIRET.

## 5. Antes de publicar

- [ ] Comparar la lista de archivos, el contenido del cambio y la versión preparada contra la base. Incluir archivos nuevos y eliminados. Si aparece algo ajeno, aislarlo sin borrar trabajo de terceros.
- [ ] Ejecutar los controles del B2C desde la raíz, el análisis de los archivos modificados y las pruebas de navegador aplicables. Para la guía fuera de temporada, simular en la prueba una fecha vigente y comprobar también la vista fuera de vigencia.
- [ ] Probar en móvil, tablet y escritorio cuando cambie el diseño adaptable. Distinguir emulación de dispositivo físico. Verificar la consola, respuestas de red y las vistas de control. Conservar capturas si hay cambios visuales.
- [ ] Para rendimiento, comparar compilaciones equivalentes con la misma red, datos, fecha, tema y tamaño de pantalla. Alternar al menos tres cargas en frío por versión y comparar medianas de bytes, solicitudes y LCP. Separar la prueba con movimiento reducido de la reproducción de video. Probar también salida rápida, ahorro de datos, desplazamiento hasta el mapa y apertura de un flyer si falla su miniatura. Contrastar contenido inicial, canónicas, datos estructurados y sitemap con la base.

```sh
git status --short --branch
git diff --stat origin/main
git diff --cached --name-status
git diff --check origin/main
pnpm -C apps/web-b2c test
pnpm -C apps/web-b2c typecheck
pnpm -C apps/web-b2c build
```

Las [pruebas de interacción](../../apps/web-b2c/tests/public-interactions.browser.mjs) requieren una vista local con datos de prueba. El control de tipos del proyecto y los análisis adicionales se registran por separado.

## 6. Publicar y cerrar

1. **Confirmar el alcance.** Registrar la candidata revisada y la versión recuperable de cada servicio compartido. Si la rama remota avanzó, detener el envío y revisar lo nuevo. Preparar la tanda sobre la base acordada y repetir los controles y la revisión independiente antes de publicar. Conservar los cambios ajenos y evitar envíos forzados.
2. **Vigilar los destinos.** Un envío a `main` puede iniciar compilaciones del B2C y del panel, incluso con documentos. Verificar proyecto, entorno, rama y SHA antes de intervenir. Si solo se autorizó la web, impedir que se active otra compilación de esta misma tanda. Respetar trabajos concurrentes y comprobar también API y worker.
3. **Verificar el dominio.** Confirmar la versión que sirven `www.tairet.com.py` y `tairet.com.py`. Repetir en sesión nueva los recorridos afectados y el de control. Si falla, acotar el defecto y recuperar una versión compatible dentro de la autorización. Revertir la web no revierte datos ni medios.
4. **Cerrar.** Registrar versión efectiva, enlaces, resultados, límites de prueba, recuperación y pendientes en el [registro](REGISTRO_TANDAS_B2C.md#plantilla-de-cierre) y actualizar el [índice](../CONTEXT_INDEX.md). Conciliar solo las celdas autorizadas tras verificar lo público. Si se envía el cierre documental por separado, comprobar que siga activa la misma versión de la web.
