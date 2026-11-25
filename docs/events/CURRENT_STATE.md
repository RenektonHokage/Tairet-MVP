# Events · Estado al 25/11/2026

**Callback público auténtico acreditado en Bancard Staging. R5 cerrado.** El 24/11 una compra de 5.000 PYG recibió confirmación por callback, emitió dos entradas y entregó un correo al buzón QA. Las dos entradas nuevas siguen sin usar. El ensayo del 23/11 conserva su conciliación por consulta y su check-in con duplicado. La webcam física en PC quedó validada en el laboratorio el 24/11.

## Pareja histórica de Local · v1.6.2

`REPORTED` **Corte de Tairet-DB del 25/11, 19:57–20:00 de Asunción.** La revisión privada identificó exactamente una coincidencia: el ticket del recibo diagnosticado está en el ID y el callback de la otra orden pagada y usada, con correo `not_sent`. Comercio, importe, moneda y código de autorización coinciden. Las referencias difieren y cada callback se correlaciona con su propio sujeto. El corte tenía 21 filas de ledger. El expediente no atribuye una causa al ticket compartido.

`VERIFIED_RUNTIME` **Laboratorio local.** El SQL exacto v1.6.1 rechazó la pareja sintética. La variante v1.6.2 la adoptó. El handler reconoció cada recibo firmado y recuperó el acuse perdido con una relectura por orden. Firmas o intentos intercambiados y terceros con el mismo identificador se rechazaron. El conflicto de un pago ordinario siguió su decisión de revisión. La retención continuó activa, sin nuevas entradas ni envíos, y las 15 tablas conservaron sus huellas. La operación productiva se registra por separado desde su inicio efectivo. [Artefacto y condiciones](../../infra/sql/transitions/events-populated-pg17.6/README.md)

## Replay histórico de Local · candidata v1.6.1

`VERIFIED_RUNTIME` **Laboratorio local, PostgreSQL 17.6 y PostgREST 13.0.7.** Con dos identificadores sintéticos distintos se reprodujo el rechazo de instalación de v1.6. La nueva transición conserva el identificador del intento, el ticket del callback original, ambos diagnósticos y los hechos de pago, reserva, emisión, uso y entrega. El handler autenticó el replay original, obtuvo HTTP 200 y recuperó su acuse con una sola relectura ante la pérdida de respuesta. Las 15 tablas de negocio conservaron sus huellas. El ticket sustituido por el identificador del intento y el mensaje firmado con otro detalle se rechazaron.

`VERIFIED_REPOSITORY` **Alcance.** La excepción se limita al recibo histórico privado de la orden Local pagada, usada y enviada. La comparación omite únicamente la hora local de llegada. El ticket de otro intento impide el reconocimiento. La decisión permanece en `confirm_bancard_access_payment`. El cuerpo del ledger y su versión `20261125000002` pertenecen a esta candidata local. La última lectura de Producción sigue siendo la de R2. Una publicación requerirá cotejar nuevamente el corte y acreditar la ausencia de colisión del ticket. [Transición y condiciones](../../infra/sql/transitions/events-populated-pg17.6/README.md)

## Publicación técnica v1.6 · R2 del 25/11/2026

**Intervención detenida en la lectura previa al corte.** La ventana comenzó a las 18:50:10 de Asunción (21:50:10 UTC) y se cerró a las 19:23:11 (22:23:11 UTC). El commit local aceptado sigue siendo `bf2963da513c7c8656a1848f9297d8c1768f70fb`. GitHub conserva `main` en `0df4ab745dfafe3b101613e1d75947717210757a`. Las 21 filas anteriores del ledger siguen presentes. La fila `20261125000001` sigue ausente.

`VERIFIED_RUNTIME` **Tairet-DB, dos lecturas sin escritura.** La única orden Local pagada, usada y con correo enviado que conserva ambos diagnósticos tiene los dos identificadores presentes. El valor de `payment_attempts.provider_transaction_id` difiere de `callback_payload.ticket_number`, incluso al quitar espacios de los extremos. S/00, orden, referencia, importe, moneda y despacho conservan su correlación. El SQL aprobado exige que el identificador almacenado sea nulo o igual al ticket original. Su comprobación de adopción aplica ese predicado a la misma observación persistida. La instalación quedó sin ejecutar. La siguiente decisión corresponde únicamente al reconocimiento y la relectura idempotente de esa clase, preservando ambos valores y los dos diagnósticos.

