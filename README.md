# organizacion-ssm

<div align="center">

![Organización](https://img.shields.io/badge/Organización_Arch-003c6b?style=for-the-badge)
![Perfil](https://img.shields.io/badge/Perfil-multi--product-8e44ad?style=for-the-badge)
![Suite](https://img.shields.io/badge/Suite-SSM-003c6b?style=for-the-badge)
![Sistemas](https://img.shields.io/badge/Sistemas-MDM-0f3e67?style=for-the-badge)
![Estado](https://img.shields.io/badge/Estado-Activo-256c27?style=for-the-badge)
![Satélite](https://img.shields.io/badge/Sat%C3%A9lite-S--16-042139?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-informational?style=for-the-badge)

<br/>

**SSM — Shell Suite Management de Organización**<br/>
Satélite de [`organizacion_arch`](https://github.com/organizacion-peru/organizacion_arch): consume el estándar corporativo, versionado, desde el plugin `organizacion-core`. No lo copia.

> _Operador Logístico Aduanero desde 1978_

</div>

**SSM (Shell Suite Management)** es el repositorio de los **sistemas transversales de la suite**: los que comparten todos los sistemas de operación logística y que les dan su caparazón común. Aloja el anfitrión web que compone la suite (inicio de sesión, lanzador de sistemas, cabecera, tema y notificaciones) y, detrás de él, los sistemas de soporte que consume toda la organización. El primero es **MDM**, el maestro de datos: organizaciones y partes con sus roles, establecimientos y geografía de la suite.

Es un satélite **multi-sistema**: cada sistema que se incorpore conserva su sigla, su PRD y sus artefactos, y comparte con los demás el anfitrión, los contratos de la suite, los tokens de diseño y la gobernanza ([D-050](./DECISIONS.md#decisiones-locales)).

| Identidad | |
| :--- | :--- |
| Tipo de repositorio (ADR-0069) | `producto` |
| Perfil | `multi-product` — `docs/` por fase con `suite/` y `MDM/`; quedan restos de SIL ([D-050](./DECISIONS.md#decisiones-locales), [G-646](./GAPS.md), [G-647](./GAPS.md)) |
| Suite | **SSM** — Shell Suite Management (sigla por ratificar, [G-646](./GAPS.md)) |
| Raíz de fuente (ADR-0107) | `src/` (monorepo Nx: .NET 10 y Node.js 24) |
| Repositorio | [`beyondnetcode/satelite_ssm`](https://github.com/beyondnetcode/satelite_ssm) (antes `satelite_mdm`) |
| Owner | aarroyo (Organización S.A.) |

## Sistemas de la suite

| Sistema | Qué es | Estado | Código | Entrada |
| :--- | :--- | :--- | :--- | :--- |
| **Anfitrión de la suite** | Composición web: inicio de sesión (mock), lanzador, cabecera común, tema y notificaciones | Prototipo contra mock | `src/apps/sil-web`, `src/libs/suite-*`, `src/libs/ui-*` | [README del anfitrión](./src/apps/sil-web/README.md) |
| **MDM** — Datos Maestros | Quién es quién en la suite (Party con roles, establecimientos y relaciones) y dónde opera (geografía de la suite) | Diseño y construcción: interfaz contra mock; API .NET en revisión | `src/apps/mdm-api`, `src/libs/mdm-*` | [Hub de MDM](./docs/02-diseno/MDM/hub-mdm.es.md) |

Un sistema nuevo entra con su sigla ratificada, su PRD en Fase 1 y su fila en esta tabla.

---

## Flujo SDLC

Abre la fase en la que trabajas. Cada una declara su **meta**, sus documentos y sus **hubs** (índices de área).

> **Numeración canon `organizacion_arch`:** las fases van de **1 a 5** (Mapeo SDLC–Artefactos). **No existe «Fase 0».**

<details>
<summary><strong>Fase 1 — Concepción y Descubrimiento</strong> · producto y requisitos</summary>

<br/>

> **Meta:** fijar el _qué_ y el _para quién_ de cada sistema.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 1](./docs/01-concepcion/README.md) | PRDs con su alcance, historias y backlog; diagramas conceptuales | Hub |
| [PRD-MDM-001 — Maestro de organizaciones y partes](./docs/01-concepcion/MDM/prd-mdm-001.es.md) | Referencia de negocio de MDM: organizaciones, roles, establecimientos, relaciones, referencias al ERP y tipos de rol | PRD |
| [PRD-MDM-002 — Geografía de la suite](./docs/01-concepcion/MDM/prd-mdm-002.es.md) | Países, niveles administrativos con ubigeo, lugares UN/LOCODE, códigos postales y coordenadas por etapas | PRD |

</details>

<details>
<summary><strong>Fase 2 — Diseño y Arquitectura</strong> · el cómo estructural</summary>

<br/>

> **Meta:** fijar el _cómo_ estructural, trazado a decisiones (ADRs).

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 2](./docs/02-diseno/README.md) | Cómo cada sistema adopta o especializa la línea base, agrupado por PRD | Hub |
| [MDM — Datos Maestros](./docs/02-diseno/MDM/hub-mdm.es.md) | Hub de área de MDM: modelo Party, geografía, decisiones, propuestas de ADR, código y gaps | Hub |
| [Cuestionario para TI sobre el ERP (MDM)](./docs/02-diseno/MDM/cuestionario-erp-estructura-organizativa-mdm.es.md) | **Pendiente de revisión:** qué ERP es, su estructura organizativa y sus interfaces; sin enviar | Cuestionario |
| [Vista de contexto de la suite](./reference/architecture/vista-referencia-suite-scm-contexto.svg) | Contexto de la suite SCM en SVG | Vista |

</details>

<details>
<summary><strong>Fase 3 — Construcción</strong> · código gobernado</summary>

<br/>

> **Meta:** materializar el diseño en código gobernado.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| Código (`src/`) | Runtime de los sistemas, bajo la raíz de fuente | Código |
| [Hub de Fase 3](./docs/03-construccion/README.md) | Especificaciones técnicas y contratos | Hub |
| [Especificación técnica de organización y sede (MDM)](./docs/03-construccion/MDM/especificacion-tecnica-organizacion-sede-mdm-001.es.md) | Diseño del CRUD de Tenant y Branch en `mdm-api` (D-031), en revisión por D-043 | Especificación |
| [Contrato de la API de organización y sede (MDM)](./docs/03-construccion/MDM/contrato-api-organizacion-sede-mdm-001.es.md) | Endpoints, códigos, `If-Match`/`ETag` y errores de `mdm-api` | Contrato |
| [Contrato de la API de Party (MDM)](./docs/03-construccion/MDM/contrato-api-party-mdm-002.es.md) | Partes, roles, establecimientos y catálogos | Contrato |
| [Contrato de la API de geografía (MDM)](./docs/03-construccion/MDM/contrato-api-geografia-mdm-003.es.md) | Países, divisiones, lugares y esquemas de códigos | Contrato |

</details>

<details>
<summary><strong>Fase 4 — Validación y QA</strong> · la promesa se comprueba</summary>

<br/>

> **Meta:** comprobar que cada sistema cumple lo prometido.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 4](./docs/04-validacion/README.md) | Confiabilidad, pruebas y spikes | Hub |
| [Informe del spike de microfrontends (ADR-0246)](./docs/04-validacion/suite/informe-spike-mfe-adr-0246.es.md) | Composición de la suite con Module Federation: criterios y resultado | Informe |

</details>

<details>
<summary><strong>Fase 5 — Entrega y Operaciones</strong> · lo que ya corre</summary>

<br/>

> **Meta:** operar los sistemas y sostener su superficie de integración.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 5](./docs/05-entrega/README.md) | Topología de despliegue | Hub |

</details>

---

## Cómo colaborar

<details>
<summary><strong>Arranque rápido</strong> · del clon al primer commit válido</summary>

<br/>

Este repositorio no lleva el estándar dentro. Lo obtiene del plugin `organizacion-core`, que se instala una vez y se comparte entre satélites.

1. **Instala el plugin del estándar** (marketplace de Organización):

   ```bash
   claude plugin marketplace add organizacion-peru/organizacion-marketplace
   claude plugin install organizacion-core@organizacion
   ```

2. **Localiza la versión instalada y activa el hook** (una vez por clon; git no lo activa solo, por diseño):

   ```bash
   # La copia instalada la declara el cliente en installed_plugins.json: se lee
   # de ahí, no del número mayor del caché, que nunca se recoge (ADR-0169 §2.6).
   ORG_CORE=$(node -e '
     const { resolve } = require("path");
     const registro = process.env.HOME + "/.claude/plugins/installed_plugins.json";
     let entradas = [];
     try { entradas = require(registro).plugins?.["organizacion-core@organizacion"] ?? []; } catch {}
     const aqui = process.cwd();
     const entrada = entradas.find((e) => e.projectPath && resolve(e.projectPath) === aqui)
       ?? entradas.find((e) => e.scope === "user")
       ?? entradas[0];
     if (!entrada?.installPath) {
       console.error("organizacion-core no está instalado; ejecuta: claude plugin enable organizacion-core@organizacion");
       process.exit(1);
     }
     console.log(entrada.installPath);
   ')
   node "$ORG_CORE/scripts/install-hooks.mjs"
   ```

3. **Valida la gobernanza** antes de tu primer commit:

   ```bash
   # Con Claude Code, el barrido completo en un paso:
   #   /organizacion-core:validar-gobernanza
   node "$ORG_CORE/scripts/validate-estructura-satelite.mjs"
   node "$ORG_CORE/scripts/validate-satellite-base.mjs"
   ```

4. **Build y pruebas del runtime:**

   ```bash
   bash scripts/verify-local.sh node   # frontend: typecheck, lint, pruebas y build
   npm --prefix src ci && npm --prefix src run dev:sil-web   # anfitrión en http://127.0.0.1:4200
   bash scripts/verify-local.sh e2e    # Playwright + axe
   ```

</details>

<details>
<summary><strong>Reglas que gobiernan tu cambio</strong> · gobernanza viva del satélite</summary>

<br/>

| Documento | Qué gobierna |
| :--- | :--- |
| [CLAUDE.md](./CLAUDE.md) | Reglas del núcleo Organización, redactadas para este satélite |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Proceso de contribución y cómo proponer cambios al núcleo |
| [AGENTS.md](./AGENTS.md) | Convenciones para agentes que operen aquí |
| [DECISIONS.md](./DECISIONS.md) | Triaje de herencia y decisiones locales |
| [GAPS.md](./GAPS.md) | Registro único de hallazgos (S-20) |
| [MADUREZ.md](./MADUREZ.md) | Medición de madurez TOGAF ACMM (S-19) |

**Quality & Security:** los gates locales (S-23, ADR-0106) son inevadibles en el pre-commit: gitleaks, auditoría de dependencias, coverage con umbral, commitlint y los validadores del estándar.

</details>

<details>
<summary><strong>Proponer un cambio al estándar</strong> · el camino de vuelta al núcleo</summary>

<br/>

Lo que este repositorio no puede decidir por su cuenta —una regla, un validador, una plantilla, un ADR de núcleo— se propone en [`organizacion_arch`](https://github.com/organizacion-peru/organizacion_arch) por PR. El estándar baja versionado en el plugin; nunca se parchea en local.

El detalle del flujo, con roles y categorías de cambio, está en [CONTRIBUTING.md](./CONTRIBUTING.md), sección «Contribuir al núcleo».

</details>

---

## Preguntas y respuestas

<details>
<summary><strong>¿Dónde va cada cosa en este repositorio?</strong></summary>

<br/>

```text
src/                 raíz de fuente (ADR-0107) — todo el código bajo src/
  apps/sil-web/      anfitrión web que compone la suite y monta cada sistema (D-026)
  apps/mdm-api/      API .NET de MDM (Clean Architecture)
  libs/suite-*       cabecera, contratos, shell y mock de la suite
  libs/mdm-*         interfaz, contratos y mock de MDM
  libs/ui-*          tokens y componentes de diseño compartidos
scripts/             verify-local.sh: la puerta local de build y pruebas
docs/                artefactos SDLC por fase; dentro, suite/ (toda la suite) y MDM/ (el sistema)
reference/           corpus propio (ADRs locales, propuestas al núcleo, vistas)
DECISIONS.md  GAPS.md  MADUREZ.md  CLAUDE.md  CONTRIBUTING.md  AGENTS.md
```

Cada sistema se añade con sus propias `apps/` y `libs/` bajo `src/`, prefijadas con su sigla.

</details>

<details>
<summary><strong>¿Por qué no hay <code>.harness/</code> aquí?</strong></summary>

<br/>

Porque el satélite **consume** el estándar, no lo aloja (S-16). Reglas, scripts y subagentes llegan por el plugin `organizacion-core`, así que todos los satélites ejecutan exactamente la misma versión y esa versión es su identidad ([ADR-0062](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0062-estandar-distribuido-como-plugin-versionado.es.md)). Un hook `PreToolUse` deniega la escritura en `.harness/` y el CI la rechaza.

</details>

<details>
<summary><strong>¿Cómo actualizo el estándar a una versión nueva?</strong></summary>

<br/>

```bash
claude plugin update organizacion-core@organizacion
# La copia instalada la declara el cliente en installed_plugins.json: se lee
# de ahí, no del número mayor del caché, que nunca se recoge (ADR-0169 §2.6).
ORG_CORE=$(node -e '
  const { resolve } = require("path");
  const registro = process.env.HOME + "/.claude/plugins/installed_plugins.json";
  let entradas = [];
  try { entradas = require(registro).plugins?.["organizacion-core@organizacion"] ?? []; } catch {}
  const aqui = process.cwd();
  const entrada = entradas.find((e) => e.projectPath && resolve(e.projectPath) === aqui)
    ?? entradas.find((e) => e.scope === "user")
    ?? entradas[0];
  if (!entrada?.installPath) {
    console.error("organizacion-core no está instalado; ejecuta: claude plugin enable organizacion-core@organizacion");
    process.exit(1);
  }
  console.log(entrada.installPath);
')
node "$ORG_CORE/scripts/validate-estructura-satelite.mjs"
```

Si la versión nueva añade reglas, el triaje correspondiente se registra en [DECISIONS.md](./DECISIONS.md) con su operación `Adopt` / `Extend` / `Override` / `N/A`.

</details>

<details>
<summary><strong>El pre-commit me bloqueó. ¿Qué hago?</strong></summary>

<br/>

Léelo: los validadores nombran el archivo y la regla. No se saltan con `--no-verify` — un gate evadido es un gate roto, y el CI lo vuelve a encontrar. Si crees que el validador se equivoca, eso **es** un hallazgo: regístralo en [GAPS.md](./GAPS.md) y propón el arreglo en `organizacion_arch`.

</details>

<details>
<summary><strong>Encontré algo que no puedo arreglar ahora. ¿Dónde lo registro?</strong></summary>

<br/>

En [GAPS.md](./GAPS.md), con su dimensión de madurez, criticidad y complejidad (SD-07). Con Claude Code: `/organizacion-core:organizacion-gap`. La evidencia precede a la afirmación (SD-05): si no puedes enlazar la prueba, el hallazgo se registra como pendiente en vez de darse por resuelto.

</details>

<details>
<summary><strong>Necesito una decisión técnica que no tiene ADR. ¿La decido aquí?</strong></summary>

<br/>

No. Toda decisión técnica referencia un ADR **aceptado** de `organizacion_arch`; si no existe, se crea allí primero (S-06). Lo que sí vive aquí son los ADR **locales** (`ADR-<SIGLA>-NNN`, hoy `ADR-MDM-NNN`): decisiones propias de cada sistema que no alteran el estándar.

</details>

---

<div align="center">

**© Organización S.A.** · RUC 20100412447 · Operador Logístico Aduanero desde 1978<br/>
Estándar: [Organización Arch](https://github.com/organizacion-peru/organizacion_arch) · Plugin: `organizacion-core`

</div>
