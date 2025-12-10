#!/bin/bash

# Script de Migração Simples
# Telegram to WhatsApp Bridge
# Use este script DENTRO da pasta clonada para configurá-la como nova instância

set -e

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Funções
log_success() { echo -e "${GREEN}✅ $1${NC}"; }
log_warning() { echo -e "${YELLOW}⚠️  $1${NC}"; }
log_error() { echo -e "${RED}❌ $1${NC}"; }
log_info() { echo -e "${BLUE}ℹ️  $1${NC}"; }
log_step() { echo -e "${CYAN}🔹 $1${NC}"; }

# Banner
clear
echo -e "${BLUE}"
echo "╔═══════════════════════════════════════════════════════════╗"
echo "║                                                           ║"
echo "║     Telegram to WhatsApp Bridge - Script de Migração     ║"
echo "║                                                           ║"
echo "║     Transforme esta cópia em uma nova instância!         ║"
echo "║                                                           ║"
echo "╚═══════════════════════════════════════════════════════════╝"
echo -e "${NC}"
echo ""

# Verificar se está no diretório correto
if [ ! -f "package.json" ]; then
    log_error "package.json não encontrado!"
    echo "Execute este script dentro da pasta do projeto clonado."
    exit 1
fi

if [ ! -f "ecosystem.config.js" ]; then
    log_error "ecosystem.config.js não encontrado!"
    exit 1
fi

log_warning "ATENÇÃO: Este script irá:"
echo "  • Remover TODAS as sessões antigas (WhatsApp e Telegram)"
echo "  • Limpar o banco de dados"
echo "  • Reconfigurar portas e nomes"
echo "  • Preparar para uma nova instância"
echo ""
read -p "Deseja continuar? (s/N): " confirm
if [[ ! "$confirm" =~ ^[SsYy]$ ]]; then
    log_info "Operação cancelada."
    exit 0
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ETAPA 1: Limpeza de Dados Antigos"
echo "════════════════════════════════════════════════════════════"
echo ""

log_step "Removendo sessões antigas do WhatsApp..."
if [ -d "data/baileys_auth" ]; then
    rm -rf data/baileys_auth/*
    log_success "Sessão do WhatsApp removida"
else
    mkdir -p data/baileys_auth
    log_info "Diretório baileys_auth criado"
fi

log_step "Removendo sessões antigas do Telegram..."
if [ -d "data/telegram_session" ]; then
    rm -rf data/telegram_session/*
    log_success "Sessão do Telegram removida"
else
    mkdir -p data/telegram_session
    log_info "Diretório telegram_session criado"
fi

log_step "Removendo banco de dados antigo..."
if [ -f "data/database.db" ]; then
    rm -f data/database.db
    log_success "Banco de dados removido"
else
    log_info "Banco de dados não encontrado"
fi

log_step "Criando diretórios necessários..."
mkdir -p data/temp
mkdir -p logs
log_success "Diretórios criados"

log_step "Limpando logs antigos..."
rm -f logs/*.log
log_success "Logs limpos"

echo ""
log_success "Limpeza concluída!"

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ETAPA 2: Configuração de Porta"
echo "════════════════════════════════════════════════════════════"
echo ""

# Função para testar porta
test_port() {
    local port=$1
    if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null 2>&1 ; then
        return 1  # Porta em uso
    else
        return 0  # Porta livre
    fi
}

# Sugerir portas livres
log_info "Testando portas disponíveis..."
FREE_PORTS=()
for port in {3010..3020}; do
    if test_port $port; then
        FREE_PORTS+=($port)
    fi
done

if [ ${#FREE_PORTS[@]} -gt 0 ]; then
    echo ""
    log_success "Portas livres encontradas: ${FREE_PORTS[*]}"
    echo ""
    echo "Você pode escolher uma destas portas ou digitar outra."
else
    log_warning "Nenhuma porta livre encontrada no range 3010-3020"
fi

echo ""
while true; do
    read -p "Digite a porta para esta instância (ex: 3011): " NEW_PORT
    
    if ! [[ "$NEW_PORT" =~ ^[0-9]+$ ]]; then
        log_error "Por favor, digite apenas números."
        continue
    fi
    
    if [ "$NEW_PORT" -lt 1024 ]; then
        log_error "Portas abaixo de 1024 requerem privilégios root. Use portas acima de 1024."
        continue
    fi
    
    if [ "$NEW_PORT" -gt 65535 ]; then
        log_error "Porta inválida. Use portas entre 1024 e 65535."
        continue
    fi
    
    if test_port $NEW_PORT; then
        log_success "Porta $NEW_PORT está livre!"
        break
    else
        log_warning "Porta $NEW_PORT já está em uso."
        read -p "Deseja usar mesmo assim? (s/N): " force_port
        if [[ "$force_port" =~ ^[SsYy]$ ]]; then
            log_warning "OK, usando porta $NEW_PORT (pode causar conflitos)"
            break
        fi
    fi
done

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ETAPA 3: Configuração de Nome"
echo "════════════════════════════════════════════════════════════"
echo ""

log_info "O nome da instância será usado no PM2 e nos logs."
echo "Exemplos: user2, maria, joao, empresa-abc"
echo ""

while true; do
    read -p "Digite o nome para esta instância: " INSTANCE_NAME
    
    if [ -z "$INSTANCE_NAME" ]; then
        log_error "Nome não pode ser vazio."
        continue
    fi
    
    # Remove espaços e caracteres especiais
    INSTANCE_NAME=$(echo "$INSTANCE_NAME" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]//g')
    
    if [ -z "$INSTANCE_NAME" ]; then
        log_error "Nome inválido. Use apenas letras, números e hífen."
        continue
    fi
    
    # Verifica se já existe no PM2
    if pm2 list | grep -q "$INSTANCE_NAME"; then
        log_warning "Já existe uma instância com o nome '$INSTANCE_NAME' no PM2."
        read -p "Deseja usar mesmo assim? (s/N): " force_name
        if [[ "$force_name" =~ ^[SsYy]$ ]]; then
            break
        fi
    else
        break
    fi
done

log_success "Nome da instância: $INSTANCE_NAME"

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ETAPA 4: Configuração do Telegram"
echo "════════════════════════════════════════════════════════════"
echo ""

log_info "Você precisa das credenciais da API do Telegram."
log_info "Se não tiver, acesse: https://my.telegram.org"
echo ""

read -p "Telegram API ID: " TELEGRAM_API_ID
read -p "Telegram API Hash: " TELEGRAM_API_HASH
read -p "Telegram Phone (com DDI, ex: +5585999999999): " TELEGRAM_PHONE

if [ -z "$TELEGRAM_API_ID" ] || [ -z "$TELEGRAM_API_HASH" ] || [ -z "$TELEGRAM_PHONE" ]; then
    log_error "Todos os campos são obrigatórios!"
    exit 1
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ETAPA 5: Aplicando Configurações"
echo "════════════════════════════════════════════════════════════"
echo ""

# Criar .env
log_step "Criando arquivo .env..."
cat > .env << EOF
# Configuração do Servidor
PORT=$NEW_PORT

# Telegram API (obtenha em https://my.telegram.org)
TELEGRAM_API_ID=$TELEGRAM_API_ID
TELEGRAM_API_HASH=$TELEGRAM_API_HASH
TELEGRAM_PHONE=$TELEGRAM_PHONE
EOF
log_success "Arquivo .env criado"

# Atualizar ecosystem.config.js
log_step "Atualizando ecosystem.config.js..."

# Criar backup do original
cp ecosystem.config.js ecosystem.config.js.backup

# Substituir configurações
sed -i "s/name: '[^']*'/name: '$INSTANCE_NAME'/g" ecosystem.config.js
sed -i "s/PORT: [0-9]*/PORT: $NEW_PORT/g" ecosystem.config.js
sed -i "s/error_file: '[^']*'/error_file: '.\/logs\/error-$INSTANCE_NAME.log'/g" ecosystem.config.js
sed -i "s/out_file: '[^']*'/out_file: '.\/logs\/out-$INSTANCE_NAME.log'/g" ecosystem.config.js
sed -i "s/log_file: '[^']*'/log_file: '.\/logs\/combined-$INSTANCE_NAME.log'/g" ecosystem.config.js