`VERIFIED_RUNTIME` **Receptor y conservación.** En la réplica pública de Railway se cotejaron en memoria ambas claves del proceso que escuchaba en 8080 contra la configuración actual comprobada por el propietario. La API apuntaba a Tairet-DB y a Bancard Staging. El objeto vacío obtuvo el HTTP 400 previsto antes de la decisión financiera. El Portal conservó su último destino registrado en R5. El patch ajeno continuó staged. La retención administrativa, la barrera temporal de compras y el worker durable quedaron sin instalar. Las dos webs conservan sus revisiones anteriores. El ingreso comercial sigue sin habilitar y R5 permanece cerrado.

La orden afectada es distinta de `260621000000001` y `260621000000002`. Se conserva la incertidumbre retroactiva aceptada, la evidencia de aprobación histórica S/00 y el HTTP 500 de la segunda referencia. El estado bancario actual y la causa de ese 500 siguen sin determinarse. La cámara en PC conserva su aceptación y Android su limitación específica. Expediente local `EV_EVENTS_PUBLICACION_CONTROLADA_20261125T215010Z_v1.6_R2_c3d60c8807`.

## Publicación técnica v1.6 · corte del 25/11/2026

**Detenida antes de la primera mutación productiva.** La ventana comenzó a las 13:58:33 de Asunción (16:58:33 UTC). La candidata local `bf2963da513c7c8656a1848f9297d8c1768f70fb` conserva su aceptación. En Tairet-DB coincidieron las 50 agrupaciones de catálogo, las cuatro funciones y las 21 identidades del ledger. Se observaron diez emisiones, nueve correos marcados enviados, una entrada usada con correo pendiente y dos reservas vencidas.

`REPORTED` El propietario observó en el Portal Staging el dominio de R5 con la ruta `/payments/bancard/confirm`. `VERIFIED_RUNTIME` El cotejo local de la identidad pública de ese mismo perfil coincidió con el comercio único de los doce despachos históricos. La API histórica reside en `tairetapi-production.up.railway.app`. Con el callback registrado en R5 y el sandbox cerrado, falta una vía acreditada para recibir las notificaciones en el destino productivo. La siguiente decisión se limita a verificar el receptor histórico y autorizar la corrección del callback de ese perfil Staging.

Al cierre, GitHub continuaba en `0df4ab7`, la API en `ddf8cfc8` y los dos frontends en las revisiones previas. La fila v1.6 del ledger seguía ausente. La retención administrativa y el worker durable continúan pendientes de instalación en Producción. El cierre de nuevas compras en el servidor productivo quedó sin acreditar. El propietario y administrador de Tairet asumió el seguimiento económico de los primeros 30 días cuando exista un traspaso satisfactorio. Expediente local `EV_EVENTS_PUBLICACION_CONTROLADA_20261125T165833Z_v1.6_R1_adecd7d310`.

## Transición poblada v1.6 · decisión de publicación pendiente

`VERIFIED_RUNTIME` **Laboratorio local con PostgreSQL 17.6 y PostgREST 13.0.7.** La réplica con el conflicto histórico recorrió 046–054 en una sola transacción. Conservó diez emisiones, nueve marcadores de correo enviado y dos pendientes Staging vencidos con sus reservas. Una orden pagada y usada conservó S/00 y ambos diagnósticos. Tras perder deliberadamente su acuse de replay, el handler obtuvo HTTP 200 con una sola relectura y las 15 tablas cotejadas conservaron sus huellas. Una orden distinta, usada y con `not_sent`, conserva el correo pendiente bajo retención administrativa anterior al claim. Otro Local elegible alcanzó su admisión en el laboratorio.

`VERIFIED_REPOSITORY` **Candidata de publicación.** El SQL completo tiene SHA-256 `87bbb48bafbe09bbf62d3b9902c3bc6852c6f59b8621e345eb34f7b7c44fc601`. El ledger reservado es `20261125000001 / events_populated_pg176_c46_c54_v16`. La matriz de las tres tablas compartidas conserva 53 derechos nominales por columna. Se probaron propietario, servicio, anónimo y autenticado, rechazo de deriva y rollback. El despacho histórico y el futuro comercio tienen perfiles de ingreso explícitos. La autoridad financiera continúa en `confirm_bancard_access_payment`.

