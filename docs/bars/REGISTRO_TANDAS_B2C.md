# TAIRET · Registro de tandas informativas

[Procedimiento vigente](POSTLANZAMIENTO_B2C.md#tandas-informativas) · [Plantilla de cierre](#plantilla-de-cierre)

Añadir el nuevo cierre encima del anterior. Usar la versión que efectivamente sirvió el dominio. Para una actualización de datos, identificar el lote y el B2C que siguió vigente. Conservar la evidencia histórica. El commit que registra el cierre puede ser posterior al de la web.

## 18/12/2026 · Sanber y Fin de Año · Estabilización aceptada

`VERIFIED_RUNTIME` · [www.tairet.com.py](https://www.tairet.com.py/) · B2C [03d6e78](https://github.com/RenektonHokage/Tairet-MVP/commit/03d6e785eb9024d22a511d852d92099cf6495174). Primera publicación de Sanber en `7ad876f` y cierre de estabilización en `03d6e78`. El panel conservó su versión previa. Railway omitió la publicación de la API y el worker conservó su versión. Sin habilitación comercial.

| Superficie | Resultado del cierre |
| --- | --- |
| [Asunción](https://www.tairet.com.py/asuncion) | 19 locales conservados, 10 bares y 9 discotecas. Se actualizaron Kilkenny, Chinchilla y Mala Vecina. |
| [San Bernardino](https://www.tairet.com.py/san-bernardino) | 5 altas, 4 bares y 1 discoteca. [HETŪ](https://www.tairet.com.py/bar/sanber-hetu), [Kessel](https://www.tairet.com.py/bar/sanber-kessel), [PuraPinta](https://www.tairet.com.py/bar/sanber-purapinta), [Villa Aurora](https://www.tairet.com.py/bar/sanber-villa-aurora) y [Papaya Park](https://www.tairet.com.py/club/sanber-papaya-park). |
| [Guía](https://www.tairet.com.py/fin-de-ano/guia) | 17 fiestas, 4 de Navidad y 13 de Año Nuevo. [Eventos](https://www.tairet.com.py/eventos) da acceso a la guía. La [convocatoria](https://www.tairet.com.py/fin-de-ano) conserva su ruta. |
| Catálogo y [sitemap](https://www.tairet.com.py/sitemap.xml) | 24 locales y 17 fiestas. Las 41 fichas respondieron con título y canonical propios. El sitemap incluyó 53 URLs distintas. |
| Control de carga | Cinco estados «Publicado» en Locales de Sanber y en sus controles de Lectura Codex. Los 17 IDs de evento, 27 de tarifa y 48 de mesa del lote coinciden con las tablas del maestro. |

**Evidencia reutilizable.** Los inventarios de [locales](https://github.com/RenektonHokage/Tairet-MVP/blob/03d6e785eb9024d22a511d852d92099cf6495174/apps/web-b2c/src/content/venues.public.json) y [fiestas](https://github.com/RenektonHokage/Tairet-MVP/blob/03d6e785eb9024d22a511d852d92099cf6495174/apps/web-b2c/src/components/yearEnd/guide/routes.json) corresponden a la versión de este cierre. Las fichas de fiesta usan `/fin-de-ano/fiesta/<slug>`. Los recuentos describen este lote y cambian con las siguientes altas o bajas.

**Comprobaciones.** Pasaron 62 pruebas, tipos y compilación. En producción se verificaron diez búsquedas, los estados de los 14 bares, Bar Nacional en ficha y mapa, los filtros de la guía, la vuelta desde LIV y los seis destinos de Papaya separados de la reserva de mesa. Se usaron Chrome de escritorio y móvil emulado, y WebKit móvil emulado para la guía. No se enviaron formularios ni se realizaron compras.

**Pendientes independientes.** `UNKNOWN` · Quedan pendientes la confirmación del organizador por la diferencia de ticketera en los afiches de Papaya, el cierre exacto de HETŪ y la hora de inicio de O’Leary, Cé La Vie, Zazil, McCarthy’s First Night y SAOKO. Mantener el cierre de HETŪ identificado como aproximado y las horas desconocidas vacías. Revisar PuraPinta para enero sin adelantar el cambio de diciembre. Falta validación en un teléfono físico. Estos puntos no frenan otras fichas listas.

## Plantilla de cierre

Copiar únicamente los campos aplicables. Si ya se indicó la fila o la URL y el cambio esperado, Codex completa el resto con las fuentes disponibles.

- **Fecha y alcance** · Hora de Paraguay, operación, referencia de la tanda y alcance autorizado.
- **Versión efectiva** · SHA previo y publicado o lote de datos, superficies actualizadas y preservadas.
- **Fichas** · Por cada alta, corrección o retiro, anotar nombre, clave pública estable, URL, diferencia verificada y vigencia. Para lotes grandes se puede enlazar el inventario del commit exacto.
- **Verificación** · Qué se probó en local y en el dominio público, dispositivos reales o emulados, medios, destinos y comprobaciones pendientes. Separar observaciones del sitio de confirmaciones de terceros.
- **Conciliación** · Totales anteriores, altas, bajas y totales finales por ciudad y categoría o fecha. Las correcciones no suman altas. Contrastar con la planilla y las páginas publicadas, registrar cualquier desajuste y corregir el índice del proyecto si cambió el estado.
- **Recuperación y pendientes** · Versión o datos anteriores recuperables, filas separadas, confirmación necesaria y próxima fecha de revisión. Mantener los respaldos privados fuera del repositorio.
