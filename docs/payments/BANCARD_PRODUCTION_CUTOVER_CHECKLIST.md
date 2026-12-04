# Bancard Production Cutover Checklist

## Alcance del corte

El E2E aceptado de entradas pagadas de D’Lirio corresponde a **Discotecas en Bancard Staging**. Allí se validaron el pago, el callback, el correo con QR y el uso en el panel. El procedimiento de esta vertical requiere una ventana propia y un plan de retorno que preserve los callbacks históricos de Staging. [Recibo del E2E](ACCESS_CORE_BANCARD_E2E_CHECKPOINT.md)

Para **Events**, el propietario aceptó el 04/12/2026 la preparación local R1 de Pago Ocasional. Siguen pendientes la adaptación del acceso privado del certificador, la certificación por Bancard y la autorización comercial. El receptor histórico de Staging y el worker compartido tienen condiciones propias de continuidad. [Procedimiento vigente de Events](../events/OPERACION_COMERCIAL.md#certificación-de-pago-ocasional)

## Antecedente histórico de Discotecas

Las secciones siguientes conservan la lista de comprobaciones del corte previsto en junio para Railway API, Vercel B2C, Portal Bancard y QA de TAIRET. En aquel plan se contemplaba cambiar de ambiente todo el conjunto. Para la infraestructura compartida vigente, cualquier futuro corte de la vertical necesita un procedimiento autorizado por perfil que mantenga el receptor histórico, sus credenciales y sus callbacks pendientes durante la transición y la recuperación. El diseño de ese procedimiento queda pendiente.

## Precondiciones obligatorias

* Credenciales productivas Bancard recibidas y confirmadas en portal.
* Base URL productiva Bancard confirmada.
* Script checkout productivo confirmado.
* Acceso a Railway.
* Acceso a Vercel.
* Acceso a Portal Bancard produccion.
* Acceso a Supabase para verificacion.
* Acceso a panel Tairet.
* Email operativo.
* Local/ticket de prueba productivo definido.
* Monto de prueba controlado definido.
* Ventana horaria de corte definida.
* Responsable de ejecutar cambios definido.
* Responsable de validar pago definido.

## Variables de la API en el plan de junio

El plan original contemplaba `BANCARD_BASE_URL`, el par de claves, `B2C_BASE_URL` y la configuración de correo. El receptor compartido vincula cada intento a un perfil bancario. La custodia y la continuidad del par histórico se tratan por perfil conforme al [procedimiento vigente](../events/OPERACION_COMERCIAL.md#perfil-histórico-y-futuro-comercial).

## Variables del B2C en el plan de junio

El plan original contemplaba la URL de la API y el script de checkout en el entorno Production de Vercel, con Preview gestionado por separado. El destino efectivo y el perfil aplicable se deben identificar en el futuro procedimiento autorizado.

## Secuencia prevista en junio

El plan histórico preveía comprobar Staging, pausar los ensayos, cambiar la configuración y desplegar API y B2C antes de la prueba de cobro. Para un futuro paso a Producción quedan por definir los cambios por perfil, la ventana, la autorización, la comprobación de callbacks y el procedimiento de retorno.

## Smoke previo a compra

URLs:

```text
https://tairet.com.py/#/
https://tairet.com.py/#/payments/access/status?ref=REF_EXISTENTE
https://tairet.com.py/#/access/checkin/:token
```

Esperado:

* No NotFound.
* Landing carga.
* Status page carga.
* Check-in landing carga de forma controlada.

## Compra productiva controlada

Validar:

* Compra desde https://tairet.com.py.
* Ticket/monto controlado.
* Iframe Bancard productivo.
* Pago aprobado.
* Retorno visual publico.
* Status paid.
* Email QR.
* QR/link publico sin NotFound.
* Panel /orders -> Pagadas.
* Validacion manual o QR.

No incluir tarjeta ni datos del comprador.

## Logs esperados

Validar sin registrar payload completo:

* Bancard confirm callback processed.
* responseCode aprobado segun produccion Bancard.
* rpcStatus approved o equivalente productivo.
* Access Core entries issued.
* Email sent successfully.

## DB esperada

* order_status = paid.
* paid_at_set = true.
* payment_attempt_status = approved.
* provider_response_code aprobado.
* entry_status = issued.
* checkin_status = unused antes de validar.
* email_status = sent.
* checkin_status = used despues de validar.
* used_at_set = true.

## Criterio GO

GO si:

* API health PASS.
* B2C publico PASS.
* Compra productiva controlada PASS.
* Portal Bancard produccion confirma operacion.
* Callback PASS.
* Status paid PASS.
* Email QR PASS.
* Panel Pagadas PASS.
* Validacion PASS.
* DB final PASS.
* No hay mezcla staging/produccion.

## Criterio NO-GO

NO-GO si:

* Iframe no carga.
* Callback no llega.
* Pago aprobado en portal pero status no queda paid.
* No se emite access_entry.
* No llega email QR.
* QR/link publico rompe.
* Panel no muestra entrada.
* Hay evidencia de mezcla staging/produccion.
* Hay errores 5xx en API.

## Retorno previsto en junio

La secuencia original restituía en bloque las variables de Staging y el script de checkout. En la topología compartida, el retorno requiere un plan específico para conservar las notificaciones de los despachos ya aceptados y el estado de cada intento. Una reversa de despliegue y un rollback de una transacción bancaria son operaciones distintas.

No incluir valores completos de variables.

## Fuera de alcance

* Implementar nuevas features.
* Cambios de codigo.
* Gestion de tipos de entradas.
* Gestion de stock desde panel.
* Wallet / Mis entradas.
* QR visible en B2C.
* Cambios SQL.
* Cambios en email templates.
* Cambios en panel.

## Resultado esperado del documento

La lista conserva los controles del ensayo y sirve de referencia para preparar un futuro corte autorizado por vertical.