`UNKNOWN` **Destino al encendido.** La última lectura de Tairet-DB es v1.4/v1.5. Antes de publicar falta cotejar de nuevo preimágenes y agregado, drenar emisores salientes, acreditar recepción durante los locks, configurar los dos perfiles y designar al único emisor durable. La decisión de apertura comercial sigue pendiente. R5 conserva el cierre. La webcam física en PC tiene aceptación local. Android permanece sin validar. [Propuesta y secuencia](../../infra/sql/transitions/events-populated-pg17.6/README.md) · [Ensayo reproducible](../../tests/events-transition/rehearse_populated.py)

## Producto, código y aceptación local

`VERIFIED_REPOSITORY`. Events tiene entidad y membresía propias. La decisión R6C2 sitúa en Access la autoridad transaccional de órdenes, pago, emisión y validación. R2C2 conserva el roadmap. Las banderas iniciales de Stage B del índice P0-01 y el plan Ibiza describen cortes anteriores. Los documentos de decisión están en `docs/events/00_EVENTS_CANONICAL_INDEX.md` y `docs/events/EVENTS_CANONICAL_DATA_PLANE_DECISION_R6.md` del commit de Events.

| Hito local | Alcance aceptado |
| --- | --- |
| `9b08827` → `159deeca` | M053 V30 con F01/F02 cerrados y flujo R2/054 de catálogo, checkout, recuperación y check-in QR/manual en `access_entries`. En PostgREST local, 10 casos de compra/recuperación pasaron con proveedores simulados. Check-in conservó 8 PASS/1 FAIL de expectativa ACL y un suplemento PASS. |
| `91f9df9` | Perfil hosted R8 para instalación nueva. El manifiesto fija las fuentes físicas y el orden, incluido el bootstrap RLS. |
| `b17a1cc47cbbcf09fab593c944e7ce5b4cecd65c` | Listado canónico del EventPanel con lectura autenticada por evento. La aceptación local del listado registró 15 pruebas unitarias y 12 PostgreSQL/PostgREST con proveedor Auth simulado. |

Al corte del 20/11 el HEAD de `codex/events-v1-functional-flow-r1-906bd5fb` era `b17a1cc`. No era ancestro de `main` (`b5a23f4`) y esa rama no figuró entre las heads anunciadas por `origin` el 20/11. Las migraciones Events 050–054 pertenecen a esta línea. El manifiesto `infra/sql/profiles/events-hosted-r8/manifest.json` se lee en ese commit. La [tabla de migraciones por área](../CONTEXT_INDEX.md) distingue esta instalación de las 050–052 publicadas para locales.

## Antecedentes del sandbox hasta el 20/11

`VERIFIED_RUNTIME` **histórico del sandbox privado R5 y Bancard Staging**. El 07/11 se completaron los 57 pasos del perfil R8 en el destino aislado. El 08/11 la creación del proceso había recibido un 403 del proveedor. El 20/11, una comprobación directa de Single Buy obtuvo HTTP 200 y un proceso válido. Después, el ensayo atendido usó el checkout alojado del producto. El expediente vinculó sus 658 archivos de producto a `b17a1cc`.

| Tramo del 20/11 | Resultado al cierre de ese día |
| --- | --- |
| Checkout y banco | Una orden, un despacho y una operación aprobada en el portal de Staging. |
| Callback y estado canónico | El POST original devolvió `403 QA_OPERATIONS_DISABLED` antes de persistir confirmación. Orden `pending_payment`, intento `provider_ready`, reserva `reserved` al cotejo del 20/11. |
| Corrección del receptor | Se corrigió la capa QA de despliegue. Pasaron 28 controles locales y dos sondas alojadas con cuerpo inválido alcanzaron el handler (400 esperado). Cero reentregas auténticas hasta la parada. |
| Emisión, correo y puerta | Cero entradas emitidas, ciclos del worker, intentos de correo y usos de QR. En ese corte quedaron pendientes la recuperación, la recepción real en buzón, el primer check-in físico y el duplicado. |

El propietario informó que solicitó a Bancard la reentrega de la notificación original (`REPORTED`). Al cerrar el expediente seguían pendientes respuesta y número de caso. La aprobación del banco conserva su procedencia externa. Al cierre del 20/11, Events aún carecía de evidencia bancaria persistida para continuar esa orden.

## Cierre del 20/11

