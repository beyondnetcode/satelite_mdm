# organizacion-mdm

<div align="center">

![Organización](https://img.shields.io/badge/Organización_Arch-003c6b?style=for-the-badge)
![Perfil](https://img.shields.io/badge/Perfil-single--product-8e44ad?style=for-the-badge)
![Producto](https://img.shields.io/badge/Producto-MDM-003c6b?style=for-the-badge)
![Estado](https://img.shields.io/badge/Estado-Activo-256c27?style=for-the-badge)
![Satélite](https://img.shields.io/badge/Sat%C3%A9lite-S--16-042139?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-informational?style=for-the-badge)

<br/>

**MDM — Datos Maestros de la suite Organización**<br/>
Satélite de [`organizacion_arch`](https://github.com/organizacion-peru/organizacion_arch): consume el estándar corporativo, versionado, desde el plugin `organizacion-core`. No lo copia.

> _Operador Logístico Aduanero desde 1978_

</div>

**MDM** es el sistema de registro de **quién es quién** en la suite —organizaciones y partes con sus roles, establecimientos y relaciones, alineadas con el ERP— y de **dónde opera** cada una —la geografía de la suite—. Es un sistema **100 % autónomo**: corre con su propio anfitrión web y su propio acceso, sin la Shell de la suite ([D-051](./DECISIONS.md#decisiones-locales)). Además exporta un adaptador del contrato de la suite para montarse dentro de la [Shell (SSM)](https://github.com/beyondnetcode/satelite_ssm) cuando esta lo integre.

| Identidad | |
| :--- | :--- |
| Tipo de repositorio (ADR-0069) | `producto` |
| Perfil | `single-product` |
| Producto / Sistema | **MDM** — Datos Maestros (sigla `Ratificada`, `Supporting`) |
| Raíz de fuente (ADR-0107) | `src/` (monorepo Nx: .NET 10 y Node.js 24) |
| Shell de la suite | [`satelite_ssm`](https://github.com/beyondnetcode/satelite_ssm) (repositorio aparte) |
| Owner | aarroyo (Organización S.A.) |

## Componentes

| Componente | Qué es | Código |
| :--- | :--- | :--- |
| Anfitrión de MDM | SPA autónoma: acceso mock propio, sesión y montaje de MDM en `/mdm/*` | `src/apps/mdm-web` |
| Interfaz de MDM | Organizaciones, tipos de rol y geografía; adaptador `mdmModule` del contrato de la suite | `src/libs/mdm-app` |
| Contratos y mock | Tipos del gateway de MDM y almacén de prueba | `src/libs/mdm-contracts`, `src/libs/mdm-mock` |
| API de MDM | Backend .NET (Clean Architecture): organizaciones y sedes, y el núcleo del socio de negocio (`Party`) | `src/apps/mdm-api` |
| Contrato, marco y diseño | Copias de `suite-contracts`, `suite-header`, `suite-http`, `suite-zip`, `suite-locale`, `ui-suite` y `ui-tokens`, sincronizadas desde el frontend SCM de origen ([D-052](./DECISIONS.md#decisiones-locales), [G-648](./GAPS.md)) | `src/libs/suite-*`, `src/libs/ui-*` |

```bash
npm --prefix src ci
npm --prefix src run dev:mdm-web   # http://127.0.0.1:4200 — usuario de prueba: rosa.medina
```

---

## Flujo SDLC

Abre la fase en la que trabajas. Cada una declara su **meta**, sus documentos y sus **hubs** (índices de área).

> **Numeración canon `organizacion_arch`:** las fases van de **1 a 5** (Mapeo SDLC–Artefactos). **No existe «Fase 0».**

<details>
<summary><strong>Fase 1 — Concepción y Descubrimiento</strong> · producto y requisitos</summary>

<br/>

> **Meta:** fijar el _qué_ y el _para quién_ de MDM.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 1](./docs/01-concepcion/README.md) | PRDs con su alcance, historias y backlog; diagramas conceptuales | Hub |
| [PRD-MDM-001 — Maestro de organizaciones y partes](./docs/01-concepcion/prd-mdm-001.es.md) | Referencia de negocio de MDM: organizaciones, roles, establecimientos, relaciones, referencias al ERP y tipos de rol | PRD |
| [PRD-MDM-002 — Geografía de la suite](./docs/01-concepcion/prd-mdm-002.es.md) | Países, niveles administrativos con ubigeo, lugares UN/LOCODE, códigos postales y coordenadas por etapas | PRD |

</details>

<details>
<summary><strong>Fase 2 — Diseño y Arquitectura</strong> · el cómo estructural</summary>

<br/>

> **Meta:** fijar el _cómo_ estructural, trazado a decisiones (ADRs).

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 2](./docs/02-diseno/README.md) | Cómo MDM adopta o especializa la línea base, agrupado por PRD | Hub |
| [MDM — Datos Maestros](./docs/02-diseno/hub-mdm.es.md) | Hub de área de MDM: modelo Party, geografía, decisiones, propuestas de ADR, código y gaps | Hub |
| [Cuestionario para TI sobre el ERP (MDM)](./docs/02-diseno/cuestionario-erp-estructura-organizativa-mdm.es.md) | **Pendiente de revisión:** qué ERP es, su estructura organizativa y sus interfaces; sin enviar | Cuestionario |
| [Vista de contexto de la suite](./reference/architecture/vista-referencia-suite-scm-contexto.svg) | Contexto de la suite SCM en SVG | Vista |

</details>

<details>
<summary><strong>Fase 3 — Construcción</strong> · código gobernado</summary>

<br/>

> **Meta:** materializar el diseño en código gobernado.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| Código (`src/`) | Runtime de MDM, bajo la raíz de fuente | Código |
| [Hub de Fase 3](./docs/03-construccion/README.md) | Especificaciones técnicas y contratos | Hub |
| [Especificación técnica de organización y sede (MDM)](./docs/03-construccion/especificacion-tecnica-organizacion-sede-mdm-001.es.md) | Histórico: diseño del CRUD de Tenant y Branch (D-031), retirado de `mdm-api` por D-095 | Especificación |
| [Contrato de la API de organización y sede (MDM)](./docs/03-construccion/contrato-api-organizacion-sede-mdm-001.es.md) | Histórico: endpoints de Tenant y Branch, retirados de `mdm-api` por D-095 | Contrato |
| [Contrato de la API de Party (MDM)](./docs/03-construccion/contrato-api-party-mdm-002.es.md) | Partes, roles, establecimientos y catálogos | Contrato |
| [Contrato de la API de geografía (MDM)](./docs/03-construccion/contrato-api-geografia-mdm-003.es.md) | Países, divisiones, lugares y esquemas de códigos | Contrato |

</details>

<details>
<summary><strong>Fase 4 — Validación y QA</strong> · la promesa se comprueba</summary>

<br/>

> **Meta:** comprobar que MDM cumple lo prometido.

| Documento | Descripción | Tipo |
| :--- | :--- | :--- |
| [Hub de Fase 4](./docs/04-validacion/README.md) | Confiabilidad, pruebas y spikes | Hub |
| [Informe del spike de microfrontends (ADR-0246)](https://github.com/beyondnetcode/satelite_ssm/blob/main/docs/04-validacion/informe-spike-mfe-adr-0246.es.md) | Composición de la suite con Module Federation: criterios y resultado | Informe |

</details>

<details>
<summary><strong>Fase 5 — Entrega y Operaciones</strong> · lo que ya corre</summary>

<br/>

> **Meta:** operar MDM y sostener su superficie de integración.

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

2. **Activa el hook** (una vez por clon; git no lo activa solo, por diseño). Cada `git push` busca secretos y corre la pipeline local sobre el commit que subes; necesita `gitleaks` y Docker en marcha:

   ```bash
   bash scripts/instalar-hooks.sh
   ```

   Para validar la gobernanza (paso 3), **localiza la versión instalada** del estándar:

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
   npm --prefix src run dev:mdm-web   # MDM autónomo en http://127.0.0.1:4200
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
  apps/mdm-web/      anfitrión autónomo de MDM: acceso y sesión propios (D-051)
  apps/mdm-api/      API .NET de MDM (Clean Architecture)
  libs/mdm-*         interfaz, contratos y mock de MDM
  libs/suite-*       copia del contrato y del marco común de la suite (G-648)
  libs/ui-*          copia de los tokens y componentes de diseño (G-648)
scripts/             verify-local.sh: la puerta local de build y pruebas; verificar-commit.sh: la corre sobre un commit (pre-push); instalar-hooks.sh: activa el hook; borde-demo.mjs: solo en desarrollo, entrega las conexiones (D-073)
docs/                artefactos SDLC por fase
reference/           corpus propio (ADRs locales, propuestas al núcleo, vistas)
DECISIONS.md  GAPS.md  MADUREZ.md  CLAUDE.md  CONTRIBUTING.md  AGENTS.md
```

Las librerías de MDM llevan el prefijo `mdm-`; las `suite-*` y `ui-*` son copias del satélite de la Shell.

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

No. Toda decisión técnica referencia un ADR **aceptado** de `organizacion_arch`; si no existe, se crea allí primero (S-06). Lo que sí vive aquí son los ADR **locales** (`ADR-MDM-NNN`): decisiones propias de MDM que no alteran el estándar.

</details>

---

<div align="center">

**© Organización S.A.** · RUC 20100412447 · Operador Logístico Aduanero desde 1978<br/>
Estándar: [Organización Arch](https://github.com/organizacion-peru/organizacion_arch) · Plugin: `organizacion-core`

</div>
