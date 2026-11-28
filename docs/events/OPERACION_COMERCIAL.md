# Events · Preparación comercial y alta administrativa

Decisión del propietario del **27/11/2026, Asunción**. El estado vigente y los hitos aceptados se mantienen en [CURRENT_STATE.md](CURRENT_STATE.md). Este documento describe el procedimiento; no concede autorización de ejecución.

## Modalidad y alcance

- Las **ventas** de Events usarán exclusivamente **Bancard Pago Ocasional**. No se ofrecerán cobros por transferencia externa ni se desarrollará el modelo comercial anterior de Ibiza.
- Las funciones históricas de Access se conservan. La decisión comercial no elimina contratos compartidos ni cambia la autoridad financiera.
- Las cortesías no se presentan como ventas. Su operación y eventual interfaz se evaluarán al revisar la UI/UX del propietario; no se activa su emisión por este documento.
- El propietario conserva la UI/UX. El mandato V2 incluye funciones locales del panel, permisos y pruebas de entrega con proveedor inerte.
- El primer lote corrigió el destino del login y la lectura de Actividad desde Access. El lote V2 añade tres migraciones locales. Su publicación y cualquier acción bancaria o de correo real requieren autorización posterior.
- Se preservan R5 cerrado, receptor histórico Staging, retención del correo histórico y único worker Local/Events. Su continuidad aceptada vence el 26/12/2026 a las 13:25:50 de Asunción, con freno USD 12 y máximo USD 15, sin renovación automática.

## Certificación de Pago ocasional

`REPORTED` La captura del Portal aportada por el propietario muestra permisos de Staging, creación, confirmación al comercio y consulta de confirmación acreditados. Claves, Logo, Cliente de prueba y Rollback aparecen pendientes. También pide información de contacto. No se repiten los checks aceptados por rutina.

### Lectura guiada del Portal

1. Seleccionar **TAIRET (2) → Staging → Pago ocasional** y cotejar los pendientes actuales.
2. En **Claves**, leer instrucciones y avisos. No regenerar ni sustituir el par por la X del checklist. No copiar claves al informe, repositorio o conversación.
3. En **Perfil de aplicación**, identificar el campo de logo, sus requisitos y los campos de contacto. Preparar la imagen y los datos reales del responsable. Conservar la URL de confirmación histórica; cualquier guardado debe tener sus campos y alcance previamente definidos.
4. En **Cliente de prueba → Pago ocasional**, leer el procedimiento y las acciones disponibles. Detenerse antes de una acción que cree un proceso, cobre o revierta. Comprobar si ofrece un mecanismo oficial para el rollback antes de plantear un ejecutor propio.
5. Antes de **Solicitar certificación**, fijar una URL accesible y el recorrido que Bancard podrá probar. No enviar una URL cuyo checkout siga cerrado ni considerar la solicitud un trámite sin efecto: el proveedor realizará compras de prueba según el manual.

`UNKNOWN` La acción exacta que acredita Claves y Cliente de prueba no está establecida por la captura. El nombre del apartado del Portal no se equipara al campo JSON `test_client`. La lectura privada pendiente debe resolver esos dos detalles, no una nueva auditoría general.

### Reversa pendiente y autorización posterior

El manual original **v1.25.1**, pp. 51–56, describe `POST /vpos/api/0.3/single_buy/rollback`. La p. 53 exige un rollback manual exitoso de una transacción aprobada y advierte que `test_client` no marca el check. La ventana documentada es el mismo día, antes de cuponada; las compras históricas no se eligen por rutina para esta prueba.

No se identificó un ejecutor de reversa bancaria integrado en el producto revisado. El reconocimiento de `AlreadyRollbackedError` en la consulta y el rollback de un deployment son cosas distintas. Primero se debe verificar el mecanismo del Portal o del cliente oficial.

Antes de ejecutar se definirá: operación elegible, ambiente y comercio, importe, mecanismo de compra/reversa, número máximo de despachos, tratamiento de resultado ambiguo, ventana atendida, efectos sobre entradas/correo y costo. Si falta una compra aprobada elegible, una nueva compra Staging y su reversa cubrirían un requisito nuevo; requieren autorización expresa. No se generan compras, reversas ni reintentos automáticos a partir de esta guía.

La p. 77 del manual establece: completar checks → solicitar certificación con URL/acceso → revisión y compras de prueba del proveedor → habilitación de Producción. No exige un evento comercial contratado. La concesión final corresponde a Bancard.

### Perfil histórico y futuro comercial

`VERIFIED_REPOSITORY` [bancardCallbackProfile.ts](../../functions/api/src/services/bancardCallbackProfile.ts) vincula cada proceso a un perfil. `historical_staging` conserva el receptor y rechaza nuevas compras; `commercial_production` exige claves, ambiente y origen coherentes. No se debe quitar ese binding o sobrescribir claves para habilitar una prueba.

