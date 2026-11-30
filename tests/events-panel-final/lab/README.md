# Revisión manual del panel definitivo de Events

Este procedimiento abre el frontend Next y la API reales contra PostgreSQL 17.6 y PostgREST 13.0.7 en esta computadora. La edición «Horizonte en vivo», sus órdenes, operadores, entradas y contactos son exclusivamente sintéticos.

## Arranque

Desde el worktree de la candidata, con Python 3.12, Git y las herramientas locales de Events:

```powershell
python -B -X utf8 scripts/events-panel-local.py start
```

Esperá a que el comando imprima `url`. Abrí **http://127.0.0.1:43780/panel/login** en un navegador normal.

| Sesión exclusiva del laboratorio | Correo local | Contraseña local | Inicio |
| --- | --- | --- | --- |
| Owner | `owner@events.test` | `Owner-Panel-Local1!` | Resumen |
| Staff | `staff@events.test` | `Staff-Panel-Local1!` | Check-in |

Cerrá sesión desde el panel antes de cambiar de cuenta. Dos perfiles privados separados también permiten comparar roles simultáneamente. El adaptador de Auth local comprueba la contraseña y rota las sesiones. El rol procede de la membresía consultada en PostgreSQL por la API. El navegador usa el cliente Supabase del producto. Las cuentas sólo sirven en este laboratorio.

Para probar las seis búsquedas usá, por separado, **Alba**, **Núñez**, **00042001**, **alba.entradas@example.test**, **0981000001** o la referencia `acc_…` indicada por el arranque bajo `search.publicRef`. Esa compra contiene dos ítems por 19.000 PYG, con 14.000 PYG atribuibles al ítem Mirador y cuatro accesos en total. La ficha de la compra conserva el precio histórico de Mirador de 7.000 PYG y el catálogo muestra su precio posterior de 8.000 PYG. La edición incluye órdenes reconocidas y excluidas, accesos usados y sin usar, un antecedente anulado, una cortesía y entregas con estados distintos. Los filtros por día muestran los hechos reales de inicialización del conjunto sintético.

## Verificación y parada

```powershell
python -B -X utf8 scripts/events-panel-local.py status
python -B -X utf8 scripts/events-panel-local.py check
python -B -X utf8 scripts/events-panel-local.py stop
```

`check` abre sesiones sintéticas independientes, verifica sus destinos y membresías mediante la API, comprueba la denegación sobre otra edición y cierra sólo esas sesiones. La parada coordina el cierre de Next, la API, el gateway, PostgREST y el postmaster pertenecientes a esa ejecución y conserva su base local. Tras volver a abrirla se mantienen los consumos y reenvíos que hayas realizado en el laboratorio. El cierre de un navegador por sí solo deja el laboratorio encendido.

El proveedor de correo contabiliza las llamadas en memoria. Cuando hay un reenvío solicitado, el worker V2 procesa sus obligaciones canónicas sobre la base sintética; puede resolver primero otras entregas de esa misma base. No hay correo real. La API del laboratorio sólo expone las rutas de panel. El B2C no se arranca y la ficha pública se presenta como indisponible. No hay pasarela bancaria, R5, base alojada ni acceso a configuraciones de producción.

## Herramientas y persistencia

En el equipo de esta entrega se detectan los ejecutables de PostgreSQL/PostgREST y Node 24 y el store pnpm 10.27.0 ya preparados para Events. La primera ejecución en otro worktree puede hidratar dependencias desde ese store local y compilar los dos paquetes. Las siguientes reutilizan los builds y la base de datos comprobados. El arranque rechaza archivos `.env` activos en raíz, API o panel y crea los procesos con un entorno explícito.

En otra instalación, copiá `settings.example.json` fuera del repositorio y agregá, cuando difieran, las rutas absolutas de `pg_bin` (carpeta de binarios 17.6), `postgrest` (ejecutable 13.0.7), `node` (ejecutable), `pnpm` (pnpm.cjs) y `pnpm_store` (store offline completo). Podés fijar otro `port` y un directorio `state` exclusivo y vacío fuera del repositorio. Pasá el mismo `--config ruta.json` en todos los comandos. El archivo contiene rutas y puerto, sin claves. No hace falta configurar Supabase, Railway, Vercel o Bancard.

El estado predeterminado en Windows está bajo `%LOCALAPPDATA%/Tairet/EventsPanelLocal/`, separado por worktree. Conserva el clúster sintético, la edición y logs locales de arranque. El estado de sesión de Auth es efímero y el supervisor verifica la identidad del directorio antes de usarlo. La fase de revisión aplica únicamente las tres sucesoras de Events sobre la base V2. Las migraciones independientes de Free Pass y Locales Informativos quedan fuera.

Para revisar otra vez los datos iniciales después de consumir entradas o solicitar reenvíos, ejecutá `stop`, luego `python -B -X utf8 scripts/events-panel-local.py reset-fixture` y finalmente `start`. La operación clona la semilla guardada dentro del mismo clúster sintético y conserva la base de revisión anterior. No borres el directorio de estado con los procesos en ejecución.
