# Events · Preparación comercial y alta administrativa

Decisión comercial del propietario del **27/11/2026**, con preparación R1 de Pago Ocasional aceptada el **04/12/2026**. Este procedimiento distingue las comprobaciones ya realizadas de las operaciones que requieren autorización propia. [Estado de Events](CURRENT_STATE.md)

## Modalidad y alcance

- Las **ventas** de Events usarán exclusivamente **Bancard Pago Ocasional**. No se ofrecerán cobros por transferencia externa ni se desarrollará el modelo comercial anterior de Ibiza.
- Las funciones históricas de Access se conservan. La decisión comercial no elimina contratos compartidos ni cambia la autoridad financiera.
- Las cortesías no se presentan como ventas. Su operación y eventual interfaz se evaluarán al revisar la UI/UX del propietario; no se activa su emisión por este documento.
- El propietario aceptó la UI/UX del panel R2.2 y del perfil R1.1. Su publicación técnica está registrada en el cierre del 03/12; las pruebas locales y los ensayos externos aceptados conservan su alcance y no se repiten por rutina.
- El primer lote corrigió el destino del login y la lectura de Actividad desde Access. V2 y sus sucesoras quedaron incorporadas en `9cf684c5`. La certificación, las operaciones bancarias, el correo real y la apertura comercial requieren su alcance y autorización propios.
- Se preservan R5 cerrado, receptor histórico Staging, retención del correo histórico y único worker Local/Events. Su continuidad aceptada vence el 26/12/2026 a las 13:25:50 de Asunción, con freno USD 12 y máximo USD 15, sin renovación automática.

## Certificación de Pago ocasional

### Corte de certificación del 04/12/2026