La futura autorización de certificación/apertura debe definir el recorrido transaccional y la continuidad del receptor histórico con la infraestructura existente. No se presupone que el deployment actual admita simultáneamente ambos perfiles. No se reabre R5 ni se crea infraestructura en este lote.

## Ficha de alta del primer evento

No se crea una edición ficticia para cerrar este procedimiento. Los datos se completarán con el organizador del evento elegido.

| Grupo | Información necesaria | Modelo existente |
| --- | --- | --- |
| Identidad | Título, slug único, organizador, descripción, afiche | `events` |
| Lugar y tiempos | Recinto, dirección, inicio/fin, zona horaria y ventana de check-in | `events` |
| Oferta | Producto/tanda, nombre, códigos estables, precio PYG, entradas por unidad y orden | `access_ticket_types` |
| Ventas | Inicio/fin válidos por tanda, productos activos y modalidad pagada | `access_ticket_types` |
| Capacidad | Stock por producto y fecha local de acceso; unidades y personas coherentes | `access_stock_limits` |
| Equipo | Owner y Staff del evento, usuarios y acceso individual | Auth + `event_panel_users` |
| Cobro | Comercio comercial aprobado, perfil y credenciales verificados, URL de retorno y callback coherentes | Configuración Bancard vigente |
| Operación | Horarios de atención, responsable, dispositivos de acceso, continuidad y presupuesto del worker | Runbook operativo de la edición |

El cupo por producto no reemplaza la decisión de aforo físico. Si hay paquetes o varias tandas, se debe asignar capacidad coherente entre ellas; no multiplicar el aforo por el número de productos. Las cortesías, si se eligen posteriormente, deberán incluirse en esa decisión sin activar ahora su emisión.

## Secuencia administrativa

1. **Preparar:** completar ficha, elegir la edición y delimitar autorización, responsables y presupuesto. Mantener los hitos técnicos aceptados.
2. **Crear en borrador:** mediante una operación administrativa privada y revisable, configurar únicamente la edición y sus relaciones. No reutilizar el seed histórico de Ibiza: escribe el catálogo anterior `event_ticket_types`.
3. **Configurar catálogo canónico:** productos pagados, tandas, ventanas, entradas por unidad y stock para la fecha derivada de `starts_at` en la zona del evento. No crear órdenes ni pagos manualmente.
4. **Asignar operadores:** reutilizar Auth y membresías Owner/Staff. Conservar el aislamiento por evento; no otorgar acceso a Local para resolver el login.
5. **Comprobar configuración:** relectura de la edición y catálogo, coherencia de capacidad/fechas y acceso autorizado. No implica una nueva compra ni repetir el E2E de Staging.
6. **Autorizar publicación:** comprobar certificación y perfil comercial, recepción histórica preservada, correo/worker, ventanas y presupuesto. El paso a `published` expone el evento en el B2C y su checkout cuando el catálogo es válido; no es una bandera interna sin efectos.
7. **Publicar y operar:** aplicar sólo el cambio autorizado, comprobar lectura pública, usar Entradas/Check-in y el worker único. Las operaciones bancarias adicionales requieren el alcance que se apruebe para esa apertura.
8. **Cerrar o retirar:** usar el ciclo de vida autorizado conservando órdenes, entradas, historial y obligaciones. No modificar fechas históricas ni eliminar datos para producir un resultado favorable.

## Panel funcional V2

Los contratos de esta sección están probados en local con datos sintéticos. Todas las rutas pertenecen a `/panel/events/:eventId/canonical`. El servidor comprueba la sesión y la membresía real del evento. La documentación de V2 parte de la versión publicada v1.6.3 y del contenido aceptado de login y Actividad.

| Función y método | Entrada | Respuesta y rol |
| --- | --- | --- |
| `POST /summary` | `{filters}` | Owner. Datos del evento, métricas, productos, tandas, disponibilidad y series de venta/primer uso |
| `POST /sales/search` | `{filters,limit?,cursor?}` | Owner. Una fila por orden, ítems seleccionados, total de la compra, subtotal filtrado, bruto reconocido, totales del conjunto y cursor siguiente |
| `POST /sales/:orderId/detail` | `{filters}` | Owner. Una orden del evento, estados separados de orden, pago, emisión y correo. Una orden ajena produce 404 |
| `POST /sales/export` | `{filters}` | Owner. XLSX con hojas Órdenes, Ítems y Totales de la misma lectura |
| `POST /entries/search` | Filtros planos de nombre, documento, referencia, producto/tanda, fecha de acceso y estados, con límite y cursor | Owner y Staff. Devuelve opciones individuales para Entradas o Check-in. Para Staff, nombre registrado y sufijo de documento para desambiguar. Owner recibe por separado al comprador y al portador registrado |
| `POST /entries/export` | Los mismos filtros de entradas, sin cursor | Owner. Una fila por acceso, con identidades de comprador y entrada separadas, tipo/tanda, estado y primer uso |
| `GET /checkin/count` | Sin filtros | Owner y Staff. `usedCount` cuenta los primeros usos del evento, independientemente de las páginas |
| `POST /orders/:orderId/email-resends` | `{"requestId":"<UUID>"}` | Owner. 202 y cantidad elegible al admitir una solicitud de trabajo. La persona destinataria es la compradora original |
| `GET /activity` | Filtros existentes de acción, fuente y página | Owner recibe acciones saneadas y la solicitud de reenvío. Para Staff el servidor restringe filas y conteos a emisión y recuperación operativa. La respuesta indica los filtros disponibles para ese rol |

