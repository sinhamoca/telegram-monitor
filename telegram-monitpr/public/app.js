// Estado global
let telegramChats = [];
let whatsappGroups = [];
let mappings = [];
let isMonitoring = false;

// API Helper
async function api(endpoint, options = {}) {
    try {
        const response = await fetch(`/api${endpoint}`, {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            },
            ...options
        });
        return await response.json();
    } catch (error) {
        console.error('API Error:', error);
        alert('Erro ao comunicar com o servidor!');
        return { success: false, error: error.message };
    }
}

// Atualizar status
async function updateStatus() {
    const data = await api('/status');
    
    if (data.success) {
        // Status Telegram
        const telegramStatus = document.getElementById('telegram-status');
        if (data.telegram.connected) {
            telegramStatus.textContent = 'Conectado';
            telegramStatus.className = 'status-value online';
        } else {
            telegramStatus.textContent = 'Desconectado';
            telegramStatus.className = 'status-value offline';
        }

        // Status WhatsApp
        const whatsappStatus = document.getElementById('whatsapp-status');
        if (data.whatsapp.success) {
            whatsappStatus.textContent = 'Conectado';
            whatsappStatus.className = 'status-value online';
        } else {
            whatsappStatus.textContent = 'Desconectado';
            whatsappStatus.className = 'status-value offline';
        }

        // Status Fila
        const queueStatus = document.getElementById('queue-status');
        queueStatus.textContent = `${data.queue.queueLength} mensagens`;

        // Status Monitoramento
        isMonitoring = data.telegram.monitoring.isMonitoring;
        updateMonitoringButton();
    }
}

// Atualizar botão de monitoramento
function updateMonitoringButton() {
    const btn = document.getElementById('toggle-monitoring');
    if (isMonitoring) {
        btn.textContent = '⏸️ Pausar Monitoramento';
        btn.className = 'btn btn-danger';
    } else {
        btn.textContent = '▶️ Iniciar Monitoramento';
        btn.className = 'btn btn-success';
    }
}

// Carregar estatísticas
async function loadStats() {
    const data = await api('/stats');
    
    if (data.success) {
        document.getElementById('stat-mappings').textContent = data.stats.activeMappings;
        document.getElementById('stat-messages').textContent = data.stats.messagesToday;
        document.getElementById('stat-success').textContent = `${data.stats.successRate}%`;
    }
}

// Carregar chats do Telegram
async function loadTelegramChats() {
    const select = document.getElementById('telegram-source');
    const filterSelect = document.getElementById('telegram-filter');
    const filter = filterSelect.value;
    
    select.innerHTML = '<option value="">Carregando...</option>';
    
    const data = await api(`/telegram/chats?filter=${filter}&limit=100`);
    
    if (data.success) {
        telegramChats = data.chats;
        select.innerHTML = '<option value="">Selecione uma origem...</option>';
        
        if (telegramChats.length === 0) {
            select.innerHTML = '<option value="">Nenhum chat encontrado neste filtro</option>';
            alert(`⚠️ Nenhum chat encontrado no filtro "${getFilterName(filter)}"`);
            return;
        }
        
        // Adiciona todos os chats sem agrupar (já vem filtrado do backend)
        telegramChats.forEach(chat => {
            const option = document.createElement('option');
            option.value = JSON.stringify(chat);
            
            // Adiciona emoji baseado no tipo
            let emoji = '👤';
            if (chat.type === 'channel') emoji = '📢';
            else if (chat.type === 'group' || chat.type === 'supergroup') emoji = '👥';
            
            option.textContent = `${emoji} ${chat.name}`;
            select.appendChild(option);
        });
        
        alert(`✅ ${telegramChats.length} ${getFilterName(filter)} carregado(s)!`);
    } else {
        select.innerHTML = '<option value="">Erro ao carregar</option>';
        alert('Erro ao carregar chats do Telegram!');
    }
}

function getFilterName(filter) {
    const names = {
        'all': 'chats',
        'channels': 'canais',
        'groups': 'grupos',
        'contacts': 'contatos'
    };
    return names[filter] || 'chats';
}