log_success "ecosystem.config.js atualizado"

# Reinstalar dependências
log_step "Reinstalando dependências..."
if [ -d "node_modules" ]; then
    log_info "Removendo node_modules antigo..."
    rm -rf node_modules
fi
npm install --silent
log_success "Dependências instaladas"

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ✅ MIGRAÇÃO CONCLUÍDA COM SUCESSO!"
echo "════════════════════════════════════════════════════════════"
echo ""

log_success "Configuração completa!"
echo ""
echo -e "${GREEN}📋 RESUMO DA CONFIGURAÇÃO:${NC}"
echo "  • Nome da instância: $INSTANCE_NAME"
echo "  • Porta: $NEW_PORT"
echo "  • Telegram: $TELEGRAM_PHONE"
echo ""
echo -e "${CYAN}🚀 PRÓXIMOS PASSOS:${NC}"
echo ""
echo "1️⃣  Iniciar a instância:"
echo "    ${YELLOW}pm2 start ecosystem.config.js${NC}"
echo ""
echo "2️⃣  Verificar se iniciou:"
echo "    ${YELLOW}pm2 list${NC}"
echo ""
echo "3️⃣  Ver logs:"
echo "    ${YELLOW}pm2 logs $INSTANCE_NAME${NC}"
echo ""
echo "4️⃣  Acessar o painel:"
echo "    ${YELLOW}http://seu-servidor:$NEW_PORT${NC}"
echo ""
echo "5️⃣  Conectar Telegram e WhatsApp:"
echo "    • No primeiro acesso, o Telegram pedirá o código de verificação"
echo "    • No painel web, escaneie o QR Code do WhatsApp"
echo ""
echo "6️⃣  Salvar configuração do PM2:"
echo "    ${YELLOW}pm2 save${NC}"
echo ""
echo -e "${BLUE}═══════════════════════════════════════════════════════════${NC}"
echo ""

# Perguntar se quer iniciar agora
read -p "Deseja iniciar a instância agora? (S/n): " start_now
if [[ ! "$start_now" =~ ^[Nn]$ ]]; then
    echo ""
    log_step "Iniciando instância com PM2..."
    pm2 start ecosystem.config.js
    
    echo ""
    log_success "Instância iniciada!"
    
    sleep 2
    
    echo ""
    log_step "Status da instância:"
    pm2 list | grep "$INSTANCE_NAME" || pm2 list
    
    echo ""
    log_info "Acompanhe os logs com:"
    echo "  pm2 logs $INSTANCE_NAME"
    
    echo ""
    log_info "Acesse o painel em:"
    echo "  http://seu-servidor:$NEW_PORT"
    
    echo ""
    read -p "Deseja ver os logs agora? (s/N): " show_logs
    if [[ "$show_logs" =~ ^[SsYy]$ ]]; then
        pm2 logs $INSTANCE_NAME
    fi
else
    log_info "OK! Inicie manualmente quando quiser com:"
    echo "  pm2 start ecosystem.config.js"
fi

echo ""
log_success "Script de migração finalizado!"
echo ""