La referencia exacta, el QR y los dos RPC de check-in conservan su contrato. La búsqueda por nombre/documento viaja en el cuerpo JSON y devuelve opciones. Seleccionar una entrada concreta habilita la solicitud manual con ese `entryId`. Los documentos y referencias son texto y conservan sus ceros. Los nombres se comparan con normalización Unicode. La proyección de entrada contiene el snapshot registrado al emitir, que normalmente deriva del comprador. Identificar dos entradas por un mismo documento no acredita dos asistentes nominados. Staff conserva el acceso de puerta por la vía canónica. Las lecturas históricas con datos comerciales o de contacto y el envío histórico por entrada exigen Owner. El panel nuevo no usa el sender histórico.

**Métricas.** Una venta reconocida exige una orden de checkout electrónico, la autorización canónica `APPROVED_PAYMENT`, el intento aprobado y la revisión de ítems coherente. Conservar las aprobaciones en revisión como dimensión independiente permite mantenerlas visibles sin sumar ingresos inciertos. El bruto sin filtro de producto/tanda usa una vez el importe congelado por compra. Al filtrar ítems, el conjunto de ventas pasa a las órdenes que tengan al menos un ítem coincidente y el bruto atribuible usa sólo esos subtotales. Cada fila conserva el total completo de la compra. Las unidades miden stock comercial y los accesos vendidos se calculan por ítem con su multiplicador histórico. El número emitido, los anulados y los primeros usos salen de filas efectivas de entradas. La asistencia divide los primeros usos vigentes por las entradas vigentes emitidas. Un denominador cero produce `null`. Los derechos sin venta se presentan aparte.

Los filtros `dateFrom/dateTo` son fechas inclusivas de la zona del evento. `dateField` selecciona creación de orden por defecto o registro del pago en Tairet. La serie de ventas usa la fecha de registro del pago y la serie de puerta la de primer uso. Disponibilidad evalúa el estado actual de la edición y la tanda para la fecha de acceso, las reservas vigentes, las consumidas y las retenciones. Se distingue venta futura, vencida, agotada, inactiva y edición cerrada. La capacidad física conservada puede diferir del cupo vendible. Se muestran numerador, denominador y unidad de los porcentajes. Los límites incompatibles, ausentes o ilimitados dan porcentaje no calculable. Un registro de ingreso no mide permanencia en el lugar.

Los contratos JSON serializan los importes PYG y los agregados enteros como cadenas decimales exactas. Excel conserva importes numéricos hasta 15 dígitos y representa cantidades mayores como texto exacto. Los valores de usuario se escriben como celdas literales. Cada exportación usa una sola consulta sobre el conjunto filtrado. Ventas admite hasta 5.000 órdenes y 20.000 ítems coincidentes, Entradas hasta 10.000 filas. El servidor responde 413 cuando se excede el máximo o una celda supera las 32.767 unidades UTF-16 admitidas por el escritor XLSX. No se entrega un archivo parcial. [Contratos comerciales](../../functions/api/src/schemas/eventsPanelCommerce.ts) · [Contratos de puerta](../../functions/api/src/schemas/eventsPanelOperationalReads.ts)

Los contratos de filtros y DTO están tipados en la API. El resumen, la gestión de ventas y los Excel pueden consumirse directamente desde la futura UI. El login conserva las rutas internas ya existentes de Entradas, Check-in y Actividad. La nueva UI de Resumen y Ventas continúa en manos del propietario.

**Reenvío por compra.** El nuevo UUID distingue una solicitud expresa y el servidor la vincula a evento, orden, actor y autorización de emisión. Solicitud y actividad se registran juntas. El worker comparte con la primera entrega los intentos, la admisión, el registro de resultados y el proveedor. Conserva el QR original y vuelve a comprobar el subconjunto y el contenido del mensaje antes de abrir la admisión. Un uso anterior a la admisión puede impedir el envío. Un uso legítimo posterior conserva su efecto. La primera entrega sigue exigiendo el universo completo y su estado público original. El límite implementado es de tres solicitudes aceptadas por par actor/compra en 24 horas móviles, con una sola obligación pendiente por compra. Una solicitud distinta requiere aceptación acreditada de la anterior o denegación acreditada antes de iniciar el proveedor. Una ejecución sin recibo concluyente o con resultado ambiguo bloquea otro envío. Una aceptación del proveedor y una recepción humana son hechos diferentes. [Sucesora de reenvío](../../infra/sql/migrations/059_events_panel_order_resends.sql)

