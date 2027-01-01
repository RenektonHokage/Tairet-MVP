# Discotecas · Catálogo al 01/01/2027

`VERIFIED_RUNTIME` El catálogo público tiene doce discotecas informativas, nueve en Asunción y tres en San Bernardino. [TAO × Bruja](https://www.tairet.com.py/club/sanber-tao) se incorporó en [14.5.4](../bars/REGISTRO_TANDAS_B2C.md) con seis fechas y contacto de mesas. Esta tanda no habilitó ventas, emisión de pases ni cobros.

## Antecedente del 04/12/2026

`VERIFIED_RUNTIME` Hay **nueve discotecas informativas publicadas**. A las seis de `b5dc54d` se incorporaron McCarthy’s Irish Pub, Space y Qmas en `a4dd0ea`. Estas fichas muestran información de acceso y contacto. `REPORTED` El titular de TAIRET está diseñando el panel definitivo de Discotecas. [Catálogo publicado](../bars/POSTLANZAMIENTO_B2C.md)

Free Pass V1 pasó el ensayo controlado del 20/11. La emisión individual tiene su propio cierre del 03/12, reproducido a continuación. Las entradas pagadas de Discotecas tienen un expediente separado en Bancard Staging.

## Free Pass individual · publicación y ensayo del 03/12/2026

`VERIFIED_RUNTIME` Free Pass individual se publicó en `9059aa38f98ae9173f00c002f8695d270e677e78`. La API, el B2C y el panel quedaron en ese commit. Tairet-DB registró la 056 como `20261203211327`. Al cerrar la publicación había cero configuraciones designadas o activas y se conservaban las 135 órdenes Free Pass anteriores. El worker de Access mantuvo su fijación. [Migración 056](../../infra/sql/migrations/056_individual_club_free_pass.sql)

**Ensayo productivo aprobado y cerrado.** `VERIFIED_RUNTIME` El 03/12, a las 19:36 de Asunción, la corrida `FPI-20261203-f729fa7c` usó el club sintético existente, su ticket a ₲0 y su operador de puerta. La ventana de ingreso iba desde las 18:00 del 03/12 hasta antes de las 12:00 del 04/12. Se designó ese ticket y se habilitó temporalmente con cupo de una unidad.

| Control | Resultado comprobado |
|---|---|
| Emisión individual | El checkout B2C devolvió 201. Se creó una orden `paid` de una unidad por ₲0. |
| Misma cédula, club y noche | La segunda solicitud al `POST /orders` público devolvió 409 con `FREE_PASS_DUPLICATE`. Quedó una sola orden para esa cédula y noche. |
| QR y puerta | Se decodificó el QR mostrado en la confirmación y se ingresó su valor en la opción manual del panel. El primer uso devolvió 200 a las 19:36:57.033. El segundo devolvió 409 y conservó el mismo `used_at`. |
| Correo | La API registró una confirmación dirigida al único destinatario autorizado. Resend informó `delivered`. |

**Estado final.** El club quedó oculto y su ticket canónico quedó inactivo, con el cupo original ilimitado. El listado público mostró cero apariciones. Ficha, catálogo y disponibilidad devolvieron 404. El operador quedó bloqueado y con cero sesiones. Su token anterior recibió 401 en `/panel/me`.

El club conserva dos órdenes y seis registros de actividad. La orden histórica y sus tres registros conservaron las huellas previas. La orden individual registró una creación, un ingreso y un intento de segundo uso. Se cotejaron también la modalidad y visibilidad de las otras 29 fichas, los otros cinco tickets y el texto, identidad y precio del ticket ensayado.

El expediente local conserva `outputs/free-pass-individual-ensayo-20261203/recibo-FPI-20261203-f729fa7c.json`, SHA-256 `a5fdda83a3f7fecb6263a6125a135357dd1c0a1829375f7bececb3b439baa405`.

La habilitación comercial por establecimiento sigue siendo una decisión posterior. El cierre anterior corresponde a un ensayo con recursos sintéticos.

## Locales informativos V1 en producción

`VERIFIED_REPOSITORY`. La modalidad comercial se administra sobre el UUID y slug existentes. La publicación conserva el mecanismo de esta vertical. Las fichas informativas ofrecen contenido editorial, contacto y promociones vigentes. La API bloquea sus reseñas y las nuevas operaciones comerciales y de panel. [Carga, adhesión y publicación](../bars/LOCALES_INFORMATIVOS.md)

`VERIFIED_RUNTIME` local, 29/11/2026. Una discoteca con slug propio apareció en el catálogo y la búsqueda. Al ocultarla, su perfil devolvió 404. Las admisiones de orden legacy, Free Pass y checkout pagado rechazaron el local informativo antes de cualquier escritura o RPC. La API denegó el panel con membresías Owner y Staff sintéticas.

## Free Pass · Producto, código y Git

`VERIFIED_REPOSITORY`. `c55bcc24532da1e11db2ebe3acfab56f3685a088` validó el total gratuito contra el catálogo, hizo atómico el consumo por QR o vía manual y mostró la credencial en el checkout. El perfil admite un club existente fuera de los mocks. En `orders`, una orden `free_pass` de total cero queda `paid` y su primer consumo persiste `used_at`. [Emisión](../../functions/api/src/routes/orders.ts) · [Check-in](../../functions/api/src/routes/panel.ts) · [Confirmación B2C](../../apps/web-b2c/src/components/shared/CheckoutBase.tsx)

`b5a23f4b4f1eb941ff7faff2f2e7fedebcfbfb83` añadió la retirada reversible del catálogo mediante `is_club_catalog_hidden`, por defecto `false`. El cambio afecta el descubrimiento y las lecturas públicas del club. Las órdenes y sus actividades se conservan. Ambos commits son parte de `main`. [Visibilidad pública](../../functions/api/src/services/localPublication.ts) · [Migración 052 de Discotecas](../../infra/sql/migrations/052_add_club_catalog_visibility.sql)

## Publicación y prueba de Free Pass

`VERIFIED_RUNTIME` **en producción, 20/11**, corrida `FPV1-20261119-15f9b70b`. El recibo final registra la 052 como `20261120154820`, con el hash del SQL de Git, la columna y la restricción verificadas. Para `b5a23f4`, la API figuraba `SUCCESS`, B2C y panel `READY` y las tres comprobaciones HTTP devolvieron 200.

| Paso observado | Resultado del cierre |
| --- | --- |
| Emisión | Club sintético visible durante la ventana. Una solicitud, HTTP 201, una orden gratuita de una unidad y QR mostrado en la confirmación. |
| Consumo | Se decodificó el PNG del QR y se introdujo su valor en la entrada manual del panel autenticado. Primer uso 200. El segundo intento devolvió 409 y el panel indicó «ya utilizado». |
| Retirada | Cero apariciones en listado, perfil y catálogo específico 404. Una orden conservada como usada, historial idéntico al de antes de la retirada y acceso del operador sintético deshabilitado. Los clubes preexistentes conservaron su visibilidad. |

En local ya se habían cubierto las carreras QR/QR, manual/manual y QR/manual. El ensayo en producción acreditó un único pase y su consumo. **Cámara física y entrega efectiva del correo quedaron fuera de ese cierre.** El uso con un club real o clientes reales permanece `UNKNOWN`. No se deduce actividad comercial de una orden sintética de importe cero.

El expediente **Verifica hallazgos de Free Pass** conserva `outputs/cierre-FPV1-20261119-15f9b70b.json` con SHA-256 `d59004754a537d981f8197a8e6255ace06adeec37e29879d710c37715f39eb22`. Éste es el cierre posterior a la 052. El archivo `ensayo-FPV1-20261119-15f9b70b.json` corresponde a la detención anterior a la retirada reversible. [Pruebas de aceptación](../../functions/api/tests/free-pass/acceptance.cjs) · [Pruebas de visibilidad](../../functions/api/tests/free-pass/catalog-visibility.cjs)

## Entradas pagadas de Discotecas

`VERIFIED_REPOSITORY`. El catálogo Access, el checkout pagado y la confirmación Bancard usan las órdenes y entradas de Access. El estado comercial del pago, la emisión, el correo y el primer uso se registran por separado. Las mesas derivadas a WhatsApp conservan su recorrido propio. [Invariantes de Access](../access-core/INVARIANTS.md)

`VERIFIED_RUNTIME` **histórico del 29/06/2026**, documentado en `8a6d0dc` para el producto `68e706f`. El E2E aprobado corresponde a **Discotecas, D'Lirio, `source_type=local`, Bancard Staging**. Con B2C local de QA, API Railway y panel desplegado, se observaron checkout, aprobación y callback, emisión, correo recibido con QR, validación en panel y estado final `used`. El recorrido B2C público y el scanner de entradas pagas tienen checkpoints propios. [E2E D'Lirio](../payments/ACCESS_CORE_BANCARD_E2E_CHECKPOINT.md) · [B2C público](../payments/ACCESS_CORE_PUBLIC_B2C_E2E_CHECKPOINT.md) · [Scanner pago](../payments/ACCESS_CORE_PAID_QR_SCANNER_CHECKPOINT.md)

La habilitación Bancard de producción, la operación con fondos reales y su validación comercial siguen `UNKNOWN` en estos expedientes. El ensayo Free Pass y el de [Events R5](../events/CURRENT_STATE.md) no cambian el cierre de D'Lirio. [Condiciones de cutover](../payments/BANCARD_PRODUCTION_CUTOVER_CHECKLIST.md)

## Perfil público y acceso comercial

El catálogo público enlaza a las nueve fichas informativas. La oferta editorial de entradas y mesas deriva las consultas al local. La emisión de un pase o el inicio de un checkout requiere una modalidad comercial habilitada y el producto correspondiente. [Operación editorial y adhesión](../bars/LOCALES_INFORMATIVOS.md)
