# Single Buy Rollback · operador local R1

Operador puntual para **TAIRET (2), Staging**, con Python 3.11 o posterior y su biblioteca estándar. El comando sin opciones imprime el modo inerte y termina antes de abrir red o crear archivos. El ejecutor vive fuera de la API, el B2C y el worker.

## Comprobación local

Ejecutar desde la raíz del repositorio.

```text
python -B scripts/bancard-certificacion/rollback.py
python -B -m unittest discover -v -s scripts/bancard-certificacion -p test_rollback.py
```

Las pruebas crean una custodia temporal e inyectan un proveedor inerte. Ejercitan el mismo constructor y registro de despacho que utilizaría una ejecución autorizada. El caso concurrente abre dos procesos. El laboratorio del contrato de callback y sus recibos acompañan a la propuesta externa.

## Custodia de una futura autorización

La entrega contiene cero autorizaciones utilizables. Para una futura operación, el propietario debe identificar una transacción nueva elegible y aprobar explícitamente el contenido exacto de su GO. Hay una sola PC de custodia y un único diario para este comercio y operación. En Windows se usa `%USERPROFILE%\.tairet-bancard-rollback-r1`. Debe ser almacenamiento local persistente, con acceso privado del operador. El origen, el endpoint y la ubicación del diario son fijos.

1. En la primera puesta en servicio futura, `rollback.py inicializar-custodia` crea la carpeta y el diario SQLite una sola vez. Una carpeta existente con un diario ausente o dañado exige recuperar la evidencia privada. No mover, clonar o reinicializar una custodia para habilitar otro intento.
2. En esa carpeta, el controlador prepara `pago.json` de las lecturas autorizadas de **la misma** orden, intento, comercio y referencia. Prepara `autorizacion.json` después de conocer esos identificadores. Ambos son objetos JSON UTF-8 sin BOM, con las claves exactas de la tabla. Se escriben en privado. No incluir payloads del banco, credenciales, direcciones de correo ni datos de tarjeta.
3. El propietario vincula el SHA-256 de los bytes de `autorizacion.json` a su aprobación por el canal privado. El GO incluye a su vez el SHA-256 de `pago.json`. Esta cadena fija contenido. La autoridad proviene del consentimiento independiente del propietario. Calcular localmente un hash no concede permiso. La custodia del par y la elegibilidad se comprueban antes de aprobar.
4. Únicamente con esa autorización, el modo `despachar --sha-aprobado <huella-del-GO>` solicitaría las dos claves en una terminal privada sin eco. Se compara la pública con la huella del comercio ya cotejado. Nunca pasar claves mediante argumentos o variables de entorno. No hay opción para sustituir el host o la referencia. El plazo se revalida después de introducir las claves.
5. Para recuperar el resultado se usa `leer <authorization_id>`, incluso después del vencimiento. Un despacho consumido sin resultado persistido queda incierto. La lectura ni siquiera abre el diario para escritura. Un nuevo UUID tampoco libera una referencia, orden o intento consumidos.

| Objeto | Campos | Valores y procedencia |
|---|---|---|
| Ambos | `merchant`, `environment`, `event_id`, `order_id`, `attempt_id`, `shop_process_id`, `amount`, `currency` | Comercio `TAIRET (2)`, ambiente `staging`, UUID canónicos y distintos para los tres sujetos, referencia **string** de 15 dígitos de la compra de la ventana, importe **string** `5000.00`, moneda `PYG`. |
| Pago | `response`, `response_code`, `canonical_approved`, `before_coupon_verified` | `"S"`, `"00"`, `true`, `true`. Se transcriben la aprobación bancaria y la canónica y se acredita que sigue antes de cuponada. Si se desconoce esa condición, no se emite el GO. |
| Pago | `paid_at`, `verified_at` | Tiempos reales con zona ISO 8601. Pago posterior a T1 y verificación posterior o igual al pago. |
| GO | `action`, `authorization_id`, `window_start`, `dispatch_until` | `single_buy/rollback`, UUID nuevo exclusivo, T1 y límite anterior o igual a T1+45 min. El límite debe dejar margen antes de cuponada y medianoche. Para esta propuesta se usa Asunción UTC−03. |
| GO | `public_key_sha256`, `proof_sha256` | 64 caracteres hexadecimales minúsculos. Huella privada de comparación de la clave pública del perfil y huella exacta del archivo de pago. La privada nunca se hashea para guardarla ni se incorpora al GO. |

## Contrato y recibo

El cuerpo lleva `public_key`, `elements: {}` según el ejemplo del manual, y `operation` con sólo `token` y `shop_process_id` de tipo string. La fórmula de la p. 51 usa el literal final `0.00` para la firma de reversa. El importe original sirve para seleccionar al sujeto y no sustituye ese literal. `test_client` y el importe no viajan en este mensaje. Se usa un solo POST HTTPS con identidad del servidor verificada, sin redirecciones ni reintentos. El ejecutor no tiene cliente de Access, de correo ni de consulta de confirmaciones.

El patrón de reservar el despacho antes del HTTP procede del operador local aceptado de creación y del operador de consulta. Ambos están ligados a otra operación. Aquí el registro privado usa una transacción SQLite con `synchronous=FULL` y unicidad simultánea de GO, referencia, orden e intento. Se confirma antes de llamar al transporte. El estado se conserva incluso si cae el proceso antes de recibir o guardar el resultado. Su semántica es **cupo consumido**, incluso cuando no se puede determinar si el POST llegó al banco.

Sólo se persisten los identificadores nominales, el importe y moneda, la huella de aprobación, tiempos, HTTP observado y clasificaciones en lista cerrada. Se descarta el texto libre del proveedor. Un `success` correlacionado con el único despacho y `RollbackSuccessful` de nivel `info` acredita el acuse del **pedido de cancelación**. Marcar el checklist requiere su propia lectura del Portal. `PaymentNotFoundError`, `AlreadyRollbackedError` y `TransactionAlreadyConfirmed` no acreditan una nueva reversa exitosa del caso aprobado. Ante timeout, desconexión, 5xx, redirección o respuesta ambigua sólo procede leer el diario. La herramienta no infiere liquidación, no anula entradas y no modifica stock.
