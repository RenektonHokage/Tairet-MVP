# Revisión local del perfil público de Events

Desde la raíz del worktree de la candidata, con Python 3.11 o posterior y las dependencias de pnpm ya resueltas:

```powershell
python -B -X utf8 scripts/events-public-profile-local.py start
python -B -X utf8 scripts/events-public-profile-local.py status
python -B -X utf8 scripts/events-public-profile-local.py check
python -B -X utf8 scripts/events-public-profile-local.py stop
```

El launcher reutiliza las ubicaciones de herramientas nativas del laboratorio Events de esta máquina (PostgreSQL 17.6, PostgREST 13.0.7 y Node). Compila las fuentes de API y B2C que correspondan a sus huellas. Una segunda llamada a `start` devuelve la sesión existente. Después de cambiar código, usar `stop` y `start` para servir sus nuevos bytes. Cada arranque crea sus propias dos bases sintéticas en un clúster exclusivo. Los recibos y logs quedan en `%LOCALAPPDATA%/Tairet/EventsPublicProfileLocal/<huella-del-worktree>/sessions/<run_id>`. Al parar se cierra el clúster de la sesión y sus cuatro procesos de aplicación. La carpeta diagnóstica local conserva la evidencia de esa sesión.

## Abrir el perfil

- [UMBRAL de laboratorio](http://127.0.0.1:43964/#/evento/umbral-laboratorio): tres entradas canónicas, tres mesas informativas y datos sintéticos con fechas de venta vigentes al arrancar. El recinto «Distrito Costanera» es ficticio. El punto del ejemplo corresponde al rótulo «Costanera José Asunción Flores» del atlas local, latitud `-25.2769726`, longitud `-57.6322335`. La fotografía de referencia se sirve sólo desde el laboratorio.
- [Escenarios de lectura](http://127.0.0.1:43964/__profile_lab/): «umbral-tandas» añade una tanda futura y una vencida; las demás rutas aíslan contacto ausente, fuera de cobertura, ausencia de datos editoriales, metadatos parcialmente inválidos y borrador.
- [Convocatoria de fin de año](http://127.0.0.1:43965/#/fin-de-ano) y [sitio informativo](http://127.0.0.1:43965/#/eventos): misma aplicación B2C con catálogo Events vacío, ejemplos locales Bar/Discoteca y un proceso con el perfil real de contención `historical_staging`. El lector y la API responden desde su propia base.

Las dos páginas se abren sin login y transportan las lecturas a la API y a PostgREST en loopback. La pestaña de mesas sólo construye una URL de consulta al organizador. Se usa un número reservado para ficción. Para revisarlo, inspeccionar el destino del enlace sin abrir WhatsApp.

## Comprobaciones

`check` lee datos públicos y verifica la compatibilidad del lector original, la variante editorial, las cuatro disponibilidades, la lectura por slug, el catálogo informativo y la conservación de contadores. `/__profile_lab/counts` en cada puerto devuelve únicamente cantidades agregadas de entidades y llamadas al proveedor inerte, para cortes anteriores y posteriores a las interacciones.

El comando opcional `python -B -X utf8 scripts/events-public-profile-local.py check-checkout` crea una **intención sintética** de dos unidades VIP en una sesión nueva, a través de las rutas y RPC reales. Usa un único UUID por fixture, repite el mismo request y comprueba que no aumenta el contador. Verifica el total de ₲ 440.000, estado pendiente, cierre del escenario informativo y ausencia de emisión/correo. La ejecución de pruebas de navegador puede hacerse después, tomando un nuevo corte de contadores. No hay campos de tarjeta en el SDK local.

Se verifica el control positivo con un proceso de laboratorio separado y el binding contractual `commercial_production` con datos ficticios: el transporte acepta el único POST nominal **en memoria**. Todo otro egreso de la API se bloquea salvo el PostgREST propio. El SDK del B2C también es local, se restringe la ruta de checkout a la edición sintética y los callbacks, el worker y el correo quedan fuera de los procesos expuestos. Una respuesta inerte sólo habilita el formulario local; no acredita un pago.

## Límite de los esquemas combinados

En la restauración **sintética** v1.6.3 poblada seguida de 060 original, el listado informativo requiere una columna que falta en la matriz de lectura de `service_role`: `locals.commercial_mode`. Antes de representar ese prerrequisito se comprueba el rechazo real 42501, la suficiencia del único `SELECT(commercial_mode)` y su reversión transaccional. Sólo para la demostración se concede ese bit en las bases del laboratorio; se comprueba que no aparezcan permisos de escritura, lectura de tabla completa ni acceso para `anon` o `authenticated`. El recibo está en `shared-reader.json`. Esta prueba no cambia 060 o 064 y no establece el estado de ningún entorno alojado.

La 064 del perfil de Events se aplica y prueba por separado con los roles efectivos y `permissions.sql` antes de abrir las URLs. Las bandas de precios, el stock, las reservas, el pago y sus estados se leen y escriben únicamente mediante las capacidades existentes de Events/Access. La edición inicial de ventas, las instancias y todos los sujetos de esta prueba son sintéticos; el laboratorio no utiliza R5 ni un dump productivo.
