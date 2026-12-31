#!/usr/bin/env bash
# Corre las puertas de `scripts/verify-local.sh prepush` sobre un COMMIT, no sobre la carpeta de trabajo (G-684).
#
# Uso:
#   scripts/verificar-commit.sh [commit]                      # siempre ejecuta todo (por defecto, HEAD)
#   scripts/verificar-commit.sh --omitir-aprobado <commit>    # lo que corre .husky/pre-push
#
# Extrae el commit en un worktree aparte: los cambios sin commit no falsean el resultado y compilar no pisa los
# binarios de un mdm-api que esté corriendo desde este checkout. El worktree se conserva entre ejecuciones para no
# reinstalar ni recompilar todo; para borrarlo: git worktree remove --force ../.satelite_mdm-prepush
# Va junto a este repositorio porque src/NuGet.Config lee los paquetes Doukast.* de ../../satelite_ssm.
#
# Requisitos: los de verify-local.sh y Docker en marcha.
set -uo pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_PREFIX
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

OMITIR=0
[ "${1:-}" = --omitir-aprobado ] && { OMITIR=1; shift; }
SHA="$(git -C "$ROOT" rev-parse --verify --quiet "${1:-HEAD}^{commit}")" \
  || { echo "✘ «${1:-HEAD}» no es un commit." >&2; exit 2; }
ARBOL="$(git -C "$ROOT" rev-parse "$SHA^{tree}")"

ESTADO="$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd)/verificacion-local"
LOGS="$ESTADO/logs"
APROBADOS="$ESTADO/aprobados"
COPIA="${MDM_VERIFICACION_DIR:-$(dirname "$ROOT")/.satelite_mdm-prepush}"
mkdir -p "$LOGS"

# El mismo contenido ya aprobado no se repite al empujarlo de nuevo (otra rama, otro remoto).
if [ "$OMITIR" = 1 ] && grep -qx "$ARBOL" "$APROBADOS" 2>/dev/null; then
  echo "✔ ${SHA:0:9}: este mismo contenido ya pasó la verificación local."
  exit 0
fi

# Una sola verificación a la vez: comparten el worktree.
CERROJO="$ESTADO/en-curso"
if ! mkdir "$CERROJO" 2>/dev/null; then
  otro="$(cat "$CERROJO/pid" 2>/dev/null || true)"
  if [ -n "$otro" ] && kill -0 "$otro" 2>/dev/null; then
    echo "✘ Ya hay una verificación en curso (proceso $otro). Espera a que termine." >&2; exit 1
  fi
  rm -rf "$CERROJO"; mkdir "$CERROJO" || exit 1
fi
echo $$ > "$CERROJO/pid"

matar_arbol() { # las puertas lanzan hijos (nx, dotnet): se paran todos
  local hijo
  for hijo in $(pgrep -P "$1" 2>/dev/null); do matar_arbol "$hijo"; done
  kill "$1" 2>/dev/null
}
# Lo que graba `tests-dotnet` y compara `contraste` (D-094).
MDM_GRABAR_TRAFICO="$(mktemp -d)"; export MDM_GRABAR_TRAFICO
trap 'rm -rf "$CERROJO" "$MDM_GRABAR_TRAFICO"' EXIT
trap 'for p in $(jobs -p); do matar_arbol "$p"; done; echo "✘ Verificación interrumpida." >&2; exit 130' INT TERM

# Sin Docker las pruebas con contenedor se SALTAN y cuentan para el suelo: sería un verde falso.
docker info >/dev/null 2>&1 || { echo "✘ Docker no está en marcha: las pruebas de integración lo necesitan." >&2; exit 1; }

echo "▶ 9.b verificando ${SHA:0:9} en $COPIA"
git -C "$ROOT" worktree prune
if [ -e "$COPIA/.git" ]; then
  git -C "$COPIA" checkout --quiet --detach --force "$SHA" && git -C "$COPIA" clean -fdq
else
  git -C "$ROOT" worktree add --quiet --detach "$COPIA" "$SHA"
fi || { echo "✘ No se pudo preparar $COPIA." >&2; exit 1; }
cd "$COPIA" || exit 1

# Sin caché de Nx: un acierto podría dejar en dist/ el build de otro commit.
export NX_DAEMON=false NX_SKIP_NX_CACHE=true DOTNET_CLI_TELEMETRY_OPTOUT=1 MSBUILDDISABLENODEREUSE=1
# Vitest lanza por defecto casi un proceso por núcleo, y Nx corre tres suites a la vez junto a las pruebas .NET: sin
# este tope, la máquina se satura y las pruebas de pantalla agotan sus tiempos de espera sin que falle el código.
export VITEST_MAX_WORKERS="${VITEST_MAX_WORKERS:-3}"

puerta() { # puerta <modo de verify-local.sh>: su salida va a un registro; aquí solo el resultado
  local modo="$1" log="$LOGS/$1.log" inicio=$SECONDS
  if bash scripts/verify-local.sh "$modo" >"$log" 2>&1 </dev/null; then
    printf '  \033[32m✔\033[0m %s (%s s)\n' "$modo" $((SECONDS - inicio))
  else
    printf '  \033[31m✘ %s\033[0m. Final de %s:\n%s\n' "$modo" "$log" "$(tail -40 "$log" | sed 's/^/      /')"
    return 1
  fi
}

# Primero lo rápido; después, .NET y frontend a la vez. Dentro de cada una, el orden importa: el build antes que las pruebas .NET,
# y el grafo de Nx antes que ESLint, que sin él no comprueba los límites entre módulos.
cadena_previa()   { puerta secrets && puerta solucion && puerta deps; }
cadena_dotnet()   { puerta build && puerta tests-dotnet && puerta coverage; }
cadena_frontend() { puerta openapi && ( cd src && node_modules/.bin/nx show projects ) >/dev/null && puerta node; }

cadena_previa || { echo "✘ Verificación local con fallos: ${SHA:0:9} no se aprueba." >&2; exit 1; }
cadena_dotnet & dotnet=$!
cadena_frontend & frontend=$!
fallos=0
wait "$dotnet" || fallos=1
wait "$frontend" || fallos=1
# Al final: necesita la grabación de una cadena y las dependencias de Node de la otra.
[ "$fallos" -ne 0 ] || puerta contraste || fallos=1
if [ "$fallos" -ne 0 ]; then
  printf '\n\033[31m✘ Verificación local con fallos: %s no se aprueba.\033[0m\n' "${SHA:0:9}"; exit 1
fi

echo "$ARBOL" >> "$APROBADOS"
printf '\n\033[32m✔ %s pasó la verificación local en %d min %d s.\033[0m\n' "${SHA:0:9}" $((SECONDS / 60)) $((SECONDS % 60))