// Carregar grupos do WhatsApp
async function loadWhatsAppGroups() {
    const select = document.getElementById('whatsapp-group');
    select.innerHTML = '<option value="">Carregando...</option>';
    
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 40000); // 40 segundos
        
        const response = await fetch('/api/whatsapp/groups', {
            signal: controller.signal
        });
        
        clearTimeout(timeout);
        const data = await response.json();
        
        if (data.success) {
            whatsappGroups = data.groups;
            select.innerHTML = '<option value="">Selecione um grupo...</option>';
            
            if (whatsappGroups.length === 0) {
                select.innerHTML = '<option value="">Nenhum grupo encontrado</option>';
                alert('⚠️ Nenhum grupo encontrado.\n\nVocê pode:\n1. Usar o campo "Tipo de Destino" → "Número" para enviar para um número\n2. Digitar manualmente o ID do grupo no campo que aparecerá abaixo');
                document.getElementById('manual-group-container').style.display = 'block';
                return;
            }
            
            whatsappGroups.forEach(group => {
                const option = document.createElement('option');
                option.value = JSON.stringify(group);
                option.textContent = group.name;
                select.appendChild(option);
            });
            
            // Adiciona opção para digitar manualmente
            const manualOption = document.createElement('option');
            manualOption.value = 'manual';
            manualOption.textContent = '✍️ Digitar ID manualmente';
            select.appendChild(manualOption);
            
            alert(`✅ ${whatsappGroups.length} grupos carregados!`);
        } else {
            select.innerHTML = '<option value="">Erro ao carregar</option>';
            document.getElementById('manual-group-container').style.display = 'block';
            alert('❌ Não foi possível carregar grupos automaticamente.\n\nVocê pode:\n1. Usar "Número" como tipo de destino\n2. Digitar o ID do grupo manualmente no campo abaixo');
        }
    } catch (error) {
        select.innerHTML = '<option value="">Erro ao carregar</option>';
        document.getElementById('manual-group-container').style.display = 'block';
        
        if (error.name === 'AbortError') {
            alert('⏱️ Timeout ao carregar grupos.\n\nVocê pode:\n1. Usar "Número" como tipo de destino\n2. Digitar o ID do grupo manualmente');
        } else {
            alert('❌ Erro ao carregar grupos.\n\nVocê pode usar "Número" como tipo de destino ou digitar o ID do grupo manualmente.');
        }
        console.error('Erro ao carregar grupos WhatsApp:', error);
    }
}

// Carregar mapeamentos
async function loadMappings() {
    const container = document.getElementById('mappings-list');
    container.innerHTML = '<p class="loading">Carregando...</p>';
    
    const data = await api('/mappings');
    
    if (data.success) {
        mappings = data.mappings;
        
        if (mappings.length === 0) {
            container.innerHTML = '<p class="empty">Nenhum mapeamento criado ainda.</p>';
            return;
        }
        
        container.innerHTML = '';
        
        mappings.forEach(mapping => {
            const item = document.createElement('div');
            item.className = 'mapping-item';
            
            const destType = mapping.whatsapp_destination_type === 'group' ? '👥' : '📱';
            const destName = mapping.whatsapp_destination_name || mapping.whatsapp_destination;
            
            item.innerHTML = `
                <div class="mapping-info">
                    <div class="mapping-source">
                        📲 ${mapping.telegram_chat_name}
                    </div>
                    <div class="mapping-destination">
                        → ${destType} ${destName}
                    </div>
                </div>
                <div class="mapping-actions">
                    <button class="btn btn-danger btn-sm" onclick="deleteMapping(${mapping.id})">
                        🗑️ Remover
                    </button>
                </div>
            `;
            
            container.appendChild(item);
        });
    }
}

// Carregar logs
async function loadLogs() {
    const container = document.getElementById('logs-list');
    container.innerHTML = '<p class="loading">Carregando...</p>';
    
    const data = await api('/logs?limit=20');
    
    if (data.success) {
        if (data.logs.length === 0) {
            container.innerHTML = '<p class="empty">Nenhuma mensagem enviada ainda.</p>';
            return;
        }
        
        container.innerHTML = '';
        
        data.logs.forEach(log => {
            const item = document.createElement('div');
            item.className = `log-item ${log.status === 'failed' ? 'failed' : ''}`;
            
            const date = new Date(log.sent_at);
            const timeStr = date.toLocaleString('pt-BR');
            
            item.innerHTML = `
                <div class="log-time">${timeStr}</div>
                <div class="log-details">
                    ${log.message_type}
                    <span class="log-status ${log.status}">${log.status === 'sent' ? '✅ Enviado' : '❌ Falhou'}</span>
                </div>
            `;
            
            container.appendChild(item);
        });
    }
}

