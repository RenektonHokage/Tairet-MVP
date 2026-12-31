# Medición del B2C informativo y Fin de Año 2026

Para clics e impresiones de búsqueda orgánica, seguí la [medición local por intención](../seo/SEO_B2C.md#medición-local-por-intención). Separá el clic en Google de la sesión y de las acciones dentro de la web.

## Publicación del 27/12/2026

`VERIFIED_RUNTIME` · Desde las 19:40 de Paraguay, B2C `9d1397a`. En el Administrador de eventos, la lista de autorizados del píxel de TAIRET contiene únicamente `tairet.com.py` y sus subdominios. El sitio conserva la restricción de carga a `https://www.tairet.com.py` en producción y el consentimiento independiente. Una nueva instalación en otro dominio requiere revisar ambos controles. La decisión de tráfico en Meta no cambia al revertir el B2C.

Con los recursos publicados se validaron las emisiones de GA4 y Pixel en condiciones aisladas. Los identificadores de clic no sustituyen a las UTM para identificar campañas. Consultar la recepción real en la propiedad existente de GA4 y en el conjunto de datos de Meta, separada de las pruebas interceptadas. [Registro de la entrega](REGISTRO_TANDAS_B2C.md).

## Cómo consultar una fiesta de Navidad o Año Nuevo

Usar el [proyecto de la web pública en Vercel](https://vercel.com/renekton-hokages-projects/tairet-mvp-web-b2c/analytics), entorno de producción. Indicar inicio y fin en hora de Paraguay, la fecha efectiva de activación y el último intervalo disponible. La medición empieza con el despliegue que la incorpora. Una respuesta vacía antes de esa fecha indica falta de medición.

1. Buscar el identificador en [las rutas publicadas](../../apps/web-b2c/src/components/yearEnd/guide/routes.json). Para La Dulcería XMAS es `la-dulceria-xmas`.
2. En Páginas, buscar `/fin-de-ano/fiesta/la-dulceria-xmas`. Consultar vistas y visitantes del período completo. La vista requiere una ficha renderizada. Entrar desde la guía, desde un enlace directo o desde el enlace corto de una fiesta converge en esa ruta. Una recarga cuenta otra vista. Vercel [descarta la sesión a las 24 horas](https://vercel.com/docs/analytics/privacy-policy), por lo que el total de visitantes es una estimación.
3. En [Eventos](https://vercel.com/docs/analytics/custom-events), filtrar por `party_slug`. Una tarjeta visible requiere al menos la mitad en pantalla durante un segundo continuo, una vez por visita a la guía. `party_card_view` mide esas exposiciones. `party_guide_click` cuenta los clics para abrir la ficha desde el listado, el mapa o Mis fiestas. `party_save` cuenta cada alta guardada en el navegador.
4. `party_whatsapp`, `party_instagram`, `party_tickets` y `party_directions` corresponden al clic final que sale a cada destino. Abrir un cuadro de consulta o copiar un mensaje queda fuera. Estos datos miden intención. Ventas, reservas y mensajes enviados requieren confirmación del destinatario.

**Consulta con el conector de Vercel.** Usar `aggregate_pageviews` agrupado por `requestPath` con `environment eq 'production' and requestPath eq '/fin-de-ano/fiesta/la-dulceria-xmas'`. Para el ranking, usar `startswith(requestPath, '/fin-de-ano/fiesta/')` en lugar de la igualdad de ruta. En `aggregate_events`, agrupar por `eventName` y filtrar con `environment eq 'production' and eventData/party_slug eq 'la-dulceria-xmas'`. Para ordenar por una acción, filtrar por su `eventName` y agrupar por `eventData/party_slug`. Usar el mismo intervalo y un límite de 100 grupos. Conferir el corte devuelto por el proveedor.

**Cobertura.** Se respeta Estadísticas y su revocación. El aviso 2 mantiene las vistas de Vercel. El aviso 3 habilita además acciones de fiestas en Vercel. GA4 conserva sus permisos de visitas y acciones. Consultar cada fuente por separado para evitar contar dos veces una visita. La medición de fichas y acciones de fiestas excluye Meta, los parámetros de búsqueda, el contenido de los planes, los datos de contacto y las operaciones de Events. Cada alta entra por las rutas públicas del catálogo.

**Prueba aislada.** Con la compilación `measurement-qa` descrita al final, ejecutar `node apps/web-b2c/tests/vercel-pageviews.browser.cjs <build-QA> <SDKs> <script-de-Vercel-local> <playwright-core> <URL-CDP-local>` en un Chrome de prueba con perfil temporal y red exterior bloqueada. El argumento final opcional `parties` limita la prueba a las fiestas. Nunca generar clics de prueba en los colectores reales.

## Estado productivo documentado al 04/12/2026

| Herramienta | Consentimiento y emisión comprobada en el B2C publicado | Recepción acreditada |
| --- | --- | --- |
| Métricas propias de TAIRET | Estadísticas. Se observaron `profile_view`, `whatsapp_click` y `promo_open` en las solicitudes interceptadas de `212b8d9`. | `VERIFIED_RUNTIME` El agregado del primer lote el 02/12 a las 12:54 UTC contó cinco vistas de perfil, cero clics de WhatsApp y cero aperturas de promociones. |
| GA4 · `G-L5DRMC7Z1F` | Estadísticas. Se observaron visitas, clic en el canal de contacto, apertura de promoción y de convocatoria. | `REPORTED` El titular confirmó cinco usuarios activos en tiempo real, las siete dimensiones de evento y Google Signals desactivado. |
| Meta Pixel · `943439322075982` | Publicidad independiente. Se observaron `PageView`, `ViewContent`, `WhatsAppClick`, `PromoOpen` y `ConvocationOpen`. | `REPORTED` La captura del Administrador de eventos del 02/12 muestra 118 `PageView`, 14 `ViewContent`, un `WhatsAppClick` y un `ConvocationOpen`, recibidos por navegador. |
| Vercel Web Analytics | Estadísticas con el aviso que incluye Vercel. Se restableció en `afd6105`. En `212b8d9` se comprobó la carga del script oficial al aceptar esa categoría. | `VERIFIED_RUNTIME` El proyecto acumulaba 16 vistas reales desde la reactivación al corte del 03/12 a las 15:26 UTC. Esas vistas eran anteriores al despliegue SEO de ese día. |

`VERIFIED_RUNTIME` En el cierre del 03/12 la prueba con «Solo necesarias» registró cero solicitudes de medición de GA4, Meta y TAIRET. Las pruebas con consentimiento interceptaron los envíos antes de llegar a los colectores. Los recuentos de recepción de la tabla proceden de lecturas o capturas separadas. Un clic de WhatsApp registra intención de contacto. Events y los recorridos operativos y sensibles siguen fuera de la medición pública opcional. [Catálogo y permisos de medición](../../apps/web-b2c/src/components/prelaunch/analyticsCatalog.ts)

## Vercel Web Analytics

La web pública de `www.tairet.com.py` usa el script oficial del proyecto para contar una vista por navegación. Comparte la categoría **Estadísticas**. Las elecciones anteriores que nombraban a TAIRET y Google mantienen su alcance. Vercel se incorpora cuando el visitante guarda una elección con el aviso que lo nombra. Puede hacerlo desde **Configurar cookies**.

El script se carga después de renderizar una página pública y al disponer de tiempo en el navegador. Cada vista contiene la ruta canónica y la versión del script. El catálogo de rutas públicas admite las fichas cuando su identidad está resuelta. Los cambios de filtros conservan la vista actual. La revocación retira el documento de medición y descarta su cola. El historial de vistas anteriores sigue en el mismo proyecto de Vercel.

`VERIFIED_RUNTIME` · El 2 de diciembre de 2026, la prueba aislada con el script oficial comprobó navegación, vuelta atrás, datos privados, rechazo, revocación entre pestañas y bloqueo de la etiqueta. El colector se interceptó en el equipo. La recepción de visitas reales se consulta en el [panel del proyecto](https://vercel.com/renekton-hokages-projects/tairet-mvp-web-b2c/analytics).

## Dominio, adquisición y preferencias

El B2C dirige las entradas públicas al dominio canónico y conserva las UTM admitidas. Para los enlaces públicos en el fragmento de la raíz se utiliza el navegador. Ese salto puede perder el referente externo cuando el enlace carece de UTM. El enlace editorial «Reservar» registra el UUID del local y la ubicación del botón con permiso estadístico. Las reaperturas durante el primer registro de una promoción conservan la deduplicación propia por sesión.

Los permisos de estadísticas, publicidad y medios externos son independientes. El rechazo o bloqueo de una etiqueta permite seguir navegando y consultando las fichas.

## Consentimiento anterior

`VERIFIED_REPOSITORY` · En la base `5b97ecb4`, el selector de estadísticas explicaba «Ayudan a TAIRET a entender qué secciones se visitan». La política mencionaba Google Analytics como una posibilidad. La misma clave y versión de almacenamiento también se usaron en B3 con otro texto. Los registros v2 guardan la decisión y la fecha, pero carecen de un identificador del aviso presentado. No se puede atribuir a cada aceptación antigua un permiso inequívoco para GA4.

Se conserva la fecha y el permiso anterior para medios y métricas propias. Google requiere una nueva decisión que nombre GA4. Al habilitar Google, quienes tenían estadísticas v2 activas pueden revisar su elección con ambos proveedores inicialmente desmarcados. Meta requiere publicidad v3. La persona puede elegir «Solo necesarias», «Aceptar todas» o «Personalizar», y volver a las preferencias desde Información. La vigencia sigue siendo de 180 días. La revocación y el vencimiento retiran la etiqueta correspondiente y sus cookies propias.

## Dimensiones registradas en GA4

`REPORTED` El titular completó las siete definiciones personalizadas de alcance Evento en la propiedad **Tairet**, flujo **Tairet WEB**. La tabla conserva los nombres de parámetro y su uso en los informes. [Guía de Google para dimensiones de evento](https://support.google.com/analytics/answer/14239696)

| Nombre visible | Parámetro | Cuándo recibe un valor |
| --- | --- | --- |
| Sección pública | `page_key` | Todas las vistas y acciones medidas. El catálogo traduce las rutas a códigos como `home`, `asuncion`, `bar_profile`, `club_profile` y `year_end`. |
| Tipo de local | `venue_type` | En una ficha pública resuelta y sus acciones. Valores `bar` o `club`. |
| Local público | `venue_slug` | En esa misma ficha. Identificador legible y publicado, por ejemplo `chinchilla`. |
| Ubicación del control | `placement` | En WhatsApp, promociones, indicaciones y apertura de la convocatoria. Identifica el botón activado. |
| Canal de contacto | `channel` | En `contact_channel_click`. Valor `whatsapp`. |
| Recorrido | `flow` | En WhatsApp y la convocatoria. Valores `venue`, `general`, `local` o `fin_de_ano_2026`. |
| Paso alcanzado | `form_step` | En `convocation_step`, después de un avance válido. Valores `paso_2`, `paso_3`, `paso_4`. |

Los valores permitidos para `placement` son `profile_location`, `map`, `bar_reservation`, `club_table`, `profile_contact`, `venue_promo`, `contact_page`, `local_review`, `header`, `hero`, `intro`, `footer` y `year_end_review`. El catálogo de valores y la serialización están en [analyticsCatalog.ts](../../apps/web-b2c/src/components/prelaunch/analyticsCatalog.ts).

Usuarios, sesiones, fuente, medio, campaña y contenido de campaña usan los informes nativos de adquisición. Los nombres de evento, ubicación de página y referente también son nativos. En perfiles se cuenta el mismo `page_view` con `venue_type` y `venue_slug`. Un clic en WhatsApp mide intención. Abrir el formulario, avanzar, ver el borrador validado y tocar «Abrir WhatsApp» se cuentan por separado. [Campos nativos de GA4](https://developers.google.com/analytics/devguides/collection/ga4/reference/config)

En las discotecas informativas, `venue_ticket_click` cuenta en GA4 el clic en el enlace externo de entradas de Papaya Park o Amelia. Agrupar por `venue_slug`. Desplegar fechas no cuenta. No se envían el destino, el importe ni datos de la compra. No se registra como venta ni se comparte con Meta. Para las fiestas de la guía se mantiene `party_tickets`.

### Adquisición externa en GA4 · etapa 11.6.2

`VERIFIED_RUNTIME` · Publicada el 28/12/2026 en el B2C. Con los recursos públicos se comprobaron los envíos de GA4 mediante interceptación en navegador. No se enviaron eventos de prueba a la propiedad real. Se conservan los permisos, el Pixel, las campañas y los datos históricos. [Registro de tandas](REGISTRO_TANDAS_B2C.md).

| Parámetro de entrada | Valores públicos |
| --- | --- |
| `utm_source` | `instagram` (también acepta `ig`), `facebook`, `whatsapp`, `tairet`, `qr`, `tiktok`, `google` |
| `utm_medium` | `social`, `organic_social`, `paid_social`, `referral`, `offline`, `cpc` |
| `utm_campaign` | `fin_de_ano_2026`, `tairet_informativo` |
| `utm_content` | `bio`, `story_01`, `post_01`, `qr_local_01`, `feed`, `reels` |

Usar los códigos de la tabla antes de `#` o en la consulta de la ruta. Para atribuir una campaña se requiere una fuente y un medio admitidos y sin contradicciones entre ambas partes del enlace. `ig` e `instagram` se cuentan como `instagram`. Si falta un miembro del par o alguno es inválido, se mantiene la vista autorizada con el referente disponible y se omiten los campos manuales de campaña. El nombre y el contenido son opcionales y se validan por separado. `utm_term`, `utm_id` y el texto de búsqueda tampoco se transmiten a GA4.

Para la biografía propia de Instagram, un ejemplo compatible es `?utm_source=instagram&utm_medium=social&utm_campaign=tairet_informativo&utm_content=bio`. No etiquetar enlaces internos. Para referencias externas usar la URL pública limpia. El filtro de origen conserva también `flow.page`, `visitparaguay.travel` y `senatur.gov.py` sin subdominio, ruta, consulta ni fragmento. No atribuir otros sitios a `gov.py`. Si el navegador omite el referente, no se infiere el origen ni se presume que provenga de publicidad.

En Adquisición de tráfico revisar la fuente y el medio de la sesión. Separar las sesiones con al menos un `contact_channel_click` de la cantidad de clics y observar los picos por fecha y hora antes de comparar períodos. Una sesión puede incluir varias acciones y ningún mensaje enviado.

En enlaces públicos se descartan `fbclid`, `igsh`, `igshid`, `gclid` y `gad_source` de la copia usada para medición. Pueden acompañar el enlace sin anular la primera vista. No se envían como identificadores ni se deducen campañas de ellos. Una clave desconocida, incluso junto a esos parámetros, sigue bloqueando la medición de la URL. Los permisos de estadísticas y publicidad son independientes.

Antes de usar un enlace nuevo, probar el destino completo con los parámetros que agrega el canal, en móvil y escritorio. Comprobar una vista por navegación, la fuente y el medio autorizados en GA4, la URL limpia en Pixel y la ausencia de envíos al rechazar el permiso o entrar a un retorno privado. Distinguir emisión interceptada en QA de recepción en los informes reales.

## Configuración para futuras publicaciones autorizadas

1. **Confirmar el destino efectivo de cada proveedor.** Guardar en el registro de publicación fecha, propiedad o cuenta, ID y lectura autenticada o capturas vigentes. En Google, comprobar **Tairet → Tairet WEB**, flujo **16115340262**, **G-L5DRMC7Z1F**, dominio **www.tairet.com.py** y un solo destino. Confirmar desactivados el seguimiento por cambios de historial, clics salientes, formularios, búsquedas, desplazamientos, vídeos, descargas y funciones de datos proporcionados por usuarios. Revisar en el HTML entregado y en las inyecciones del hosting que no exista otro cargador, píxel estático ni baliza `noscript`.
2. **Habilitar Google por separado.** Tras la confirmación y autorización, compilar la revisión aceptada con `VITE_GA4_ENABLED=true`, `VITE_GA4_REMOTE_CONFIGURATION_APPROVED=true` y `VITE_GA4_ALLOWED_ORIGINS=https://www.tairet.com.py`. Los permisos publicitarios de Google permanecen denegados y Google Signals deshabilitado. Sólo un navegador capaz de retirar el documento de medición antes de entrar en un recorrido sensible carga etiquetas.
3. **Configuración independiente de Meta.** Para una activación, verificar **Pixel - Tairet**, **943439322075982**, cuenta **Tairet - PYG**. Confirmar desactivados la información adicional de página/productos, coincidencias avanzadas automáticas, eventos automáticos y seguimiento sin código. Confirmar que Conversions API sigue sin configurar. Con la lectura administrativa vigente y autorización, compilar con `VITE_META_PIXEL_ENABLED=true`, `VITE_META_PIXEL_REMOTE_CONFIGURATION_APPROVED=true` y `VITE_META_PIXEL_ALLOWED_ORIGINS=https://www.tairet.com.py`. Sólo una elección de publicidad v3 habilita la etiqueta en rutas públicas. Para publicar el sitio con Meta apagado, compilar con `VITE_META_PIXEL_ENABLED=false`. [Consentimiento del Meta Pixel](https://developers.facebook.com/documentation/meta-pixel/implementation/gdpr)
4. **Observar recepción real de forma pasiva.** Consultar Google Analytics y, cuando corresponda, el Administrador de eventos de Meta tras las primeras visitas reales con permiso. Registrar fecha, destino y evento. Mientras falte tráfico, anotar «recepción pendiente». Reservar todo tráfico sintético para el laboratorio con interceptación previa a la navegación.
5. **Retirada.** Ante duplicados, datos privados o envíos sin permiso, restituir el último artefacto seguro o reconstruir esa revisión con `ENABLED=false` para el proveedor afectado. Los flags de Vite quedan fijados al compilar. Conservar la clave de preferencias, la vigencia y las métricas propias. Comprobar el HTML y los recursos de la versión efectivamente servida.

`REPORTED` · Mateo revisó los ajustes de ambas plataformas. `VERIFIED_RUNTIME` local · Las etiquetas oficiales de Google y Meta emitieron eventos a colectores interceptados. En la comparación sobre `b08a3cd`, el SDK de Meta registró internamente las mismas dos vistas en ambos modos de Chrome. Su configuración de filtrado de bots contempla Chrome sin interfaz. Se observaron cero envíos en ese modo y dos solicitudes `/tr/` con interfaz. El recorrido perfil → convocatoria produjo nueve eventos de Meta con permisos publicitarios, URL canónica y referentes vacíos.

## Repetir la comprobación local

Compilar el B2C en modo Vite `measurement-qa` con `VITE_API_URL=/api`, ambas parejas de flags en `true` y ambos orígenes limitados a `https://tairet-qa.test`. Usar un directorio de salida de QA. La suite sirve ese nombre internamente y responde a todas las peticiones antes de que salgan a la red. Espera copias locales de las bibliotecas oficiales en `google-sdk.js`, `meta-sdk.js` y la configuración pública del píxel en `meta-config.js`. Un recurso auxiliar inesperado queda bloqueado y la prueba lo señala. La simulación del adaptador Meta se identifica por separado en la evidencia.

```sh
node apps/web-b2c/tests/measurement.browser.cjs <build-QA> <SDKs> <salida> <playwright-core> <chromium> consent
```

Los demás grupos son `routing`, `acquisition`, `actions` y `ownParity`. Los cinco usan datos sintéticos y comparan solicitudes decodificadas y colas. `ownParity` compara los tres payloads propios y la deduplicación de promociones con proveedores habilitados, apagados y bloqueados.

Para repetir únicamente la validación de Meta, ejecutar el mismo comando en los grupos `meta` y `meta-headless`. El primero usa Chrome con interfaz en un perfil temporal, la biblioteca y configuración oficiales guardadas y la interceptación de toda la red. Comprueba los eventos de perfil y convocatoria, navegación y Atrás, los permisos independientes, revocación, vencimiento, rutas sensibles y cargas pendientes del SDK y de su configuración. Inspecciona `dl`, `rl`, el referente HTTP y los parámetros de cada evento. El segundo grupo reproduce el control sin interfaz con los mismos archivos y dos vistas. Ambos usan el identificador configurado sin transmitir eventos a la cuenta.

Cuando se pasa de una página pública a otra antes de que termine la descarga, el adaptador de Meta guarda en memoria la página canónica de cada vista o acción. Espera la carga del script de configuración del propio píxel y entrega los hitos en orden al SDK oficial. La espera admite hasta 20 hitos y conserva el límite de 8 segundos del cargador. Al revocar, vencer el permiso, abandonar el documento o entrar en una ruta excluida, descarta los hitos pendientes. La prueba reproduce la navegación de un bar a Fin de Año con una demora tanto del SDK como de su configuración y compara la URL enviada en cada evento.