`REPORTED` En la última captura comunicada aparecían siete marcas verdes y seguían pendientes «Clave pública y privada» y «Recibir rollback». El pie solicitaba información de contacto. El propietario ya envió el seguimiento por el nuevo HTTP 500 y la discrepancia de Claves tras la respuesta de Soporte sobre Logo, Claves y Cliente de prueba. Queda por releer el checklist cuando haya acceso al Portal. [Preparación R1 y evidencia](CURRENT_STATE.md#certificación-de-pago-ocasional--04122026)

Bancard sitúa su observación sobre `test_client` en «Single buy Rollback» sin identificar la referencia. No se atribuye esa observación a todas las compras de TAIRET. El [constructor de Single Buy](../../functions/api/src/services/bancardSingleBuy.ts) enumera los campos y omite `test_client`; también lo omite la fuente identificada para el ensayo del 24/11. Se reutiliza `261124000000005`, 5.000 PYG, S/00 y callback HTTP 200 con `{"status":"success"}`. La evidencia del código no se presenta como captura íntegra de la petición bancaria. [Procedencia y límites](CURRENT_STATE.md#certificación-preparación-local-y-portal-no-disponible--03122026)

El cliente oficial del 27/11, referencia `904702` con `test_client: true` según el propietario, conserva su diagnóstico aceptado de sujeto sin intento en Tairet. No se crean órdenes retrospectivas, no se modifica el receptor y no se repite el cliente para obtener un acuse artificial. El nombre «Cliente de prueba ejecutado» del checklist y el campo JSON `test_client` son hechos distintos.

### Preparación R1 aceptada

El expediente local de R1 conserva el caso aprobado del 24/11 y el resultado del operador de reversa con transporte inerte. Antes de cualquier operación bancaria, el propietario debe resolver en privado la custodia del par vigente. La copia privada reportada no acredita por sí sola acceso de terceros. Sólo si se demuestra exposición que justifique sustitución se propondrá el cambio por separado, preservando callbacks históricos. La X administrativa no ordena rotar. Tanto la operación bancaria como el acceso del certificador requieren autorización específica.

### Reanudación cuando la configuración vuelva a estar disponible

1. Leer **TAIRET (2) → Staging → Pago ocasional**, incluido el pie de la pantalla y el botón de certificación. Cotejar las marcas informadas por Soporte, los requisitos residuales y cualquier aviso de contacto. No repetir el cliente oficial ni regenerar claves.
2. Si queda pendiente una casilla de creación o confirmación ya demostrada, presentar el caso del 24/11 a la verificación manual ofrecida por Bancard. No convertir la ausencia de marca en motivo automático para repetir el E2E.
3. Si «Recibir rollback» continúa pendiente y no existe evidencia aceptable ya conservada, concretar una autorización nueva para el único caso elegible necesario. Si aparece ya acreditado, no ejecutar una reversa adicional por rutina.
4. Completar los datos administrativos residuales únicamente con un alcance de guardado definido. Conservar el callback histórico. Solicitar certificación sólo después de preparar su acceso y autorizar las pruebas que realizará el proveedor.

### Reversa pendiente y autorización posterior

El manual original **v1.25.1**, pp. 51–56, describe `POST /vpos/api/0.3/single_buy/rollback`. La p. 53 exige un rollback manual exitoso de una **transacción aprobada** para marcar «Recibir rollback». El pedido debe **omitir `test_client`**, no sustituirlo por `false`. Staging y ese campo no son equivalentes. Cancelar un proceso sin pago y recibir `PaymentNotFoundError` no acredita el caso aprobado que exige la casilla.

La ventana documentada es el mismo día y antes de cuponada. Al 03/12, las referencias del 24/11 y 27/11 no se seleccionan para una reversa automática ni se consultan de nuevo sólo para insistir con ellas. Esto no afirma que se haya leído su estado actual de cuponada. Tampoco hay evidencia disponible de un rollback exitoso sin `test_client` que permita dar el requisito por cumplido mientras no se relea el checklist.

`VERIFIED_RUNTIME` El operador de reversa de R1 se probó únicamente en local. Su diario limita el despacho por autorización y sujeto, incluso ante concurrencia o pérdida de acuse. La comprobación se conserva en el expediente `EV_CERT_PAGO_OCASIONAL_LOCAL_20261204_9059aa38_R1`. El requisito «Recibir rollback» todavía necesita evidencia de Bancard si sigue pendiente en el Portal.

La autorización futura, si el requisito persiste, deberá concretar operación elegible, comercio, ambiente, importe, ejecutor, límites de despachos, ventana, costos y tratamiento de acuse incierto. Una compra Staging aprobada y su reversa el mismo día sólo se proponen si falta un caso elegible. No se reutilizan los cupos ni las ventanas agotadas de ensayos anteriores. Un resultado incierto no habilita repetición automática ni una consulta bancaria adicional por esta guía.

Antes de ejecutar se deberá disponer qué ocurrirá con la orden de prueba, sus accesos, stock y correo. El rollback bancario no se equipara automáticamente a anulación de entradas o reposición de cupos. Se preservan las autoridades canónicas, los efectos históricos y la retención; no se fabrican estados financieros. Un `status: success` de rollback acredita el acuse descrito por el manual y debe correlacionarse con su referencia y el resultado en Portal; no demuestra por sí solo una liquidación bancaria final.

La p. 77 del manual establece: completar checks → solicitar certificación con URL/acceso → revisión y compras de prueba del proveedor → habilitación de Producción. No exige un evento comercial contratado. La concesión final corresponde a Bancard.

### Perfil histórico y futuro comercial

`VERIFIED_REPOSITORY` [bancardCallbackProfile.ts](../../functions/api/src/services/bancardCallbackProfile.ts) vincula cada proceso a un perfil. `historical_staging` conserva el receptor y rechaza nuevas compras; `commercial_production` exige claves, ambiente y origen coherentes. No se debe quitar ese binding o sobrescribir claves para habilitar una prueba.

**R2 implementada en local.** La ruta reservada es `/#/evento/certificacion-pago-ocasional`. El B2C usa la URL de Auth y la clave pública de certificación; la API verifica el UID con `auth.getUser` y exige `EVENTS_CERTIFICATION_ENABLED=true` y el perfil `historical_staging` coherente. La edición queda excluida antes del límite del catálogo. El permiso privado vincula el producto/tanda, fecha, destinatario, cuota e importe a la creación canónica. El preparador registra el despacho y la API relee su origen antes del proveedor. Para cerrar, revocar las nuevas admisiones y conservar la 065 y la API compatibles con callbacks tardíos. [Laboratorio R2](../../tests/events-certification/README.md)

**Publicación posterior.** Revalidar la base efectiva, el ledger, los controles de despliegue, los respaldos y el costo. Instalar esquema y API con admisión cerrada antes de exponer el acceso en B2C. El caso propio de R1 y las compras del certificador requieren permisos y autorizaciones distintos. Si el Portal ya acredita rollback, se retiran la compra y la reversa propias. Los 90 minutos y USD 0,25 son una estimación propuesta sin aprobación ni suficiencia demostrada. Se mantienen los acumulados de publicación USD 3/5 y del worker USD 12/15 y su vencimiento vigente. La reversa conserva el tratamiento histórico de orden, reserva, entrada, stock y correo; una primera entrega externa necesita autorización expresa.

La solicitud formal puede desencadenar compras del proveedor y necesita autorización expresa. No se presupone su cantidad, franja o modalidad de acceso; tampoco se promete que una sola compra para rollback complete toda la certificación. Esta preparación no reabre R5, habilita ventas, envía solicitudes, crea infraestructura ni concede gasto nuevo. La habilitación comercial posterior conserva una decisión independiente.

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

### Campos editoriales del perfil público

TAIRET carga la edición en borrador y conserva por separado la autorización para publicar y abrir las ventas. La ubicación, los términos y el número de WhatsApp requieren confirmación del organizador para su **uso público**. El teléfono se recibe en formato internacional E.164 (signo `+` y entre 8 y 15 dígitos). La dirección, el responsable, la foto y la hora de fin se mantienen en los campos existentes. La imagen pública debe usar HTTPS. El laboratorio admite también archivos HTTP de su propio origen loopback.

Guardá los datos opcionales en la clave `events.metadata.publicProfileV1`. La ficha puede omitir cualquiera de los siguientes grupos.

| Campo | Uso y validación |
| --- | --- |
| `coordinates` | Objeto con `latitude` entre −90 y 90 y `longitude` entre −180 y 180, ambas numéricas y finitas. La dirección ya verificada sigue en `events.address`. La cobertura del atlas se comprueba con esas mismas coordenadas. |
| `contactWhatsapp` | Número público confirmado de la organización de **esta edición**. Su ausencia deja deshabilitada la consulta de mesa. |
| `agePolicyLabel`, `tags`, `conditions` | Política textual de hasta 160 caracteres, hasta cinco etiquetas de 40 caracteres y hasta doce condiciones de 240 caracteres. Texto plano. |
| `tables` | Hasta 16 mesas informativas. Cada una necesita un `id` editorial único y estable (slug, máximo 60 caracteres), `name` (100) y `capacity` entera entre 1 y 100. Registrar `priceGs` (entero seguro mayor o igual a 0) y `priceBasis` juntos. `table` significa por mesa y `person` por persona. Ambos pueden omitirse si no se informa precio. `benefits` y `conditions` son listas opcionales de hasta diez textos de 160 y 240 caracteres respectivamente. |

El contacto se guarda una vez por edición. La consulta de mesa utiliza ese número y su identificador editorial. El procedimiento deja el catálogo de entradas, el stock y el precio cobrable bajo sus autoridades existentes. El fin del evento se toma de `events.ends_at`.

En la preparación administrativa local, validá el JSON de **ese bloque** mediante la utilidad existente de TypeScript del proyecto. El siguiente comando se ejecuta desde `functions/api`. Sólo informa el resultado y la ruta de los campos inválidos.

```powershell
Get-Content -Raw -Encoding utf8 ./perfil-editorial.json | node ./node_modules/tsx/dist/cli.mjs ./scripts/validateEventProfile.ts
```

En una intervención administrativa autorizada, la escritura privada se limita al UUID verificado y a la clave del bloque. El siguiente fragmento se utiliza con parámetros del controlador, dentro de su transacción administrativa. `$1` identifica la edición, `$2` contiene el JSON validado y `$3` es la preimagen independiente de esa misma clave, SQL NULL si estaba ausente. Verificá una única fila afectada y releé el bloque y la identidad antes de confirmar. Si la edición o la preimagen cambiaron, conservá el conflicto para revisión.

```sql
update public.events as e
set metadata = pg_catalog.jsonb_set(e.metadata, '{publicProfileV1}', $2::jsonb, true)
where e.id = $1::uuid and e.status = 'draft'
  and (e.metadata->'publicProfileV1') is not distinct from $3::jsonb
returning e.id;
```

`GET /events/catalog/:slug?view=profile` conserva el catálogo canónico y añade `profile` a la respuesta encontrada. La migración local `064_events_public_profile.sql` permite al rol de backend ejecutar exclusivamente la lectura del bloque de una edición publicada con UUID y slug coincidentes. La salida pública distingue contenido disponible, ausente, parcialmente inválido y lectura editorial no disponible. Las consultas anteriores a lista y detalle conservan su formato original. El procedimiento de publicación debe cotejar de nuevo el ledger del destino, incluidos 056 de Free Pass y 060 de Locales Informativos, antes de habilitar una intervención posterior.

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

### Secuencia prevista en V2 antes de la publicación del 03/12

La secuencia siguiente documenta el plan de V2. Los identificadores efectivos del instalador y del ledger constan en el [cierre técnico](CURRENT_STATE.md#publicación-técnica-del-panel-y-el-perfil--03122026).

1. Identificar el destino y su ledger vigente, la autoridad de pago, el worker único, las obligaciones en curso y la retención histórica. Preservar el respaldo y controlar los autodeploys. El alcance de Free Pass conserva el commit `af16899b4ef0ee9971ad1d8af736fe7f397f4a44` y su archivo `056_individual_club_free_pass.sql`.
2. Se proponen estos identificadores de ledger para registrar los tres cuerpos en este orden, `20261127000057 / events_panel_commercial_reads`, `20261127000058 / events_panel_operational_reads`, `20261127000059 / events_panel_order_resends`. Verificar por contenido las tres fuentes del manifiesto V2 y ausencia de conflicto por versión y nombre en el destino real antes de ejecutar. Los archivos contienen sus transacciones de DDL. En la futura intervención se debe usar el instalador que vincule cada transacción a su registro de ledger y al hash del cuerpo. Ante acuse incierto se releen ambos antes de cualquier repetición. La selección excluye 055 bancaria y 056 de Free Pass. [057](../../infra/sql/migrations/057_events_panel_commercial_reads.sql) · [058](../../infra/sql/migrations/058_events_panel_operational_reads.sql) · [059](../../infra/sql/migrations/059_events_panel_order_resends.sql)
3. Recargar el catálogo PostgREST y comprobar privilegios de las nuevas firmas. Drenar y reemplazar el único worker compatible antes de exponer el comando de reenvío en la API. Conservar el correo legacy de Access deshabilitado y la retención histórica activa. No iniciar otro emisor.
4. Publicar la API que incluye el login, la Actividad y las rutas canónicas, comprobar las lecturas y los límites efectivos de roles, y después publicar el panel. El diseño definitivo sigue a cargo del propietario. Cualquier apertura comercial, ensayo bancario o gasto necesita su propio alcance.
5. En un cierre o reversión, contener nuevas solicitudes, conservar intentos, decisiones, retenciones y recibos, y resolver el trabajo iniciado con un único worker compatible. El respaldo consistente debe incluir las tablas privadas `access_event_resend.decisions` y `access_event_resend.requests`, sus definiciones y permisos, las admisiones e intentos canónicos y la actividad relacionada. No restaurar globalmente la base ni liberar una obligación ambigua. El período y los topes de continuidad del worker siguen siendo los del 26/11/2026 al 26/12/2026 a las 13:25:50 de Asunción, con freno USD 12 y máximo USD 15.

## Panel definitivo del organizador

El HTML aprobado define la composición y los temas del panel Events. La sesión y los datos provienen de Auth, `event_panel_users`, la API y las fuentes canónicas. Owner inicia en Resumen y accede a las cinco secciones. Staff inicia en Check-in y dispone de Entradas, Check-in y Actividad. El login compartido conserva el destino Local y el requisito de enlace para membresías múltiples.

| Vista o acción | Fuente y frontera |
| --- | --- |
| Resumen, ventas y Excel | El lector 061 deriva la cohorte reconocida de Access antes de contar, paginar, abrir un UUID o exportar. El período usa `paidAt` en la zona de la edición. Las series por producto y el bruto atribuible usan los ítems históricos; la compra completa conserva su total. Oferta y asistencia se leen a escala de la edición. La oferta actual muestra precio, multiplicador, reservas y stock del catálogo vigente. |
| Entradas y puerta | El lector 062 usa la orden y los datos congelados del acceso para los seis criterios. Ambos roles buscan por JSON en el cuerpo. Sólo Owner recibe los contactos autorizados y Excel. El código se pide por separado, con la misma guarda de lectura que el PNG y sin caché. Ver una ficha, copiar o buscar conserva el uso; la validación llama a la autoridad canónica con selección explícita. |
| Entrega y reenvío | Owner consulta la obligación, el destinatario original, las entradas elegibles y el resultado durable. Un acuse incierto conserva su UUID para recuperar la decisión. La 059 sigue siendo el único comando y el worker sigue siendo el único emisor. La aceptación por el proveedor acredita sólo esa etapa. |
| Actividad | El lector 063 combina compras reconocidas, acciones de emisión/entrega de M053, solicitudes de 059 y primer uso de `access_entries`. Staff recibe únicamente emisión y puerta. Actor, referencia y método acompañan el hecho cuando hay respaldo. El nombre actual de membresía se identifica como tal. El duplicado conserva el primer registro. |
| Ficha pública | Usa el origen B2C autorizado y el slug de la edición publicada en `/#/evento/{slug}`. Cuando falta la ficha habilitada, el panel indica su indisponibilidad. |

### Plan de instalación del panel previo al cierre del 03/12

Sobre un destino verificado con el contrato v1.6.3 y la población compatible, se mantiene el orden V2 057 → 058 → 059, con sus bytes aceptados. Las tres sucesoras propuestas tienen identidad independiente. Sus hashes cubren cada archivo completo, incluida la transacción.

| Orden e identidad propuesta para el ledger | SHA-256 |
| --- | --- |
| `20261130000061 / events_organizer_commercial` | `db220c2d2bb870fb8230f298f2742468c05a445f4efd03550e6b8bd364984983` |
| `20261130000062 / events_organizer_entries` | `17a5fa175af769ccd7c0267ad9a14ace7c8cdc9293f573d609626208e70b634b` |
| `20261130000063 / events_organizer_activity` | `2c6f846c781601f189b2e158e5cba0a5a176b81293f7b0696c6728f7783f8dc1` |

Antes de publicar, cotejar versiones, nombres y cuerpos con el ledger efectivo, tomar el respaldo y controlar promociones automáticas. Instalar cada cuerpo exacto en el orden anterior y recargar el catálogo PostgREST. Verificar permisos del rol de servicio, membresía y denegación de accesos comerciales de Staff. Mantener un único worker compatible con 059, el hold histórico y el correo legacy de Access deshabilitado. Publicar la API y después el panel que la consume. Si falla el panel, retirar la versión de interfaz afectada y conservar obligaciones, decisiones y acuses. El comando y las escrituras de Access conservan sus autoridades V2. Los archivos del laboratorio son exclusivos de la revisión local.

El inventario local reservó `056_individual_club_free_pass.sql`, commit `af16899b4ef0ee9971ad1d8af736fe7f397f4a44`, SHA-256 `eca72944e407476b86d544eeb791e7882effea8f02edf7a1b81d613daffaf461`; y `060_local_commercial_mode.sql`, commit `ffeb9b24c8c12318e8fd02b3f5c40fc9d46247c3`, SHA-256 `3819475a1aad3ef6d1da1155f421c854209c47445661d05e7c186f677255b280`. Se cotejaron sus objetos y quedaron fuera de la instalación y pruebas conjuntas.

El laboratorio puede reiniciarse con las dos sesiones, las fixtures y los builds preparados. El proveedor es local e inerte. La continuidad del worker publicado conserva el vencimiento del 26/12/2026 a las 13:25:50 de Asunción y los límites de USD 12/15. El lote no midió facturación viva. [Procedimiento, búsquedas y parada](../../tests/events-panel-final/lab/README.md)

## Fuentes de implementación

- [Catálogo público](../../functions/api/src/services/eventsCatalog.ts).
- [Contratos tipados de Events](../../functions/api/src/schemas/eventsV1Contracts/index.ts).
- [Perfil bancario](../../functions/api/src/services/bancardCallbackProfile.ts).
- [Funciones canónicas de autorización y emisión](../../infra/sql/migrations/053_access_events_checkout_confirmation_and_fulfillment_contract_r2.sql).
- [Lectura y check-in canónico](../../infra/sql/migrations/054_access_events_catalog_backend_read.sql).
- [Invariantes de Access](../access-core/INVARIANTS.md).

Las migraciones citadas identifican contratos existentes. Este procedimiento no las aplica ni modifica.

## Publicación técnica de la integración del 02/12

`VERIFIED_RUNTIME` Esta secuencia se ejecutó el 03/12/2026 para `9cf684c5`. Los deployments, el ledger y el estado comercial vigente están en [el cierre de publicación](CURRENT_STATE.md#publicación-técnica-del-panel-y-el-perfil--03122026). El procedimiento que sigue conserva las precondiciones del corte anterior.

El panel R2.2 y el perfil público R1.1 están aceptados. El expediente local `EV_INTEGRACION_PUBLICACION_20261202_8e921` vincula el commit integrado a los SHA del despacho y a sus recibos. Antes de solicitar la ejecución, revalidar el ref remoto, los destinos, los controles de promoción, la vía de recuperación y el margen de publicación. Los acumulados y el plazo del worker se conservan desde sus T0 originales.

1. Preparar la recuperación de cada componente y un respaldo legible del corte. Contener los despliegues automáticos y las promociones antes de cualquier push que los active. Preservar cambios pendientes ajenos. Mantener el ingreso comercial cerrado y cero ediciones publicadas.
2. Verificar en Tairet-DB las 23 filas esperadas, v1.6.3 y 060, los permisos de lectura de locales, la retención administrativa y la autoridad canónica. El procedimiento contempla un único despacho para instalar 057, 058, 059, 061, 062, 063 y 064 en una transacción. El ledger conserva los originales y añade una fila por fuente. Ante un acuse incierto, identificar primero la sesión y releer el ledger y los objetos desde una conexión nueva. Tras el COMMIT, verificar caché y firmas de PostgREST.
3. Antes de exponer los reenvíos, drenar los ciclos y sustituir el consumidor en **el mismo servicio worker**. Verificar una sola réplica efectiva y la firma de cuatro argumentos de la 059. Conservar retenciones, acuses y obligaciones en curso. Reemplazar luego la API por la revisión integrada con `historical_staging`, el correo general de Bares habilitado y el envío legacy directo de Access deshabilitado. Publicar el panel y el B2C después de la verificación de la API.
4. Comprobar en lectura los aliases, el acceso Owner/Staff, catálogo vacío de Events, locales informativos, convocatoria y estado del único consumidor. Restaurar los automatismos previos registrados. Si ya existen obligaciones de reenvío, la recuperación mantiene esquema y consumidor compatibles o contiene las admisiones hasta restituirlos. Conservar la primera entrega y el historial de Local y Events.

La certificación bancaria, la carga administrativa de una edición comercial y la habilitación de sus ventas tienen sus propias condiciones y autorizaciones. Se conserva el cierre de R5.
