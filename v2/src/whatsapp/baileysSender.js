const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const { Boom } = require('@hapi/boom');

class BaileysSender {
  constructor() {
    this.sock = null;
    this.authDir = path.join(__dirname, '../../data/baileys_auth');
    this.qrCode = null;
    this.isConnected = false;
    this.connectionState = 'disconnected';
    this.instanceName = 'telegram-bridge'; // Nome da instância
    
    // Garante que o diretório existe
    if (!fs.existsSync(this.authDir)) {
      fs.mkdirSync(this.authDir, { recursive: true });
    }
  }

  async initialize() {
    try {
      // Evita múltiplas inicializações
      if (this.sock && this.isConnected) {
        console.log('⚠️ WhatsApp já está conectado');
        return { success: true };
      }

      console.log('🔄 Inicializando Baileys...');
      
      // Carrega estado de autenticação
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      
      // Verifica se já tem sessão salva
      const hasSession = fs.existsSync(path.join(this.authDir, 'creds.json'));
      if (hasSession) {
        console.log('🔑 Sessão encontrada! Tentando reconectar...');
      } else {
        console.log('🆕 Primeira conexão - QR Code será necessário');
      }
      
      // Busca versão mais recente do Baileys
      const { version, isLatest } = await fetchLatestBaileysVersion();
      console.log(`📱 Usando WA v${version.join('.')}, isLatest: ${isLatest}`);
      
      // Cria socket
      this.sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: true,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
        },
        browser: ['Telegram Bridge', 'Chrome', '10.0'],
        getMessage: async (key) => {
          return { conversation: 'Telegram Bridge' };
        }
      });
      
      // Event handlers
      this.sock.ev.on('creds.update', saveCreds);
      
      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
          this.qrCode = qr;
          console.log('📱 QR Code disponível!');
        }
        
        if (connection === 'close') {
          const statusCode = lastDisconnect?.error instanceof Boom 
            ? lastDisconnect.error.output.statusCode 
            : null;
          
          // Não reconecta se foi logout manual
          const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
          
          console.log(`🔌 Conexão fechada. Status: ${statusCode}, Reconectar: ${shouldReconnect}`);
          this.isConnected = false;
          this.connectionState = 'disconnected';
          
          // Reconecta automaticamente (exceto se foi logout)
          if (shouldReconnect) {
            console.log('⏳ Reconectando em 5 segundos...');
            setTimeout(() => {
              console.log('🔄 Tentando reconectar...');
              this.initialize();
            }, 5000);
          } else {
            console.log('❌ Sessão encerrada. Escaneie o QR Code novamente.');
          }
        } else if (connection === 'open') {
          console.log('✅ WhatsApp conectado com sucesso!');
          this.isConnected = true;
          this.connectionState = 'open';
          this.qrCode = null;
        } else if (connection === 'connecting') {
          console.log('🔄 Conectando ao WhatsApp...');
          this.connectionState = 'connecting';
        }
      });
      
      console.log('✅ Baileys inicializado!');
      return { success: true };
      
    } catch (error) {
      console.error('❌ Erro ao inicializar Baileys:', error);
      return { success: false, error: error.message };
    }
  }

  async getQRCode() {
    try {
      if (!this.sock) {
        await this.initialize();
      }
      
      if (this.isConnected) {
        return { success: false, error: 'WhatsApp já está conectado!' };
      }
      
      // Aguarda até 30 segundos pelo QR Code
      for (let i = 0; i < 30; i++) {
        if (this.qrCode) {
          // Gera QR Code em base64
          const QRCode = require('qrcode');
          const qrBase64 = await QRCode.toDataURL(this.qrCode);
          return { success: true, qrcode: qrBase64 };
        }
        await this.sleep(1000);
      }
      
      return { success: false, error: 'Timeout ao gerar QR Code' };
    } catch (error) {
      console.error('Erro ao obter QR Code:', error);
      return { success: false, error: error.message };
    }
  }

  async getInstanceStatus() {
    try {
      return {
        success: true,
        status: {
          state: this.connectionState,
          instance: {
            state: this.isConnected ? 'open' : 'close'
          }
        }
      };
    } catch (error) {
      return {
        success: false,
        status: {
          state: 'disconnected'
        }
      };
    }
  }

  async sendTextMessage(destination, text, destinationType) {
    try {
      if (!this.sock || !this.isConnected) {
        return { success: false, error: 'WhatsApp não conectado' };
      }

      let jid = destination;
      
      // Formata o JID corretamente
      if (destinationType === 'group') {
        // Grupos devem terminar com @g.us
        if (!jid.includes('@g.us')) {
          jid = jid.replace('@s.whatsapp.net', '@g.us');
        }
      } else {
        // Números individuais devem terminar com @s.whatsapp.net
        if (!jid.includes('@')) {
          jid = `${jid}@s.whatsapp.net`;
        }
      }

      console.log(`🔹 Enviando para: ${jid}`);
      console.log(`🔹 Tipo: ${destinationType}`);

      const result = await this.sock.sendMessage(jid, { text });
      
      console.log(`✅ Mensagem enviada! ID: ${result.key.id}`);
      return { success: true, data: result };
      
    } catch (error) {
      console.error(`❌ Erro ao enviar mensagem:`, error);
      return { 
        success: false, 
        error: error.message || 'Erro ao enviar mensagem'
      };
    }
  }

  async sendMediaMessage(destination, mediaBuffer, caption, mediaType, destinationType) {
    try {
      if (!this.sock || !this.isConnected) {
        return { success: false, error: 'WhatsApp não conectado' };
      }

      let jid = destination;
      
      // Formata o JID corretamente
      if (destinationType === 'group') {
        if (!jid.includes('@g.us')) {
          jid = jid.replace('@s.whatsapp.net', '@g.us');
        }
      } else {
        if (!jid.includes('@')) {
          jid = `${jid}@s.whatsapp.net`;
        }
      }

      console.log(`🔹 Enviando mídia (${mediaType}) para: ${jid}`);

      let message = {};

      switch (mediaType) {
        case 'photo':
          message = {
            image: mediaBuffer,
            caption: caption || ''
          };
          break;
        
        case 'video':
          message = {
            video: mediaBuffer,
            caption: caption || ''
          };
          break;
        
        case 'audio':
          message = {
            audio: mediaBuffer,
            mimetype: 'audio/ogg; codecs=opus',
            ptt: true
          };
          break;
        
        case 'document':
          message = {
            document: mediaBuffer,
            mimetype: 'application/pdf',
            fileName: `document_${Date.now()}.pdf`,
            caption: caption || ''
          };
          break;
        
        default:
          return { success: false, error: `Tipo de mídia não suportado: ${mediaType}` };
      }

      const result = await this.sock.sendMessage(jid, message);
      
      console.log(`✅ Mídia enviada com sucesso! ID: ${result.key.id}`);
      return { success: true, data: result };
      
    } catch (error) {
      console.error('❌ Erro ao enviar mídia:', error);
      return { success: false, error: error.message };
    }
  }

  async fetchGroups() {
    try {
      if (!this.sock || !this.isConnected) {
        return { 
          success: false, 
          error: 'WhatsApp não conectado',
          groups: [] 
        };
      }

      console.log('📞 Buscando grupos do WhatsApp...');
      
      // Busca todos os chats
      const chats = await this.sock.groupFetchAllParticipating();
      
      // Converte para array e filtra apenas grupos
      const groups = Object.values(chats)
        .filter(chat => chat.id.endsWith('@g.us'))
        .map(group => ({
          id: group.id,
          name: group.subject || 'Sem nome',
          participants: group.participants?.length || 0
        }));

      console.log(`✅ ${groups.length} grupos encontrados`);
      
      if (groups.length > 0) {
        console.log('📋 Primeiros grupos:');
        groups.slice(0, 5).forEach((g, i) => {
          console.log(`  ${i+1}. ${g.name} (${g.id})`);
        });
      }

      return { success: true, groups };
      
    } catch (error) {
      console.error('❌ Erro ao buscar grupos:', error);
      return { 
        success: false, 
        error: error.message,
        groups: [] 
      };
    }
  }

  async fetchGroupsFromCache() {
    return await this.fetchGroups();
  }

  async logout() {
    try {
      if (this.sock) {
        console.log('🚪 Desconectando WhatsApp...');
        await this.sock.logout();
        this.isConnected = false;
        this.connectionState = 'disconnected';
        
        // Remove os arquivos de autenticação
        console.log('🗑️ Removendo sessão...');
        if (fs.existsSync(this.authDir)) {
          fs.rmSync(this.authDir, { recursive: true, force: true });
          fs.mkdirSync(this.authDir, { recursive: true });
        }
        
        console.log('✅ WhatsApp desconectado e sessão removida');
        return { success: true };
      }
      return { success: false, error: 'Socket não inicializado' };
    } catch (error) {
      console.error('❌ Erro ao desconectar:', error);
      return { success: false, error: error.message };
    }
  }

  async disconnect() {
    try {
      if (this.sock) {
        console.log('🔌 Fechando conexão (mantendo sessão)...');
        this.sock.end();
        this.isConnected = false;
        this.connectionState = 'disconnected';
        
        console.log('✅ Conexão fechada (sessão mantida)');
        return { success: true };
      }
      return { success: false, error: 'Socket não inicializado' };
    } catch (error) {
      console.error('❌ Erro ao fechar conexão:', error);
      return { success: false, error: error.message };
    }
  }

  async restart() {
    try {
      if (this.sock) {
        this.sock.end();
      }
      await this.sleep(2000);
      return await this.initialize();
    } catch (error) {
      console.error('Erro ao reiniciar:', error);
      return { success: false, error: error.message };
    }
  }

  formatNumber(number) {
    let cleaned = number.replace(/\D/g, '');
    
    if (cleaned.includes('@')) {
      return number;
    }
    
    if (number.includes('@g.us')) {
      return number;
    }
    
    if (!cleaned.endsWith('@s.whatsapp.net') && !cleaned.endsWith('@g.us')) {
      cleaned = `${cleaned}@s.whatsapp.net`;
    }
    
    return cleaned;
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Métodos de compatibilidade com a API antiga
  async createInstance() {
    return await this.initialize();
  }

  async connectInstance() {
    if (!this.sock) {
      return await this.initialize();
    }
    return { success: true };
  }

  async logoutInstance() {
    return await this.logout();
  }

  async deleteInstance() {
    return await this.logout();
  }

  async restartInstance() {
    return await this.restart();
  }

  setInstanceName(name) {
    this.instanceName = name;
  }
}

module.exports = BaileysSender;