`VERIFIED_RUNTIME` **al cierre del 20/11, hora de Asunción**. Se cotejaron las copias de respaldo y los datos preservados. A las 18:45 la API y el worker de Railway figuraban offline, con cero despliegues activos. El proyecto de base QA se trasladó a Free y a las 18:54 se verificó su pausa. La evidencia de preparación previa (`READY_FOR_ATTENDED_E2E`) quedó superada por este cierre. Una reapertura, reentrega o ensayo posterior requiere su propia autorización.

La integración funcional local quedó aceptada. El despliegue productivo de este candidato y las ventas reales estaban `UNKNOWN` en ese corte.

**Fuentes hasta el 20/11 del expediente `TAIRET-Events-Flow`.** `REVIEW-R2-054-R1-c61dce27` y `REVIEW-EVENTPANEL-ENTRIES-R1-e604eb88` documentan las aceptaciones locales. `EV_SANDBOX_CANONICAL_READY_R5_e349e1c5/001_RESULTADO_R5_e349e1c5.md` documenta la instalación. Para el cierre atendido, consultar `EV_R5_20261120_R1_91788560/entrega-atendida/RESUMEN.md` (SHA-256 `dea2fd2d8d0eca4bf51cc73b9036f288a0bea037c95a9dbdfd105566d9ee4f1c`) y sus recibos `evidence/FINAL_STAGE_RESULTS_PUBLIC_RECORD.json` y `evidence/FINAL_CLOSURE_COMPLETION_PUBLIC_RECORD.json`. La prueba directa figura aparte en `TAIRET_BANCARD_STAGING_SINGLE_BUY_RECHECK_20261120_R1/RESULTADO_SINGLE_BUY_STAGING_20261120.md`.

## Ensayo atendido del 23/11/2026

`VERIFIED_RUNTIME` **Bancard Staging y R5**, según los recibos conservados. Para la referencia `261123000000004`, de 5.000 PYG, se ejecutó una única consulta de contingencia mediante `https_correlated_v1`. Se persistió la aprobación y `confirm_bancard_access_payment` dejó la orden pagada y el intento aprobado. La reserva pasó a consumida. Se emitieron dos entradas y Resend aceptó un único correo. El propietario confirmó en su buzón la recepción de ambas entradas (`REPORTED`).

A las 16:09:45 y 16:15:32 de Asunción, ambos POST al callback pasaron las condiciones de método y autoridad. La query no vacía hizo fallar la comparación de URI en Caddy. Ambos recibieron `403 QA_OPERATIONS_DISABLED` antes del wrapper. El horario comunicado por Soporte coincide con el segundo ingreso. Su referencia bancaria, la composición y el origen de la query y la causa de los rechazos anteriores siguen `UNKNOWN`. El cierre del ticket de Soporte carece de un acuse autenticado del handler.

El check-in registró once POST. Hubo cinco 409, un `checked_in` a las 16:54:17, un `already_used` a las 16:54:29 y otros cuatro 409. El duplicado conservó la hora original y hubo un solo consumo. La otra entrada nueva y las dos históricas siguieron sin usar. El duplicado ocurrió antes del segundo aviso al propietario y del corte independiente de las 16:55:54. El propietario informó uso del selector de archivos, reintentos, un mensaje de resultado incierto y la etiqueta «Usada» en el listado. La correspondencia entre cada error visible y cada POST sigue `UNKNOWN`.

Al cierre de R5 quedaban por acreditar la recepción pública de una notificación auténtica de Bancard que valide el handler y el uso de la cámara de un teléfono con resultados visibles de primer uso y duplicado. La integración comercial sigue pendiente. Los [gates de autoridad de Access](../access-core/ROADMAP.md) mantienen su propio alcance.

## Cierre y custodia de R5

`VERIFIED_RUNTIME` **al cierre del 23/11, R5 privado**. Se preservaron las tres órdenes anteriores, incluida la del 08/11. El corte de 80 tablas, con `access_bancard_evidence`, coincidió con la relectura tras detener los despliegues QA de Railway. Se retiraron los bindings temporales y se conservaron las previews protegidas. El mismo Supabase Free quedó en pausa a las 17:05:04 de Asunción. El panel mostraba restauración hasta el 28/12/2027.

