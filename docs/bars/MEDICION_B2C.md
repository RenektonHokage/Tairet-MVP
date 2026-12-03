# Medición del B2C informativo y Fin de Año 2026

## Vercel Web Analytics

La web pública de `www.tairet.com.py` usa el script oficial del proyecto para contar una vista por navegación. Comparte la categoría **Estadísticas**. Las elecciones anteriores que nombraban a TAIRET y Google mantienen su alcance. Vercel se incorpora cuando el visitante guarda una elección con el aviso que lo nombra. Puede hacerlo desde **Configurar cookies**.

El script se carga después de renderizar una página pública y al disponer de tiempo en el navegador. Cada vista contiene la ruta canónica y la versión del script. El catálogo de rutas públicas admite las fichas cuando su identidad está resuelta. Los cambios de filtros conservan la vista actual. La revocación retira el documento de medición y descarta su cola. El historial de vistas anteriores sigue en el mismo proyecto de Vercel.

`VERIFIED_RUNTIME` · El 2 de diciembre de 2026, la prueba aislada con el script oficial comprobó navegación, vuelta atrás, datos privados, rechazo, revocación entre pestañas y bloqueo de la etiqueta. El colector se interceptó en el equipo. La recepción de visitas reales se consulta en el [panel del proyecto](https://vercel.com/renekton-hokages-projects/tairet-mvp-web-b2c/analytics).

## Estado al 2 de diciembre de 2026

`VERIFIED_RUNTIME` producción. Los dos dominios servían `b5dc54d` y respondían 200 en la raíz. Los permisos independientes habilitaban GA4 y Meta únicamente en `www.tairet.com.py`. La lectura agregada de los doce locales a las 12:54 UTC devolvió cinco vistas propias, cero clics en WhatsApp y cero aperturas de promociones.

`REPORTED` · Ese día el titular confirmó cinco usuarios activos en GA4. La captura del Administrador de eventos del píxel `943439322075982` acredita 118 PageView, 14 ViewContent, un WhatsAppClick y un ConvocationOpen recibidos por navegador.

`VERIFIED_RUNTIME` laboratorio. La candidata dirige los ingresos públicos al dominio canónico y preserva las UTM. Las rutas físicas de ficha y convocatoria usan 308. Para reconocer los enlaces públicos en el fragmento de la raíz se utiliza el navegador. Ese salto puede perder el referente externo si el enlace carece de UTM. Sin Navigation API, los proveedores externos permanecen apagados. El enlace editorial «Reservar» registra el UUID del local y la ubicación del botón con permiso estadístico. Una segunda apertura de la misma promoción durante el primer registro conserva la deduplicación propia por sesión.

La candidata se puede publicar con ambos proveedores apagados. Los permisos de estadísticas, publicidad y medios externos son independientes. Las métricas propias conservan sus tres endpoints y la deduplicación existente.

## Consentimiento anterior

`VERIFIED_REPOSITORY` · En la base `5b97ecb4`, el selector de estadísticas explicaba «Ayudan a TAIRET a entender qué secciones se visitan». La política mencionaba Google Analytics como una posibilidad. La misma clave y versión de almacenamiento también se usaron en B3 con otro texto. Los registros v2 guardan la decisión y la fecha, pero carecen de un identificador del aviso presentado. No se puede atribuir a cada aceptación antigua un permiso inequívoco para GA4.

Se conserva la fecha y el permiso anterior para medios y métricas propias. Google requiere una nueva decisión que nombre GA4. Al habilitar Google, quienes tenían estadísticas v2 activas pueden revisar su elección con ambos proveedores inicialmente desmarcados. Meta requiere publicidad v3. La persona puede elegir «Solo necesarias», «Aceptar todas» o «Personalizar», y volver a las preferencias desde Información. La vigencia sigue siendo de 180 días. La revocación y el vencimiento retiran la etiqueta correspondiente y sus cookies propias.

## Qué registrar en GA4

En la propiedad **Tairet**, crear sólo las definiciones que falten en **Administrar → Visualización de datos → Definiciones personalizadas**. Las siete son de **alcance Evento**. Copiar exactamente el parámetro, en minúsculas. El nombre visible de la primera columna sirve para los informes. [Guía de Google para dimensiones de evento](https://support.google.com/analytics/answer/14239696)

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

### Etiquetas de campaña admitidas

| Parámetro de entrada | Valores públicos |
| --- | --- |
| `utm_source` | `instagram`, `facebook`, `whatsapp`, `tairet`, `qr`, `tiktok`, `google` |
| `utm_medium` | `social`, `organic_social`, `paid_social`, `referral`, `offline`, `cpc` |
| `utm_campaign` | `fin_de_ano_2026`, `tairet_informativo` |
| `utm_content` | `bio`, `story_01`, `post_01`, `qr_local_01`, `feed`, `reels` |

Se admiten códigos antes de `#` y en la consulta de la ruta. Cada parámetro conflictivo, desconocido o ausente se omite. `utm_term` no tiene términos aprobados. `utm_id`, `fbclid` y el texto de búsqueda tampoco se transmiten a GA4. Para una visita referida se conserva únicamente el origen externo saneado. El tráfico directo puede quedar sin referente.

## Activación durante una publicación autorizada

1. **Confirmar el destino efectivo de cada proveedor.** Guardar en el registro de publicación fecha, propiedad o cuenta, ID y lectura autenticada o capturas vigentes. En Google, comprobar **Tairet → Tairet WEB**, flujo **16115340262**, **G-L5DRMC7Z1F**, dominio **www.tairet.com.py** y un solo destino. Confirmar desactivados el seguimiento por cambios de historial, clics salientes, formularios, búsquedas, desplazamientos, vídeos, descargas y funciones de datos proporcionados por usuarios. Revisar en el HTML entregado y en las inyecciones del hosting que no exista otro cargador, píxel estático ni baliza `noscript`.
2. **Habilitar Google por separado.** Tras la confirmación y autorización, compilar la revisión aceptada con `VITE_GA4_ENABLED=true`, `VITE_GA4_REMOTE_CONFIGURATION_APPROVED=true` y `VITE_GA4_ALLOWED_ORIGINS=https://www.tairet.com.py`. Los permisos publicitarios de Google permanecen denegados y Google Signals deshabilitado. Sólo un navegador capaz de retirar el documento de medición antes de entrar en un recorrido sensible carga etiquetas.
3. **Meta queda apagado por defecto.** Para activarlo posteriormente, verificar **Pixel - Tairet**, **943439322075982**, cuenta **Tairet - PYG**. Confirmar desactivados la información adicional de página/productos, coincidencias avanzadas automáticas, eventos automáticos y seguimiento sin código. Confirmar que Conversions API sigue sin configurar. Con la lectura administrativa vigente y autorización, compilar con `VITE_META_PIXEL_ENABLED=true`, `VITE_META_PIXEL_REMOTE_CONFIGURATION_APPROVED=true` y `VITE_META_PIXEL_ALLOWED_ORIGINS=https://www.tairet.com.py`. Sólo una elección de publicidad v3 habilita la etiqueta en rutas públicas. Para publicar el sitio con Meta apagado, compilar con `VITE_META_PIXEL_ENABLED=false`. [Consentimiento del Meta Pixel](https://developers.facebook.com/documentation/meta-pixel/implementation/gdpr)
4. **Observar recepción real de forma pasiva.** Consultar Google Analytics y, cuando corresponda, el Administrador de eventos de Meta tras las primeras visitas reales con permiso. Registrar fecha, destino y evento. Mientras falte tráfico, anotar «recepción pendiente». Reservar todo tráfico sintético para el laboratorio con interceptación previa a la navegación.
5. **Retirada.** Ante duplicados, datos privados o envíos sin permiso, restituir el último artefacto seguro o reconstruir esa revisión con `ENABLED=false` para el proveedor afectado. Los flags de Vite quedan fijados al compilar. Conservar la clave de preferencias, la vigencia y las métricas propias. Comprobar el HTML y los recursos de la versión efectivamente servida.

`REPORTED` · Mateo revisó los ajustes de ambas plataformas. `VERIFIED_RUNTIME` local · Las etiquetas oficiales de Google y Meta emitieron eventos a colectores interceptados. En la comparación sobre `b08a3cd`, el SDK de Meta registró internamente las mismas dos vistas en ambos modos de Chrome. Su configuración de filtrado de bots contempla Chrome sin interfaz. Se observaron cero envíos en ese modo y dos solicitudes `/tr/` con interfaz. El recorrido perfil → convocatoria produjo nueve eventos de Meta con permisos publicitarios, URL canónica y referentes vacíos. `UNKNOWN` · Confirmación administrativa independiente al activar y recepción productiva. Los interruptores permanecen apagados.

## Repetir la comprobación local

Compilar el B2C en modo Vite `measurement-qa` con `VITE_API_URL=/api`, ambas parejas de flags en `true` y ambos orígenes limitados a `https://tairet-qa.test`. Usar un directorio de salida de QA. La suite sirve ese nombre internamente y responde a todas las peticiones antes de que salgan a la red. Espera copias locales de las bibliotecas oficiales en `google-sdk.js`, `meta-sdk.js` y la configuración pública del píxel en `meta-config.js`. Un recurso auxiliar inesperado queda bloqueado y la prueba lo señala. La simulación del adaptador Meta se identifica por separado en la evidencia.

```sh
node apps/web-b2c/tests/measurement.browser.cjs <build-QA> <SDKs> <salida> <playwright-core> <chromium> consent
```

Los demás grupos son `routing`, `acquisition`, `actions` y `ownParity`. Los cinco usan datos sintéticos y comparan solicitudes decodificadas y colas. `ownParity` compara los tres payloads propios y la deduplicación de promociones con proveedores habilitados, apagados y bloqueados.

Para repetir únicamente la validación de Meta, ejecutar el mismo comando en los grupos `meta` y `meta-headless`. El primero usa Chrome con interfaz en un perfil temporal, la biblioteca y configuración oficiales guardadas y la interceptación de toda la red. Comprueba los eventos de perfil y convocatoria, navegación y Atrás, los permisos independientes, revocación, vencimiento, rutas sensibles y cargas pendientes del SDK y de su configuración. Inspecciona `dl`, `rl`, el referente HTTP y los parámetros de cada evento. El segundo grupo reproduce el control sin interfaz con los mismos archivos y dos vistas. Ambos usan el identificador configurado sin transmitir eventos a la cuenta.

Cuando se pasa de una página pública a otra antes de que termine la descarga, el adaptador de Meta guarda en memoria la página canónica de cada vista o acción. Espera la carga del script de configuración del propio píxel y entrega los hitos en orden al SDK oficial. La espera admite hasta 20 hitos y conserva el límite de 8 segundos del cargador. Al revocar, vencer el permiso, abandonar el documento o entrar en una ruta excluida, descarta los hitos pendientes. La prueba reproduce la navegación de un bar a Fin de Año con una demora tanto del SDK como de su configuración y compara la URL enviada en cada evento.
