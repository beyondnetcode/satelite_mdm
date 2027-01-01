---
adr: MDM-004
estado: Aceptado
supersede: []
deprecia_reglas: []
ambito_runtime: agnostico
---
# [ADR MDM-004](./MDM-004-geocodificacion-con-amazon-location.es.md): La geocodificación usa Amazon Location detrás de `IGeocoder`

<p align="right">
  <img src="https://img.shields.io/badge/ORG%20S.A.-Operador_Log%C3%ADstico_Aduanero-0f3e67?style=for-the-badge&logoColor=white" alt="Organización S.A.">
  <img src="https://img.shields.io/badge/Estado-Aceptado-1b6d2f?style=flat-square" alt="Estado">
  <img src="https://img.shields.io/badge/Versi%C3%B3n-1.0.0-042139?style=flat-square" alt="Versión">
</p>

> Estado: Aceptado
> Fecha: 2026-12-26
> Owner: Arquitectura de la suite (aarroyo)
> Fase relacionada: Diseño
> Desarrolla: [ADR-MDM-003](./MDM-003-la-ubicacion-es-un-maestro-del-tenant.es.md) D10 y [ADR-MDM-002](./MDM-002-modelo-geografico-de-la-suite.es.md) D9, sin cambiarlos
> Aceptación: **local, en este repositorio**. El propietario eligió el proveedor el 2026-12-26 ([D-078](../../../DECISIONS.md#decisiones-locales)).
> Qué está construido: D1 a D7. **Ninguna petición real se ha hecho al proveedor**: falta la cuenta y la clave ([G-764](../../../GAPS.md)).

---

## 1. Contexto

Una persona registra un sitio con su dirección y tiene que buscar las coordenadas en otra página y copiarlas. Un geocodificador las propone a partir de la dirección.

Un maestro guarda el dato durante años. Por eso la primera pregunta no es qué proveedor acierta más, sino **cuál deja conservar lo que responde**. ADR-MDM-003 D10 ya lo exige.

## 2. Factores de Decisión

- Derecho a conservar el resultado sin plazo, escrito en las condiciones vigentes del proveedor.
- Que MDM pueda entregar el punto a los demás sistemas de la suite.
- Direcciones con número en el Perú y en Chile.
- Coste acorde a un uso manual y esporádico.
- Que cambiar de proveedor no toque el dominio ni la pantalla.

## 3. Opciones Consideradas

Condiciones y precios leídos en las páginas oficiales el 2026-12-26.

| Opción | ¿Se conserva? | Coste publicado | Motivo |
|---|---|---|---|
| **A. Amazon Location (Places v2)** | Sí, si cada petición declara `IntendedUse: Storage` ([condiciones del servicio](https://aws.amazon.com/service-terms/), §82.4.a.ii) | 4 USD por 1000 peticiones que se guardan, sin cuota mensual | **Elegida** |
| B. OpenCage | Sí, sin plazo ([preguntas frecuentes](https://opencagedata.com/faq)) | Desde 45 EUR al mes | Usa datos abiertos. OpenStreetMap tiene unos 370 000 números de puerta en todo el Perú y 573 000 en Chile ([taginfo](https://taginfo.geofabrik.de/south-america:peru/keys/addr:housenumber)): a menudo daría solo la calle |
| C. Mapbox, geocodificación permanente | Sí | Por petición, sin tramo gratuito | Sus resultados no se pueden [distribuir ni sublicenciar](https://www.mapbox.com/pricing), y MDM publica el punto a otros sistemas |
| D. Google Geocoding API | No: 30 días ([condiciones](https://cloud.google.com/maps-platform/terms/maps-service-terms), §6.3.1). La excepción sin plazo (§6.3.2) solo cubre la función que el usuario final está usando | — | Un maestro no puede apoyarse en un dato que debe borrar |
| E. HERE, contratado directamente | No: 30 días ([condiciones](https://legal.here.com/en-gb/terms/here-platform)) | — | El mismo motivo |
| F. Nominatim propio con OpenStreetMap | Sí | Servidor y mantenimiento propios | Los mismos datos que B, y además hay que operarlo |

## 4. Decisión

**Opción A.**

**D1 — Un puerto en la aplicación.** `IGeocoder` recibe país y dirección y devuelve propuestas. No conoce el proveedor. Cambiarlo es otro adaptador y otra fila de fuente.

**D2 — Propone; no guarda.** La operación devuelve hasta cinco propuestas y no escribe nada. El punto se guarda solo cuando una persona elige una y guarda el sitio. No hay geocodificación masiva ni automática.

**D3 — Siempre `IntendedUse: Storage`.** No se puede configurar. Una petición sin ese valor obtendría un resultado que no se puede guardar.

**D4 — El punto guarda de quién salió.** Un punto `Geocoded` lleva el código de su fuente en `mdm_geo.SourceLicenses`, y esa fila tiene la licencia, la atribución y si permite conservar. La base rechaza un punto geocodificado sin fuente. MDM rechaza uno cuya fuente no lo permita, y ni siquiera consulta a un proveedor así.

**D5 — Moverlo a mano lo hace manual.** Si la persona cambia las coordenadas propuestas, el punto es suyo: pasa a `Manual` y pierde la fuente.

**D6 — Sale lo mínimo.** Se envía el país, la primera línea de la dirección, el territorio y el código postal. No se envían el nombre del sitio, la segunda línea, la referencia, el tenant ni la persona. La dirección va en el cuerpo de la petición y no se registra. Solo se geocodifican sitios de organizaciones: el domicilio de una persona espera a [G-534](../../../GAPS-backlog.md).

**D7 — Apagado mientras no se configure.** Sin región y clave no hay llamadas y la pantalla lo dice. La clave llega por configuración del entorno, nunca por el repositorio. Si el proveedor falla o tarda más de cinco segundos, la persona escribe el punto a mano: registrar un sitio no depende de él.

## 5. Consecuencias

### Positivas

- El punto guardado tiene fuente y licencia, y se puede demostrar que se puede conservar.
- Se paga por uso. Mil sitios cuestan unos 4 USD.
- El puerto permite cambiar de proveedor sin tocar el contrato ni la pantalla.

### Desventajas / Compensaciones

- La dirección sale de la suite. Las condiciones (§82.1) permiten a AWS pasarla a su proveedor de datos, fuera de la región elegida.
- AWS puede cambiar o retirar un proveedor de datos con un aviso (§82.3).
- Lo recibido no se puede combinar de forma que obligue a publicarlo con licencia abierta (§82.4.d), ni servir para ofrecer un geocodificador (§82.4.b).
- Hay que mostrar de dónde sale el dato: la [página de atribución](https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html) lo pide a la vista del usuario. La pantalla lo muestra junto a las propuestas y en la ficha.
- La dirección puede cambiar después y el punto quedarse. Desde el 2026-12-31, al cambiar la dirección el servidor quita el punto geocodificado para la anterior, y la pantalla lo avisa antes de guardar ([D-112](../../../DECISIONS.md#decisiones-locales), [G-766](../../../GAPS.md)).

### Cuándo NO

Para volúmenes grandes o para validar direcciones: eso es otro servicio, y el de AWS no cubre el Perú ni Chile.

### Preguntas abiertas al aceptar

- **No se ha medido el acierto** con direcciones del Perú y de Chile ([G-764](../../../GAPS.md)).
- Falta el acuerdo de tratamiento de datos y avisar a los tenants de que sus direcciones salen ([G-765](../../../GAPS.md)).
- No hay tope de gasto por tenant ni por mes, solo un límite de peticiones por minuto y persona ([G-765](../../../GAPS.md)).

## 6. Cumplimiento y Trazabilidad

| Ítem | Notas |
|---|---|
| Decisión local | [D-078](../../../DECISIONS.md#decisiones-locales) |
| Contrato | [API-MDM-007](../../../docs/02-diseno/openapi-ubicaciones-mdm-007.yaml), LO-12 |
| Código | `src/apps/mdm-api/Mdm.Infrastructure/Geocoding/`; `src/apps/mdm-api/Mdm.Application/Locations/` |
| ADR relacionados | [ADR-MDM-002](./MDM-002-modelo-geografico-de-la-suite.es.md) D9, [ADR-MDM-003](./MDM-003-la-ubicacion-es-un-maestro-del-tenant.es.md) D10 |

## 7. Historial de Cambios

| Versión | Fecha | Autor | Cambios |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-12-26 | aarroyo, con Claude Code | Aceptado y construido |
| 1.0.1 | 2026-12-31 | aarroyo, con Claude Code | §5: qué pasa con el punto al cambiar la dirección ([D-112](../../../DECISIONS.md#decisiones-locales)). La decisión no cambia |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