Desde el T0 del 20/11/2026 a las 15:09:37 de Asunción, el acumulado conservador conocido al cierre era USD 0,127901. El nominal medido de Railway fue USD 0,008310 y ya forma parte de ese cálculo. Siguen pendientes la factura neta y la imputación individual del correo. El freno histórico fue USD 3 y el máximo USD 5. Este lote cuenta únicamente con autorización local.

**Evidencia del 23/11.** En `TAIRET-Events-Flow/EV_R5_NORMAL_ATENDIDO_ff3cbd9b5f`, `RESULTADO.md` identifica los recibos por etapa. ZIP SHA256 `3690d2a1a266bc487c9791b35b2bb1bc545d9ecfcc063535d7d9fd01e3362a90`, Content ID `781c63300a2749d9a3bc1c49d99ce96a340703bec0bc673e6fe2b20b3efb7f90`.

## Comprobación local posterior al ensayo

`VERIFIED_RUNTIME` **laboratorio local, 23/11/2026**. La candidata del Caddyfile QA admite el path original exacto del callback con query ausente, vacía o no vacía y retira los parámetros antes del control de sujeto. Se mantienen los límites de método, autoridad y puerto. En 35 casos con Caddy 2.10.2, el wrapper y el handler aceptados, el callback sintético firmado y su duplicado obtuvieron el acuse canónico. PostgreSQL descartable conservó una autorización, dos entradas y la misma obligación de entrega. Los fallos de firma y sujeto siguieron rechazándose.

Con el componente y el adaptador de la preview se reprodujo que un rechazo podía dejar visible el resultado anterior y que el resultado de QR podía quedar fuera de la vista. La candidata limpia el resultado al iniciar otro gesto, muestra el acuse junto al escáner y distingue un rechazo explícito de una respuesta incierta. En Chrome local se comprobaron `checked_in`, `already_used` con la misma hora, una sola petición ante detecciones repetidas, pausa y continuación deliberada. El laboratorio de teléfono está preparado con QR sintético, ZXing y transporte en loopback. La evidencia automatizada de ese lote usa archivo o vídeo sintético.

Los parches, las identidades por archivo y las instrucciones de reproducción están en el expediente técnico `TAIRET-Events-Flow/EV_LOCAL_RECEPTOR_CAMARA_369053bf`.

### Comprobación atendida por archivo del 23/11/2026

`VERIFIED_RUNTIME` **laboratorio local, hora de Asunción**. El propietario seleccionó dos veces el mismo QR sintético como archivo. El primer gesto registró `checked_in` a las 23:29:10.750. Antes de habilitar el segundo se guardó un corte independiente con una solicitud y un uso. El segundo gesto registró `already_used` a las 23:30:40.024 y conservó la marca original de las 23:29:10.750. Ambos acuses HTTP 200 quedaron correlacionados con el resultado visible y la pausa del escáner. El corte final tuvo **dos solicitudes y un consumo**.

`REPORTED` **observación del propietario**. Vio «Entrada validada» y después «Entrada ya utilizada». Ambas tarjetas mostraron «Usada en» a las 11:29 p. m. y método `qr`. La traza identifica el medio de captura como `file`. La conexión de depuración USB del Android quedó pendiente de autenticación. Al cierre de esa sesión por archivo seguían pendientes la prueba con cámara física y el callback público auténtico.

El servidor de loopback terminó y el puerto 48137 quedó libre. Los cortes y su cotejo se conservan en `TAIRET-Events-Flow/EV_CAMARA_ANDROID_LOCAL_6869e8e6d1a4/06_COTEJO_DOS_GESTOS.json`, con el cierre en `07_CIERRE.json`.

## Cámara física validada en PC · 24/11/2026

`VERIFIED_RUNTIME` **laboratorio de loopback en Windows 11 Pro, hora de Asunción**. La candidata `2bce57ccdcbd877420e837067dd6451fffb0666a5d484616a32c20e50ec7cb65` registró dos gestos con `source=camera` y una pista de vídeo en vivo. El primer acuse HTTP 200 fue `checked_in` a las 09:37:19.730. A las 09:37:19.938 se conservó un corte independiente con una solicitud, un uso, resultado visible y escáner en pausa. Después del aviso, «Escanear otro» y la segunda lectura del mismo QR produjeron `already_used` a las 09:38:43.439. Se conservó la hora original al milisegundo. El validador aceptado verificó dos solicitudes, dos resultados visibles, dos pausas y **un solo uso en el laboratorio**.

