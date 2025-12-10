// Estado global
let telegramChats = [];
let whatsappGroups = [];
let mappings = [];
let isMonitoring = false;
let qrCheckInterval = null;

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
        const isConnected = data.whatsapp.status?.state === 'open' || 
                           data.whatsapp.status?.instance?.state === 'open';
        
        if (isConnected) {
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
        
        telegramChats.forEach(chat => {
            const option = document.createElement('option');
            option.value = JSON.stringify(chat);
            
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

// Carregar grupos do WhatsApp (Baileys)
async function loadWhatsAppGroups() {
    const select = document.getElementById('whatsapp-group');
    select.innerHTML = '<option value="">Carregando grupos com Baileys...</option>';
    
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000); // 30 segundos
        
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
                alert('⚠️ Nenhum grupo encontrado.\n\nVocê pode:\n1. Usar "Número" como tipo de destino\n2. Digitar o ID do grupo manualmente');
                document.getElementById('manual-group-container').style.display = 'block';
                return;
            }
            
            whatsappGroups.forEach(group => {
                const option = document.createElement('option');
                option.value = JSON.stringify(group);
                option.textContent = `${group.name} (${group.participants} participantes)`;
                select.appendChild(option);
            });
            
            const manualOption = document.createElement('option');
            manualOption.value = 'manual';
            manualOption.textContent = '✍️ Digitar ID manualmente';
            select.appendChild(manualOption);
            
            alert(`✅ ${whatsappGroups.length} grupos carregados com sucesso!\n\n💡 Baileys carregou grupos muito mais rápido!`);
        } else {
            select.innerHTML = '<option value="">Erro ao carregar</option>';
            document.getElementById('manual-group-container').style.display = 'block';
            alert('❌ Não foi possível carregar grupos.\n\nVocê pode:\n1. Usar "Número" como tipo de destino\n2. Digitar o ID do grupo manualmente');
        }
    } catch (error) {
        select.innerHTML = '<option value="">Erro ao carregar</option>';
        document.getElementById('manual-group-container').style.display = 'block';
        
        if (error.name === 'AbortError') {
            alert('⏱️ Timeout ao carregar grupos.\n\nTente novamente ou use "Número" como tipo de destino.');
        } else {
            alert('❌ Erro ao carregar grupos.\n\nVocê pode usar "Número" como tipo de destino.');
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
            alert('Selecione um grupo do WhatsApp!');
            return;
        }
        
        if (groupValue === 'manual') {
            whatsappDestination = document.getElementById('manual-group-id').value.trim();
            if (!whatsappDestination) {
                alert('Digite o ID do grupo manualmente!');
                return;
            }
            whatsappDestinationName = whatsappDestination;
        } else {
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

// Gerenciamento de instância WhatsApp (Baileys)
async function connectWhatsAppInstance() {
    const container = document.getElementById('qrcode-container');
    const display = document.getElementById('qrcode-display');
    
    container.style.display = 'block';
    display.innerHTML = '<div class="qrcode-loading">⏳ Conectando ao Baileys e gerando QR Code...</div>';
    
    const data = await api('/whatsapp/instance/connect');
    
    if (data.success && data.qrcode) {
        // Exibe o QR Code
        display.innerHTML = `<img src="${data.qrcode}" alt="QR Code" style="max-width: 300px;">`;
        
        // Monitora status da conexão
        startConnectionCheck();
    } else {
        display.innerHTML = `
            <div class="qrcode-error">
                ❌ Erro ao gerar QR Code: ${data.error || 'Erro desconhecido'}
                <br><br>
                Certifique-se de que o Baileys foi inicializado corretamente!
            </div>
        `;
    }
}

function startConnectionCheck() {
    // Para qualquer verificação anterior
    if (qrCheckInterval) {
        clearInterval(qrCheckInterval);
    }
    
    // Verifica status a cada 3 segundos
    qrCheckInterval = setInterval(async () => {
        const status = await api('/status');
        
        if (status.success) {
            const isConnected = status.whatsapp.status?.state === 'open' || 
                               status.whatsapp.status?.instance?.state === 'open';
            
            if (isConnected) {
                clearInterval(qrCheckInterval);
                closeQRCode();
                alert('✅ WhatsApp conectado com sucesso via Baileys!');
                updateStatus();
            }
        }
    }, 3000);
}

function closeQRCode() {
    const container = document.getElementById('qrcode-container');
    container.style.display = 'none';
    
    if (qrCheckInterval) {
        clearInterval(qrCheckInterval);
        qrCheckInterval = null;
    }
}

async function restartWhatsAppInstance() {
    if (!confirm('Deseja reiniciar a conexão do WhatsApp?')) {
        return;
    }
    
    const data = await api('/whatsapp/instance/restart', {
        method: 'PUT'
    });
    
    if (data.success) {
        alert('✅ WhatsApp reiniciado com sucesso!');
        setTimeout(updateStatus, 2000);
    } else {
        alert('❌ Erro ao reiniciar: ' + data.error);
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
    
    // WhatsApp Instance (Baileys)
    document.getElementById('connect-instance').addEventListener('click', connectWhatsAppInstance);
    document.getElementById('restart-instance').addEventListener('click', restartWhatsAppInstance);
    document.getElementById('logout-instance').addEventListener('click', logoutWhatsAppInstance);
    document.getElementById('close-qrcode').addEventListener('click', closeQRCode);
    
    // Listener para mostrar campo manual
    document.getElementById('whatsapp-group').addEventListener('change', function() {
        const manualContainer = document.getElementById('manual-group-container');
        if (this.value === 'manual') {
            manualContainer.style.display = 'block';
        } else {
            manualContainer.style.display = 'none';
        }
    });
    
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
    
    console.log('🚀 Telegram to WhatsApp Bridge inicializado!');
    console.log('⚡ Powered by Baileys - Sem Evolution API');
});