# Locales informativos V1 · Operación de TAIRET

La ficha de un establecimiento vive en `locals`. Los bares se publican con `is_published` y las discotecas se muestran con `is_club_catalog_hidden = false`. Se pueden compartir las rutas limpias `/bar/<slug>` y `/club/<slug>`. Los enlaces históricos con `/#/` siguen funcionando. La promoción pertenece al mismo UUID mediante `promos.local_id`.

| `commercial_mode` | Efecto |
| --- | --- |
| SQL `NULL` | Establecimiento preexistente sin clasificación. Conserva las capacidades anteriores. El B2C de postlanzamiento aplica el indicador de publicación de su vertical a todos los perfiles. |
| `informational` | Ficha editorial con contacto directo y promociones vigentes. La API deniega reseñas, operaciones comerciales y panel. |
| `affiliated` | Adhesión acreditada. La ficha muestra «Local adherido». La admisión comercial y el panel siguen cerrados. |
| `affiliated_active` | TAIRET autorizó las herramientas por separado. Cada recorrido vuelve a exigir sus permisos, productos, horarios, stock y demás condiciones aplicables. |

`VERIFIED_RUNTIME` Tairet-DB registró la [migración 060](../../infra/sql/migrations/060_local_commercial_mode.sql) el 02/12/2026 con versión `20261202010216`. Las once filas anteriores conservaron su modalidad SQL `NULL`. La publicación requirió conceder a `service_role` lectura de las columnas `commercial_mode` y `description`. Una vez concedidos ambos permisos, la API devolvió 200 para las doce fichas iniciales. El recibo del segundo lote acredita diez bares y nueve discotecas informativos. [Publicación y operación editorial](POSTLANZAMIENTO_B2C.md)

## Cargar una ficha