`REPORTED` **observación del propietario**. En Brave vio la imagen en vivo de su webcam física, «Entrada validada» y luego «Entrada ya utilizada». Ambos resultados mostraron las 09:37 a. m. Confirmó el cierre de la vista en vivo. Windows enumeró `USB Camera` sin error. El proceso local terminó, el puerto 48141 quedó libre y el último corte coincidió con el verificado. Los cortes, la validación y la constatación están en `TAIRET-Events-Flow/EV_EVENTS_V1_WEBCAM_PC_20261124_v1.1_8731b523`.

Al cierre del laboratorio de cámara, la prueba física acreditada era la de PC. Android y la recepción externa del callback seguían pendientes en ese corte.

## Callback público y entrega en Staging · 24/11/2026

`VERIFIED_RUNTIME`. Una compra alojada en TAIRET (2) Staging por 5.000 PYG creó una orden y un intento, referencia `261124000000005`. A las 12:55:15 de Asunción, el POST auténtico con query no vacía atravesó el Caddyfile nominal y el wrapper lo vinculó al checkout de la misma instancia. El handler validó el mensaje y `confirm_bancard_access_payment` dejó la orden pagada, el intento aprobado S/00 y una autorización `APPROVED_PAYMENT`. Railway registró HTTP 200. La lectura de la orden devolvió `callback_recorded=true`, `callback_correlated=true` y `query_proof=null`.

`REPORTED`. Para esa referencia y hora, el propietario comprobó en el Portal de Bancard la notificación exitosa y el cuerpo literal `{"status":"success"}`. El handler emitió las dos entradas antes del arranque del worker (`VERIFIED_RUNTIME`). Un solo ciclo de correo produjo una admisión y una llamada aceptada por Resend a las 13:03. El propietario vio ambas entradas con sus QR en Gmail y «Enviado» en el B2C. Quedaron dos entradas nuevas sin usar, cero consultas bancarias, cero reentregas solicitadas y cero check-ins nuevos.

`VERIFIED_RUNTIME`. El corte pasó de cuatro a cinco órdenes y de cuatro a cinco intentos. Se conservaron las cuatro órdenes anteriores, tres observaciones y tres despachos históricos de conciliación. El respaldo privado incluyó 80 tablas y coincidió después de detener Railway. API y worker quedaron offline. Supabase Free quedó pausado y su panel mostró restauración hasta el **29/12/2027**. El acumulado conservador conocido desde T0 fue **USD 0,133233**, con factura neta pendiente.

El ensayo acredita el flujo de Staging desde compra hasta buzón. La prueba de cámara de Android continúa pendiente. El uso comercial en Producción queda sujeto a su propia habilitación. Informe y pruebas de cierre en `TAIRET-Events-Flow/EV_R5_CALLBACK_ATENDIDO_d10ab929`, entrega **v1.2**.

## Integración local de producto v1.3 · 24/11/2026

`VERIFIED_REPOSITORY`. El remoto anunció `refs/heads/main` en `0df4ab745dfafe3b101613e1d75947717210757a`. El `main` local estaba en `c55bcc24532da1e11db2ebe3acfab56f3685a088`. El ancestro común con Events `b17a1cc47cbbcf09fab593c944e7ce5b4cecd65c` es `05ff39dc340d98cddd01835a3d7bf01982a1f415`. La candidata usa como base la revisión anunciada por el remoto y conserva su portada de prelanzamiento, enlaces públicos, archivo Halloween, Bares y Free Pass. El listado `/eventos` reemplaza el aviso de próxima apertura y la ficha `/evento/:eventId` lee el catálogo canónico. El router público, el estado de pago, la autenticación del panel y el montaje existente del callback se reutilizan.

La candidata reúne 83 archivos de producto, pruebas, fuentes SQL y controles, más estos dos documentos. Identidad de los 83 archivos `e21b8c453d936a92a4ec085082612a435eb0c627b31ff4fbc7d3fb62b10cff42`. Las fuentes proceden de la línea funcional `b17a1cc`, la conciliación HTTPS `d70f1e6c` y los tres archivos del escáner de `2bce57cc`. El constructor de la sesión del checkout declara y asigna explícitamente sus tres campos, y dos páginas de Events importan cinco módulos por ruta relativa para respetar la configuración TypeScript del B2C. Se conservaron los ocho casos de recuperación del intento. La publicación propuesta empaqueta las aplicaciones por sus entradas compiladas. El Caddyfile, los fixtures, los permisos temporales y el operador de ensayo de R5 permanecen en su expediente.

