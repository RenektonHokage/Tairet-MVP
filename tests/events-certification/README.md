# Laboratorio privado de Events · certificación R2

Desde el checkout de la candidata, este laboratorio sirve el B2C compilado y la API Express real en loopback. Usa PostgreSQL 17.6, PostgREST 13.0.7 y los predecesores sintéticos del laboratorio existente. El servicio de identidad local simula el emisor de Supabase Auth y su endpoint de usuario. La API invoca el SDK real `auth.getUser`. El Single Buy, su SDK en el navegador y todo correo son inertes. El callback local sí atraviesa el handler y la autoridad financiera instalados en la base sintética. El worker no se inicia.

## Abrir y cerrar

Requisitos de la PC acreditada: Python 3.11+, el runtime local de `tests/events-panel-final/lab/runtime.py` y la caché pnpm de TAIRET. Usar un worktree sin archivos `.env` activos. Para materializar las dependencias congeladas desde la caché en un worktree recuperado:

```powershell
$tools = 'C:/Importante/Python/tairet-events-env-m053-r1-418111f6121244ec9bba91ff6fd8c6e8'
& "$tools/manager/node-v24.19.0/node.exe" "$tools/manager/pnpm-10.27.0/bin/pnpm.cjs" --filter '@tairet/api...' --filter './apps/web-b2c...' install --offline --frozen-lockfile --ignore-scripts --store-dir "$tools/store"
$salida = Join-Path $env:LOCALAPPDATA 'Tairet/Revision-certificacion-R2'
python -B -X utf8 tests/events-certification/lab.py serve --output $salida
```

Esperar a que el proceso muestre `http://127.0.0.1:43978/#/evento/certificacion-pago-ocasional`. La pantalla anónima indica que no se encontró el evento y ofrece el acceso privado. Para la revisión usar **operador@example.invalid** y **Sintetica-solo-loopback-R2**. El mismo correo sintético es el destinatario permitido en el formulario de compra. Elegir una unidad de «Acceso sintético» y completar los demás campos con datos ficticios. «Ir a Bancard» muestra el formulario inerte. No se necesitan tarjetas. Para comprobar la ocultación se puede usar **ajeno@example.invalid** con la misma contraseña local.

En la consola del laboratorio, **Ctrl+C** detiene su API, PostgREST y PostgreSQL. El recibo `cierre.json` queda en la carpeta de salida. Cada arranque crea una base sintética nueva; la concurrencia y las recargas se prueban dentro de la misma sesión. Las credenciales y los UUID del laboratorio no habilitan una instalación externa.

## Reproducir los controles focales

```powershell
$pw = 'C:/Users/mateo/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright'
python -B -X utf8 tests/events-certification/lab.py check --output $salida --playwright $pw
```

El parámetro apunta a la instalación **local** de Playwright. El control de navegador utiliza Chrome instalado, un contexto nuevo, CSP local, service workers bloqueados y una lista que sólo permite la URL loopback del laboratorio. Sin ese parámetro, `check` ejecuta los controles HTTP/SQL y omite el navegador. El informe de navegador registra la recarga, el destino de la sesión, cualquier salida de red y una única captura. Los artefactos de prueba contienen exclusivamente datos sintéticos.

`integracion.json` separa el ejercicio de dos procesos de admisión de los del callback y de la recuperación. Cada permiso sintético tiene cupo uno. Se usan permisos independientes para la comprobación de pérdida de prueba y para el navegador; esto no determina un cupo para Bancard. La instalación de 065 se verifica desde otra conexión en `esquema.json`. El fixture de compatibilidad comercial se revierte dentro de su transacción. El caso histórico Local/Staging conserva su acuse y datos originales.

## Artefacto SQL

```powershell
python -B -X utf8 tests/events-certification/lab.py installer --output "$salida/instalar.sql"
```

Esta acción sólo escribe un archivo local. Empaqueta `065_events_private_certification.sql` en una transacción con la fila `20261204160501 / 065_events_private_certification` y los bytes de la fuente en `statements[1]`. El ejecutor exige el propietario esperado y comprueba la preimagen del comparador. No se aplicó a Tairet-DB. La versión del ledger y el SHA del artefacto deben revalidarse contra el destino si se autoriza publicarlo.