// Criar mapeamento
async function createMapping(event) {
    event.preventDefault();
    
    const telegramSourceValue = document.getElementById('telegram-source').value;
    const destinationType = document.getElementById('destination-type').value;
    
    if (!telegramSourceValue) {
        alert('Selecione uma origem do Telegram!');
        return;
    }
    
    const telegramSource = JSON.parse(telegramSourceValue);
    
    let whatsappDestination = '';
    let whatsappDestinationName = '';
    
    if (destinationType === 'group') {
        const groupValue = document.getElementById('whatsapp-group').value;
        
        if (!groupValue || groupValue === '') {
            alert('Selecione um grupo do WhatsApp ou use "Digitar ID manualmente"!');
            return;
        }
        
        if (groupValue === 'manual') {
            // Usa o campo manual
            whatsappDestination = document.getElementById('manual-group-id').value.trim();
            if (!whatsappDestination) {
                alert('Digite o ID do grupo manualmente!');
                return;
            }
            whatsappDestinationName = whatsappDestination;
        } else {
            // Usa o grupo selecionado
            const group = JSON.parse(groupValue);
            whatsappDestination = group.id;
            whatsappDestinationName = group.name;
        }
    } else {
        whatsappDestination = document.getElementById('whatsapp-number').value.trim();
        if (!whatsappDestination) {
            alert('Digite um número do WhatsApp!');
            return;
        }
        whatsappDestinationName = whatsappDestination;
    }
    
    const payload = {
        telegram_chat_id: telegramSource.id,
        telegram_chat_name: telegramSource.name,
        telegram_chat_type: telegramSource.type,
        whatsapp_destination: whatsappDestination,
        whatsapp_destination_type: destinationType,
        whatsapp_destination_name: whatsappDestinationName
    };
    
    const data = await api('/mappings', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
    
    if (data.success) {
        alert('✅ Mapeamento criado com sucesso!');
        document.getElementById('mapping-form').reset();
        document.getElementById('manual-group-container').style.display = 'none';
        loadMappings();
        loadStats();
    } else {
        alert('❌ Erro ao criar mapeamento: ' + data.error);
    }
}

// Deletar mapeamento
async function deleteMapping(id) {
    if (!confirm('Tem certeza que deseja remover este mapeamento?')) {
        return;
    }
    
    const data = await api(`/mappings/${id}`, {
        method: 'DELETE'
    });
    
    if (data.success) {
        alert('✅ Mapeamento removido!');
        loadMappings();
        loadStats();
    } else {
        alert('❌ Erro ao remover mapeamento: ' + data.error);
    }
}

// Toggle monitoramento
async function toggleMonitoring() {
    const data = await api('/monitoring/toggle', {
        method: 'POST'
    });
    
    if (data.success) {
        isMonitoring = data.monitoring;
        updateMonitoringButton();
        alert(data.message);
    } else {
        alert('Erro ao alterar monitoramento: ' + data.error);
    }
}

// Limpar fila
async function clearQueue() {
    if (!confirm('Tem certeza que deseja limpar a fila de mensagens?')) {
        return;
    }
    
    const data = await api('/queue/clear', {
        method: 'POST'
    });
    
    if (data.success) {
        alert(`✅ ${data.cleared} mensagens removidas da fila!`);
        updateStatus();
    } else {
        alert('Erro ao limpar fila: ' + data.error);
    }
}

// Alternar tipo de destino
function toggleDestinationType() {
    const type = document.getElementById('destination-type').value;
    const groupContainer = document.getElementById('group-select-container');
    const numberContainer = document.getElementById('number-input-container');
    
    if (type === 'group') {
        groupContainer.style.display = 'block';
        numberContainer.style.display = 'none';
    } else {
        groupContainer.style.display = 'none';
        numberContainer.style.display = 'block';
    }
}

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
    // Formulário
    document.getElementById('mapping-form').addEventListener('submit', createMapping);
    document.getElementById('destination-type').addEventListener('change', toggleDestinationType);
    
    // Botões
    document.getElementById('load-telegram').addEventListener('click', loadTelegramChats);
    document.getElementById('load-whatsapp').addEventListener('click', loadWhatsAppGroups);
    document.getElementById('toggle-monitoring').addEventListener('click', toggleMonitoring);
    document.getElementById('refresh-logs').addEventListener('click', loadLogs);
    document.getElementById('clear-queue').addEventListener('click', clearQueue);
    
    // Listener para mostrar campo manual
    document.getElementById('whatsapp-group').addEventListener('change', function() {
        const manualContainer = document.getElementById('manual-group-container');
        if (this.value === 'manual') {
            manualContainer.style.display = 'block';
        } else {
            manualContainer.style.display = 'none';
        }
    });
    
    // Botões de gerenciamento de instância
    document.getElementById('create-instance').addEventListener('click', createWhatsAppInstance);
    document.getElementById('connect-instance').addEventListener('click', connectWhatsAppInstance);
    document.getElementById('restart-instance').addEventListener('click', restartWhatsAppInstance);
    document.getElementById('logout-instance').addEventListener('click', logoutWhatsAppInstance);
    document.getElementById('delete-instance').addEventListener('click', deleteWhatsAppInstance);
    document.getElementById('close-qrcode').addEventListener('click', closeQRCode);
    
    // Carrega dados iniciais
    updateStatus();
    loadStats();
    loadMappings();
    loadLogs();
    
    // Auto-refresh a cada 10 segundos
    setInterval(() => {
        updateStatus();
        loadStats();
    }, 10000);
    
    // Auto-refresh logs a cada 30 segundos
    setInterval(() => {
        loadLogs();
    }, 30000);
});