`VERIFIED_RUNTIME` **local**. Compilaron API, B2C y panel. Se comprobaron 55 rutas, conexiones entre routers y entradas de los builds. El typecheck del panel y el script de tipos del B2C pasaron. El análisis estricto completo del B2C con el alias de Vite dejó 52 diagnósticos frente a 56 en la base, todos previos. El lint global del B2C conservó seis errores y nueve advertencias en archivos ajenos al delta. El repositorio carece de configuración ejecutable de lint para API y panel. Las pruebas de callback en Staging, conciliación, emisión, correo, consumo, duplicado y webcam física en PC conservan el alcance de sus revisiones anteriores.

**Habilitación pendiente.** El perfil R8 identifica 57 pasos para una instalación nueva. Los 050–052 de Bares y Discotecas y los 050–052 de Events tienen identidades y efectos distintos. El 054 de catálogo y check-in y la 055 de evidencia privada se identifican por ruta y huella. Al preparar v1.3, aún faltaba la lectura autorizada del estado de 046–055 en producción. La autoridad sigue en `confirm_bancard_access_payment`. En el callback compartido, main puede llamar al emisor directo cuando el flag legacy está activo. La candidata exige una autorización y la marca `delivery_authority=durable` de 053, también con el flag en true. Una respuesta anterior sin esas marcas devuelve 500 después de la fase de emisión. La RPC `claim_access_fulfillment_batch` acepta lease, límite y plazo, sin filtro de edición. Una prueba inerte de main y tres de la candidata acreditaron esta diferencia. Antes de sustituir la API o activar el worker en un destino compartido hay que acreditar esquema, obligaciones y autoridad de correo de Local. Una coexistencia incompatible necesita disposición puntual de Access. La habilitación comercial depende de acreditar su población y autoridad, el perfil bancario, el destino del callback y el cierre por edición. Android continúa pendiente de validación física. R5 conserva su pausa del 24/11.

Al cierre histórico de v1.3 quedaban pendientes la revisión, el commit y la lectura del destino. El corte v1.4 que sigue registra su resolución. Expediente local `TAIRET-Events-Flow/EV_EVENTS_INTEGRACION_LOCAL_20261124_v1.3_9b4752f598`, con el árbol completo, el parche reproducible, la matriz de esquema y la propuesta por etapas.

## Consolidación v1.4 y decisión de habilitación · 24/11/2026

**Commit local verificado. Habilitación comercial pendiente.** El propietario aceptó la revisión independiente y se consolidaron las 85 rutas en `dbf5fcc87e5cc47c195f611b0e1e2e2f3c385021`, padre único `0df4ab745dfafe3b101613e1d75947717210757a`, árbol `848d6cb365e2b1d1d7a4b43139f6b92dfad5fef4`, Content ID `f5501a5ceae73b5fcfa5fcd9f11d2a1ca597b8bcc8384e4da927a8e8d89b62c8`. PR02 verificó los cuatro bindings en el índice real antes y después del commit. Se conservaron los 163 avisos de whitespace de las dos fuentes R8 y la deuda previa de tipos/lint. El main remoto seguía en el padre. La consolidación quedó exclusivamente en la rama `codex/events-integration-local-9b4752f598`.

`VERIFIED_RUNTIME` **producción, lecturas del 24/11**. Railway sirve `b5a23f4` en `@tairet/api`; hay una réplica y un solo servicio, sin worker separado. El B2C y el panel sirven `0df4ab7`, siguen main y asignan automáticamente los dominios productivos. Railway también sigue main y observa `/functions/api/**`. `REPORTED` por el propietario en Variables de ese servicio: correo habilitado, base `omteyctmrgahavgfaodw` por HTTPS y Bancard Staging en `:8888`.

Tairet-DB tiene los cuerpos de checkout, secuencia de referencia, confirmación y emisión de 037/038/044/040. Faltan las obligaciones durables de 046–049 y las estructuras y RPC contractuales de Events 050–054. Tampoco está la 055 opcional. Las 050/051 de Bares y la 052 de Discotecas acreditan otros objetos. La API revisada espera un UUID de autorización y `delivery_authority=durable`; la emisión vigente devuelve el envelope anterior.

