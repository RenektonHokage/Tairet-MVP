# Events · Preparación comercial y alta administrativa

Decisión del propietario del **27/11/2026, Asunción**. El estado vigente y los hitos aceptados se mantienen en [CURRENT_STATE.md](CURRENT_STATE.md). Este documento describe el procedimiento; no concede autorización de ejecución.

## Modalidad y alcance

- Las **ventas** de Events usarán exclusivamente **Bancard Pago Ocasional**. No se ofrecerán cobros por transferencia externa ni se desarrollará el modelo comercial anterior de Ibiza.
- Las funciones históricas de Access se conservan. La decisión comercial no elimina contratos compartidos ni cambia la autoridad financiera.
- Las cortesías no se presentan como ventas. Su operación y eventual interfaz se evaluarán al revisar la UI/UX del propietario; no se activa su emisión por este documento.
- UI/UX completa a cargo del propietario. Fuera del lote actual: nuevos formularios de emisión, reenvíos, métricas, resúmenes, exportaciones y administración de entradas.
- Correcciones locales autorizadas: destino después del login y lectura de Actividad desde Access. Sin publicación, migraciones, compras, consultas bancarias, reversas, envíos ni ampliaciones de gasto.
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

## Funcionalidades reservadas para la propuesta de UI/UX

| Interés del propietario | Base actual | Decisión pospuesta |
| --- | --- | --- |
| Cortesías | Operación canónica administrativa instalada | Conexión al panel, permisos, cupos y flujo concreto |
| Búsqueda de asistentes | Búsqueda canónica por referencia exacta de compra | Búsqueda por nombre, email o documento, si el diseño la requiere |
| Reenvío de correo | Entrega durable; botón actual deshabilitado | Operación compatible con autoridad/estado del correo, sin reutilizar el emisor legacy |
| Resúmenes y métricas | Hechos canónicos de órdenes, entradas, entrega y uso | Métricas, definiciones, filtros y lectores necesarios |
| Gestión de entradas | Listado, filtros, QR y check-in | Nuevas acciones como anulación, edición o exportación |

Esta tabla conserva opciones, no una autorización para implementarlas. Los endpoints legacy no se conectan a las pantallas nuevas sólo por compartir un nombre.

## Fuentes de implementación

- [Catálogo público](../../functions/api/src/services/eventsCatalog.ts).
- [Contratos tipados de Events](../../functions/api/src/schemas/eventsV1Contracts/index.ts).
- [Perfil bancario](../../functions/api/src/services/bancardCallbackProfile.ts).
- [Funciones canónicas de autorización y emisión](../../infra/sql/migrations/053_access_events_checkout_confirmation_and_fulfillment_contract_r2.sql).
- [Lectura y check-in canónico](../../infra/sql/migrations/054_access_events_catalog_backend_read.sql).
- [Invariantes de Access](../access-core/INVARIANTS.md).

Las migraciones citadas identifican contratos existentes. Este procedimiento no las aplica ni modifica.