// Funções de gerenciamento de instância WhatsApp
async function createWhatsAppInstance() {
    if (!confirm('Deseja criar uma nova instância do WhatsApp?')) {
        return;
    }
    
    const data = await api('/whatsapp/instance/create', {
        method: 'POST'
    });
    
    if (data.success) {
        alert('✅ Instância criada com sucesso! Agora clique em "Conectar & QR Code"');
        updateStatus();
    } else {
        alert('❌ Erro ao criar instância: ' + data.error);
    }
}

async function connectWhatsAppInstance() {
    const container = document.getElementById('qrcode-container');
    const qrcodeImage = document.getElementById('qrcode-image');
    
    container.style.display = 'block';
    container.innerHTML = '<div class="qrcode-loading">⏳ Gerando QR Code...</div>';
    
    const data = await api('/whatsapp/instance/connect');
    
    if (data.success && data.qrcode) {
        container.style.display = 'block';
        container.innerHTML = `
            <h3>Escaneie o QR Code com seu WhatsApp</h3>
            <div class="qrcode-wrapper">
                <img id="qrcode-image" src="${data.qrcode}" alt="QR Code">
            </div>
            <p class="qrcode-instructions">
                1. Abra o WhatsApp no seu celular<br>
                2. Vá em Menu → Aparelhos conectados<br>
                3. Toque em "Conectar um aparelho"<br>
                4. Escaneie o código acima
            </p>
            <button id="close-qrcode" class="btn btn-secondary">Fechar</button>
        `;
        
        document.getElementById('close-qrcode').addEventListener('click', closeQRCode);
        
        // Auto-atualiza o QR Code a cada 30 segundos
        let qrInterval = setInterval(async () => {
            const newData = await api('/whatsapp/instance/connect');
            if (newData.success && newData.qrcode) {
                const img = document.getElementById('qrcode-image');
                if (img) {
                    img.src = newData.qrcode;
                }
            } else {
                clearInterval(qrInterval);
                closeQRCode();
                alert('✅ WhatsApp conectado com sucesso!');
                updateStatus();
            }
        }, 30000);
        
        // Para o intervalo quando fechar o QR Code
        document.getElementById('close-qrcode').addEventListener('click', () => {
            clearInterval(qrInterval);
        });
        
    } else {
        container.innerHTML = `
            <div class="qrcode-error">
                ❌ Erro ao gerar QR Code: ${data.error || 'Erro desconhecido'}
                <br><br>
                Certifique-se de que a instância foi criada primeiro!
            </div>
            <button id="close-qrcode" class="btn btn-secondary">Fechar</button>
        `;
        document.getElementById('close-qrcode').addEventListener('click', closeQRCode);
    }
}

function closeQRCode() {
    const container = document.getElementById('qrcode-container');
    container.style.display = 'none';
}

async function restartWhatsAppInstance() {
    if (!confirm('Deseja reiniciar a instância do WhatsApp?')) {
        return;
    }
    
    const data = await api('/whatsapp/instance/restart', {
        method: 'PUT'
    });
    
    if (data.success) {
        alert('✅ Instância reiniciada com sucesso!');
        updateStatus();
    } else {
        alert('❌ Erro ao reiniciar instância: ' + data.error);
    }
}

async function logoutWhatsAppInstance() {
    if (!confirm('Deseja desconectar o WhatsApp? Você precisará escanear o QR Code novamente.')) {
        return;
    }
    
    const data = await api('/whatsapp/instance/logout', {
        method: 'DELETE'
    });
    
    if (data.success) {
        alert('✅ WhatsApp desconectado com sucesso!');
        updateStatus();
    } else {
        alert('❌ Erro ao desconectar: ' + data.error);
    }
}

async function deleteWhatsAppInstance() {
    if (!confirm('⚠️ ATENÇÃO: Isso irá deletar completamente a instância. Tem certeza?')) {
        return;
    }
    
    const data = await api('/whatsapp/instance/delete', {
        method: 'DELETE'
    });
    
    if (data.success) {
        alert('✅ Instância deletada com sucesso!');
        updateStatus();
    } else {
        alert('❌ Erro ao deletar instância: ' + data.error);
    }
}
