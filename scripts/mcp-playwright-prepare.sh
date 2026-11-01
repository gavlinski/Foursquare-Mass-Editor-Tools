#!/bin/bash
###############################################################################
# mcp-playwright-prepare.sh
# Prepara cache persistente do Playwright MCP (Chromium + diretórios de artefato)
###############################################################################

set -e

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

cd /var/www/html

ARTIFACTS_DIR="/var/www/html/debug/mcp-artifacts"

mkdir -p /var/www/html/data/mcp/playwright/browsers "$ARTIFACTS_DIR"
chmod 700 /var/www/html/data/mcp/playwright || true
chmod 775 /var/www/html/data/mcp/playwright/browsers "$ARTIFACTS_DIR" || true

export PLAYWRIGHT_BROWSERS_PATH="/var/www/html/data/mcp/playwright/browsers"

echo -e "${CYAN}🎭 Playwright MCP prepare${NC}"
echo -e "${CYAN}   Cache path: $PLAYWRIGHT_BROWSERS_PATH${NC}"

echo -e "${YELLOW}⬇️  Verificando Chromium compatível com o Playwright MCP...${NC}"
# Instala o browser exigido pela mesma versão do servidor MCP configurada em .mcp.json.
if npx --yes @playwright/mcp@0.0.84 install-browser chromium; then
    echo -e "${GREEN}✅ Chromium instalado com sucesso${NC}"
else
    echo -e "${RED}❌ Falha na instalação do Chromium${NC}"
    exit 1
fi
