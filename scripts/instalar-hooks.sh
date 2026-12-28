#!/usr/bin/env bash
# Instala los hooks versionados de organizacion-mdm (G-684): apunta core.hooksPath del clon a .husky/
# (el mismo directorio que fija el install-hooks.mjs del estándar), así que el hook que corre es siempre
# el del repositorio, sin copias que envejezcan.
# Uso: bash scripts/instalar-hooks.sh        Deshacer: git config --unset core.hooksPath
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
chmod +x .husky/*
git config core.hooksPath .husky
echo "core.hooksPath = $(git config core.hooksPath): el pre-push ejecuta .husky/pre-push."
command -v gitleaks >/dev/null || echo "Aviso: falta gitleaks (brew install gitleaks); el pre-push fallará sin él." >&2
