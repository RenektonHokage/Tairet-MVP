# Events hosted R8: selección estática aceptada

Este directorio conserva las 24 copias sucesoras byte-exactas del candidato R8 aceptado y su bootstrap RLS probado. No agrega un ejecutor ni cambia las fuentes originales. La selección completa y el orden nominal están en manifest.json; todas sus rutas físicas son relativas a la raíz del repositorio.

Base: 159deeca83a555fb7b522dc3ee38bb1040855ed1.
Content ID de las 57 fuentes lógicas R8: b2dac80ea5c0685dca93b4777f0a9066039ed8e2046dcc07961e65a931c9654b.
Aceptación: PASS_INDEPENDENT_EVENTS_HOSTED_R8_FRESH_INSTALLATION_ACCEPTANCE, revisión EV_HOSTED_R8_REVIEW_R1_f7c319c2.

## Correspondencia e identidad

El inventario sources contiene 57 rutas lógicas: 24 resuelven a copias en este directorio y 33 reutilizan rutas originales de infra/sql con tamaño y SHA256 fijos. Ninguna fuente original se reemplaza. La 053 original permanece protegida. La 054 original se reutiliza con SHA256 5a12f1158bb15bd4d6949cce5b6b3554617d4bffdc891b82c1fac10de226cf53.

Para reproducir el Content ID, leer cada physicalPath, comprobar bytes y SHA256, formar objetos con las claves path, bytes, sha256 en ese orden (path = logicalPath), ordenar por ruta lógica POSIX en orden ordinal, serializar el array como JSON UTF8 compacto sin escape ASCII, con separadores coma/dos puntos y sin salto final, y calcular SHA256. El bootstrap y estos documentos no forman parte de ese Content ID. Las identidades del packaging se fijan además mediante los blobs y el tree Git.

No resolver fuentes por prefijo numérico, glob, búsqueda automática, versión más reciente ni fallback. Una discrepancia de bytes, ruta o identidad requiere detener la selección, sin sustituir el archivo.

## Orden acreditado

installationSteps enumera los 57 pasos exactos: schema.sql candidato, bootstrap RLS, las migraciones nominales hasta la 054 original. Los dos archivos 016 aparecen por separado en su posición registrada. El prefijo de 52 pasos procede de INSTALL_PREFIX_DECLARATION.json hasta 049; los cinco pasos finales proceden del ledger R8 de las invocaciones exitosas install_050 a install_054, con sus tiempos y hashes. No se dedujo su orden de un listado alfabético.

Hay 57 fuentes lógicas y 57 pasos, pero son conjuntos distintos: se instalan 56 fuentes del candidato y un bootstrap externo. infra/sql/rls.sql pertenece al inventario aceptado y NO es un paso de instalación. Tampoco se selecciona seed.sql.

bootstrap/BOOTSTRAP_RLS.sql es una copia exacta de queries/BOOTSTRAP_RLS.sql del expediente R8: 596 bytes, SHA256 810c67c533abd84cde26ef0d49723ed11d7acbb6b72b0d135b8ce3341b7d61ff. No sustituirlo por el RLS genérico.

## Frontera de la aceptación

El perfil acredita una instalación nueva y aislada en el entorno comprobado: Supabase PostgreSQL 17.11, UTF8, ejecutor postgres, READ COMMITTED y las identidades de roles, ACL, extensiones, dependencias y defaults verificadas por R8. No generaliza esa compatibilidad a otra plataforma o a una base existente.

Se mantiene FRESH_INSTALLATION_CONTROLLED_DDL_EXCLUSIVITY: un único controlador de instalación y conexiones dirigidas de prueba bajo ese controlador. El advisory lock coordina participantes; no impide el DDL de un administrador que ignore el protocolo.

El modo probado fue una invocación/conexión independiente por archivo y en el orden declarado. No se acredita concatenar los archivos ni mantener una única sesión multiarchivo. Se preservan las comprobaciones, fingerprints, permisos y postcondiciones del SQL aceptado; no se saltan para adaptar otro entorno.

Este registro Git no ejecuta SQL ni autoriza aprovisionamiento, instalación, upgrade, backfill, exposición de capacidades o producción. Cualquier instalación posterior requiere su autorización y comprobación del destino. La evidencia R8 y su aceptación independiente se reutilizan por identidad; no se repitieron sus pruebas para incorporar estos archivos.

## Procedencia

manifest.json fija los SHA256 del ZIP de implementación EV_HOSTED_BOUNDARIES_R8_ac285510_ENTREGA.zip y del ZIP de revisión recibido EV_HOSTED_R8_REVIEW_R1_f7c319c2_ENTREGA (1).zip, sus manifests y la identidad de la revisión. El sufijo de descarga no cambia el contenido verificado. Los expedientes originales se conservan fuera del repositorio.

Los límites operativos previos, incluidos B6/B7 antes de exposición y las fronteras externas Bancard Staging, correo, worker, QR y dispositivo físico, no se cierran mediante esta incorporación. No se renuevan ventanas ni presupuestos.