A las 16:13:57 de Asunción se contaron 12 órdenes Local, cero Event. Diez estaban pagadas con diez entradas; nueve con correo marcado enviado y una usada con correo `not_sent`. Las otras dos mantenían `pending_payment`, intento `provider_ready`, reservas aún marcadas `reserved` y plazos ya transcurridos al verificar a las 16:15:42. Los doce intentos conservan origen Staging. La API vigente puede enviar correo directo después de emitir. La proyección de 046 clasifica nueve órdenes pagadas con envío registrado y una con obligación pendiente. La publicación requiere una transición hacia adelante para esta base poblada, un solo emisor por obligación para Local y Events y una vía válida para las confirmaciones tardías del perfil anterior. La siguiente decisión cubre ese delta puntual y su prueba local.

Los hitos Staging y de cámara en PC conservan su aceptación. Android sigue pendiente. R5 permanece cerrado. El expediente durable `TAIRET-Events-Flow/EV_EVENTS_CONSOLIDACION_DESTINO_20261124_v1.4_a40e174881` contiene el recibo del commit, los cortes agregados y la propuesta para publicar y revertir.

## Transición de Tairet-DB poblada · v1.5 · 24/11/2026

**Prefijo 046–050 y compatibilidad de callbacks probados localmente. Apertura comercial pendiente.** La base de producto aceptada es `dbf5fcc87e5cc47c195f611b0e1e2e2f3c385021`. El render offline coteja las fuentes históricas, el catálogo y el ledger de entrada, las huellas 037/040/044 y la conservación de los valores previos. C50 conserva sus comprobaciones originales; exige los dos digests de la representación CRLF de 037 y el digest LF aceptado. Retira cuatro derechos sobrantes a `service_role` en dos tablas de Access. [Perfil de transición por contenido](../../infra/sql/transitions/events-populated-pg17.6/README.md)

`VERIFIED_RUNTIME` **Tairet-DB, agregado de sólo lectura**. Las doce referencias Bancard tienen un único comercio histórico de Staging y coinciden con su despacho original en referencia, importe y moneda. El ledger de idempotencia conserva doce éxitos vinculados y cinco fallos sin referencia. De las diez órdenes Local pagadas, una ya usada y marcada `sent` mantiene `last_error` y `manual_review_reason` junto con S/00. La orden usada con `not_sent` es otra y tiene ambos campos nulos. Las dos órdenes aún pendientes conservan sus reservas y la procedencia de Staging.

`VERIFIED_RUNTIME` **PostgreSQL 17.6 y PostgREST locales, datos sintéticos**. En la réplica del predecesor, 046–050 conservaron identidades, importes, fechas, uso y estados históricos de pago y correo. El resultado de 046 fue nueve `complete/sent` y uno `complete/pending`. Con los dos marcadores financieros, la adopción de 051 abortó con `55000` en el control de clases. En otra base, con evidencia de pago limpia, el contrato hasta 054 permitió verificar que el claim alcanza al histórico usado con correo pendiente. Un marcador establecido por el emisor directo antes del acuse impide el traspaso seguro. Las dos decisiones de Access son independientes: disposición del pago con revisión conservada y retención expresa del correo antes de su claim. Las ACL de `locals`, `events` y `event_panel_users` requieren además una transición que conserve los usos legítimos. La base activa carece de grants directos por columna para `service_role` en esas tres tablas.

La candidata conserva el handler fijado por PR02. En el corte propuesto cada ingreso verifica una sola clave y el adaptador SECURITY INVOKER coteja el despacho bajo los locks canónicos antes de delegar en `confirm_bancard_access_payment`. El ingreso histórico puede recibir tardíos y replays; el origen comercial se vincula únicamente al checkout pagado de B2C. Un solo worker deberá atender obligaciones elegibles de Local y Events después del traspaso. La consulta 055 sigue separada. [Pruebas focalizadas](../../tests/events-transition/rehearse.py)

La productiva sigue en el estado v1.4. Se mantienen los hitos de callback Staging, conciliación, emisión, entrega, consumo, duplicado y webcam física en PC. Android sigue pendiente y R5 conserva su cierre. Expediente versionado `TAIRET-Events-Flow/EV_EVENTS_TRANSICION_POBLADA_20261124_v1.5_046bb7c519`.