El UUID conserva el veredicto original para el mismo actor, evento y orden, incluso si la primera entrega pasa de pendiente a completada más tarde. El control de identidad y el del ámbito preceden al registro. Repetir un UUID rechazado no crea actividad ni una obligación. Ante un error de transporte después de un comando, el cliente conserva ese UUID. Cambiarlo exige otra solicitud expresa y todas las guardas vuelven a aplicarse.

**Anulación individual pendiente de decisión.** Se propone admitir sólo una entrada emitida y sin usar del evento. Owner elegiría la entrada, informaría un motivo y confirmaría expresamente. El comando futuro necesitaría identidad idempotente, actividad atómica y serialización con el check-in para que sólo uno de los dos pueda ganar. El primer uso existente se conserva. La recomendación para decisión comercial es invalidar únicamente el derecho elegido y mantener pago y stock históricos. Quedan por decidir los motivos admisibles sin devolución automática, si se repone stock y en qué unidad de un paquete/tanda, y cómo avisar y excluir el acceso de futuros reenvíos. Esta candidata no contiene un comando de anulación ni hace devoluciones.

### Secuencia de una futura publicación

1. Identificar el destino y su ledger vigente, la autoridad de pago, el worker único, las obligaciones en curso y la retención histórica. Preservar el respaldo y controlar los autodeploys. El alcance de Free Pass conserva el commit `af16899b4ef0ee9971ad1d8af736fe7f397f4a44` y su archivo `056_individual_club_free_pass.sql`.
2. Se proponen estos identificadores de ledger para registrar los tres cuerpos en este orden, `20261127000057 / events_panel_commercial_reads`, `20261127000058 / events_panel_operational_reads`, `20261127000059 / events_panel_order_resends`. Verificar por contenido las tres fuentes del manifiesto V2 y ausencia de conflicto por versión y nombre en el destino real antes de ejecutar. Los archivos contienen sus transacciones de DDL. En la futura intervención se debe usar el instalador que vincule cada transacción a su registro de ledger y al hash del cuerpo. Ante acuse incierto se releen ambos antes de cualquier repetición. La selección excluye 055 bancaria y 056 de Free Pass. [057](../../infra/sql/migrations/057_events_panel_commercial_reads.sql) · [058](../../infra/sql/migrations/058_events_panel_operational_reads.sql) · [059](../../infra/sql/migrations/059_events_panel_order_resends.sql)
3. Recargar el catálogo PostgREST y comprobar privilegios de las nuevas firmas. Drenar y reemplazar el único worker compatible antes de exponer el comando de reenvío en la API. Conservar el correo legacy de Access deshabilitado y la retención histórica activa. No iniciar otro emisor.
4. Publicar la API que incluye el login, la Actividad y las rutas canónicas, comprobar las lecturas y los límites efectivos de roles, y después publicar el panel. El diseño definitivo sigue a cargo del propietario. Cualquier apertura comercial, ensayo bancario o gasto necesita su propio alcance.
5. En un cierre o reversión, contener nuevas solicitudes, conservar intentos, decisiones, retenciones y recibos, y resolver el trabajo iniciado con un único worker compatible. El respaldo consistente debe incluir las tablas privadas `access_event_resend.decisions` y `access_event_resend.requests`, sus definiciones y permisos, las admisiones e intentos canónicos y la actividad relacionada. No restaurar globalmente la base ni liberar una obligación ambigua. El período y los topes de continuidad del worker siguen siendo los del 26/11/2026 al 26/12/2026 a las 13:25:50 de Asunción, con freno USD 12 y máximo USD 15.

## Fuentes de implementación

- [Catálogo público](../../functions/api/src/services/eventsCatalog.ts).
- [Contratos tipados de Events](../../functions/api/src/schemas/eventsV1Contracts/index.ts).
- [Perfil bancario](../../functions/api/src/services/bancardCallbackProfile.ts).
- [Funciones canónicas de autorización y emisión](../../infra/sql/migrations/053_access_events_checkout_confirmation_and_fulfillment_contract_r2.sql).
- [Lectura y check-in canónico](../../infra/sql/migrations/054_access_events_catalog_backend_read.sql).
- [Invariantes de Access](../access-core/INVARIANTS.md).

Las migraciones citadas identifican contratos existentes. Este procedimiento no las aplica ni modifica.