Consultar primero el [procedimiento de la tanda](POSTLANZAMIENTO_B2C.md#tandas-informativas). Elegir la acción que corresponda a la ficha. Los ejemplos de alta, edición y visibilidad son alternativas. No ejecutar todos los bloques seguidos.

**Compatibilidad de altas.** Antes de `create`, comprobar si el destino exige `panel_handle` y si ofrece un valor automático. La [sentencia de alta V1](../../infra/sql/admin/informational_local.sql) omite esa columna y el JSON del ejecutor es estricto. En el lote de Sanber el destino la exigía y el alta autorizada asignó un valor único a partir del slug, sin el sufijo final `-bar` o `-pub` cuando correspondía. Si se repite esa condición, verificar colisiones y la adaptación del entorno administrativo antes del ensayo. No agregar el campo al JSON, crear usuarios ni cambiar el esquema. Si no hay una adaptación verificada, apartar esa alta y continuar con operaciones independientes.

Usar la [plantilla JSON](../../infra/sql/admin/informational_local.example.json) y el [ejecutor](../../functions/api/scripts/informationalLocal.ts) con Node, las dependencias del workspace y `psql` en PATH o en `PSQL_BIN`. Los comandos parten de la raíz del repositorio. La conexión se selecciona con el servicio libpq o las variables PostgreSQL del entorno administrativo autorizado.

1. Copiar la plantilla. Asignar un UUID nuevo al local y otro a cada promoción nueva. Conservarlos en las actualizaciones. Usar `bar` o `club`. Ingresar los atributos y la zona admitidos por el editor, y sólo datos confirmados. En `whatsapp` consignar el número comercial internacional, con código de país. Dejar `null` si no está confirmado, aunque exista un teléfono.
2. En `gallery`, usar la URL pública del medio existente y su clave de objeto en `path`. El formato conserva `id`, `kind` y `order`. Admite referencias a la distribución pública R2. `cover` alimenta la tarjeta y `hero` el perfil. Las categorías del bar son `food`, `menu`, `drinks` e `interior`. La discoteca admite `carousel`. Las referencias en loopback pertenecen a las pruebas. La herramienta consume referencias y la carga del medio corresponde al circuito editorial ya utilizado.
3. Ejecutar la validación de formato y después el ensayo transaccional de alta. Este último comprueba el UUID, el slug, las coincidencias de nombre y la pertenencia de las promociones. Revisar los datos devueltos antes de confirmar.

```sh
pnpm -C functions/api exec tsx scripts/informationalLocal.ts validate <ruta-absoluta-ficha.json>
pnpm -C functions/api exec tsx scripts/informationalLocal.ts create <ruta-absoluta-ficha.json> --dry-run
```

Revisar el resultado del ensayo antes de aplicar el alta oculta en el destino autorizado. El ensayo deja la base sin la fila nueva. La verificación y el cambio de visibilidad requieren que la ficha ya exista.

```sh
pnpm -C functions/api exec tsx scripts/informationalLocal.ts create <ruta-absoluta-ficha.json>
pnpm -C functions/api exec tsx scripts/informationalLocal.ts verify <ruta-absoluta-ficha.json>
```

El alta exige `visibility: "hidden"`. Para corregir datos o promociones del mismo UUID y slug, usar `update`. Las claves editoriales omitidas conservan sus valores. Un array enviado reemplaza ese campo completo. Las promociones se actualizan por UUID, se conservan las omitidas y una promoción se retira enviando `is_active: false`. Una promoción puede tener vencimiento, inicio, ambos o ninguno según las condiciones reales. Una colisión de promoción con otro local revierte toda la transacción.

Cambiar `visibility` a `published` y usar la operación `visibility` para publicar. El resultado muestra la fila persistida y sus promociones. Comprobar el listado por tipo y el detalle público. Para retirar la ficha, repetir `visibility` con `hidden`. El comando `update` conserva el estado de publicación. Tanto `update` como `visibility` admiten `--dry-run`.

Para cada cambio de una ficha existente, elegir una sola operación de esta tabla. Usar el JSON completo en sus campos obligatorios, incluidos nombre, UUID, slug, tipo, modalidad y visibilidad. Comparar la fila actual con lo esperado antes de aplicar.

| Necesidad | Acción | Efecto |
| --- | --- | --- |
| Editar datos, galería o promociones | `update` | Conserva la visibilidad. |
| Publicar, ocultar o recuperar | `visibility` | Aplica `published` o `hidden` a la identidad existente. |

```sh
pnpm -C functions/api exec tsx scripts/informationalLocal.ts <accion> <ruta-absoluta-ficha.json> --dry-run
```

Con el ensayo revisado y la operación autorizada, usar la misma acción y el mismo archivo sin `--dry-run`, y luego ejecutar `verify`. Comprobar el valor devuelto y su efecto en el listado, el detalle y los índices del B2C. La orden `verify` lee la ficha por identidad. Por sí sola no compara el contenido ni prueba la publicación pública.

Para preparar el catálogo definitivo y retirar demostraciones de las superficies públicas, seguir el [procedimiento de postlanzamiento](POSTLANZAMIENTO_B2C.md).

La cabecera de cada ficha combina la imagen `cover`, el nombre, las etiquetas y la descripción. Para usar un logo, cargarlo como `cover` y elegir la foto de ambiente como `hero`.

En bares, la galería mantiene Comida, Interior, Carta y Tragos. Un elemento de tipo «cover» con el identificador «logo-portada» permite reutilizar ese mismo logo como foto principal cuando no hay una imagen «hero». En Carta se cargan el PDF original y al menos cuatro vistas de secciones distintas. Los PDF usan `kind: "menu"` y un `path` terminado en `.pdf`. Después vienen Reservas, las promociones vigentes cuando existan y Ubicación. En discotecas, la galería precede a Entradas y Mesas, seguidas por las promociones vigentes y Ubicación. En Ubicación se muestran Dirección, Horarios y Contacto cuando están confirmados. Información adicional se reserva para los bares. En discotecas, mostrar las condiciones confirmadas de Vestimenta y Documentación bajo Entradas y los Horarios de reserva bajo Mesas. Omitir los requisitos que no haya facilitado el local. La franja de referencia de 23:00 a 05:00 de algunos listados no acredita el horario de un local. Respetar horarios y cierres confirmados. En las aperturas puntuales de Sanber, Horarios muestra fecha y hora. Conservar los artistas en los anuncios existentes, como «Ver fechas» de Papaya. Las fiestas de la guía remiten al local, sin listar fiestas dentro de Ubicación.

Cuando un local anuncia una apertura a medianoche como parte de la noche anterior, la franja de esa discoteca puede llevar `start_day_offset: 1` junto a `start: "00:00"`. La ficha muestra el horario bajo la noche anunciada y el catálogo calcula «Abierto ahora» a partir de la medianoche siguiente. Las franjas sin esa indicación usan el día civil de apertura.

Para una ficha informativa de discoteca, el cargador admite notas editoriales en `additional_info`. Las que comienzan con «Entradas:» o «Mesas:» se presentan bajo ese título. Cada nota puede contener un nombre, un precio de referencia y beneficios separados por « · ». Si los beneficios de una mesa ocupan varias líneas, las notas consecutivas con el prefijo «Beneficio de mesa:» amplían la última mesa. Los beneficios pueden llevar una etiqueta como «Consumición» o «Accesos». En las entradas informativas se muestra el precio más bajo con «Desde». En cada mesa, «Reservar» abre el WhatsApp de reservas con el local y el nombre de la mesa. «Con alcohol» y «Sin alcohol» se completan con los beneficios documentados. El bar incluye campos editables de fecha, hora y cantidad de personas. Las condiciones de mesa se informan junto con las mesas. Las etiquetas de contacto siguen resolviendo los canales configurados. Evitar duplicar la edad de ingreso y los beneficios. Una nota describe condiciones facilitadas por el local. Las acciones de compra o reserva siguen dependiendo del catálogo operativo y la habilitación comercial.

### Perfil en buscadores

Usar la misma plantilla V1. El UUID de la sede también identifica sus fiestas confirmadas. En el lote del B2C seguir el [procedimiento de perfiles](POSTLANZAMIENTO_B2C.md#perfiles-en-buscadores) para generar el HTML inicial desde los campos públicos del local. Comprobar categoría, perfil y los enlaces desde las fiestas hacia su sede. Al retirar una asociación, conservar la URL de cada ficha que siga publicada. No añadir campos de SEO al JSON del cargador ni cambiar la modalidad del local.

## Adhesión posterior

El cambio administrativo de `informational` a `affiliated` se hace sobre el mismo registro. Tras acreditar el contrato, el administrador puede ejecutar este cambio condicional en una transacción y revisar que devuelva exactamente una fila antes de confirmarla.

```sql
UPDATE public.locals
SET commercial_mode = 'affiliated', updated_at = now()
WHERE id = :'local_id'::uuid AND slug = :'slug' AND commercial_mode = 'informational'
RETURNING id, slug, type, commercial_mode;
```

La habilitación posterior a `affiliated_active` requiere autorización expresa de TAIRET y revisión de las membresías y configuración comercial del local. Mantener la adhesión en espera cuando falte una autorización o configuración. Las rutas históricas de órdenes pertenecen al contrato anterior, incluido el recorrido legacy sin productos enviado a `POST /orders`. Revisarlo antes de habilitar la operación de una ficha convertida. El ejecutor editorial sólo opera sobre fichas informativas.

## Comprobar un nuevo destino de publicación

En una ventana autorizada, comprobar la base de integración y el ledger del destino, las columnas editoriales y las restricciones de la migración 021. Ensayar la 060 en una copia compatible. Una vez instalada la 060, comprobar en el destino el permiso efectivo que usa la API para leer la modalidad comercial.

```sql
SELECT pg_catalog.has_column_privilege(
  'service_role', 'public.locals', 'commercial_mode', 'SELECT'
) AS puede_leer_modalidad;
```

Con `true`, continuar con el despliegue. Únicamente si devuelve `false`, aplicar la siguiente corrección en la ventana autorizada y repetir la consulta para confirmar `true`.

```sql
GRANT SELECT (commercial_mode) ON TABLE public.locals TO service_role;
```

En Tairet-DB la corrección de diciembre ya quedó aplicada. Para otro destino se comprueba también la lectura de `description` usada por el detalle. Cualquier concesión adicional requiere identificar la columna faltante y la autorización correspondiente.

Desplegar la API con las protecciones de admisión antes de B2C. Probar un establecimiento histórico de control y los recorridos informativos con fixtures. Recién entonces cargar fichas reales ocultas, verificar su contenido y publicar cada una por separado.

Si hay que retirar la funcionalidad después de cargar fichas, ocultarlas y conservar los controles de admisión mientras existan en la base. Un binario anterior de la API acepta órdenes legacy por UUID. Las pantallas públicas que ya están abiertas consultan la modalidad al cargar el perfil.

## Repetir las pruebas locales

El ensayo utiliza datos sintéticos, PostgreSQL, PostgREST y los handlers reales de Express. El proveedor de identidad se simula. La prueba del navegador recorre el catálogo, abre ambos perfiles y comprueba la URL directa de reserva en escritorio y móvil.

Con imágenes locales de PostgreSQL 17 y PostgREST disponibles para el harness B-01, definir `PSQL_BIN` si `psql` está fuera de PATH. Usar un directorio absoluto de evidencias nuevo. Para la prueba visual se necesita el módulo instalado de Playwright Core y un ejecutable de Chromium o Chrome.

```sh
pnpm -C functions/api exec tsx tests/bar-publication/integration.ts <evidencias> --informational --serve
node apps/web-b2c/tests/informational.browser.mjs <evidencias> <playwright-core/index.mjs> <chromium>
```

El primer comando conserva el laboratorio mientras se ejecuta el segundo en otra terminal. Al terminar, interrumpir el primer comando para cerrar los servicios de prueba.
