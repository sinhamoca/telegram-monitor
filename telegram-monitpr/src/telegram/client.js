const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');
const input = require('input');
const path = require('path');
const fs = require('fs');

class TelegramClientManager {
  constructor(apiId, apiHash, phone) {
    this.apiId = parseInt(apiId);
    this.apiHash = apiHash;
    this.phone = phone;
    this.client = null;
    this.sessionFile = path.join(__dirname, '../../data/telegram_session/session.txt');
  }

  async loadSession() {
    try {
      const sessionDir = path.dirname(this.sessionFile);
      if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
      }

      if (fs.existsSync(this.sessionFile)) {
        return fs.readFileSync(this.sessionFile, 'utf8');
      }
    } catch (error) {
      console.error('Erro ao carregar sessão:', error);
    }
    return '';
  }

  async saveSession(sessionString) {
    try {
      const sessionDir = path.dirname(this.sessionFile);
      if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
      }
      fs.writeFileSync(this.sessionFile, sessionString, 'utf8');
      console.log('✅ Sessão salva com sucesso!');
    } catch (error) {
      console.error('Erro ao salvar sessão:', error);
    }
  }

  async connect() {
    try {
      console.log('🔄 Conectando ao Telegram...');
      
      const savedSession = await this.loadSession();
      const stringSession = new StringSession(savedSession);

      this.client = new TelegramClient(stringSession, this.apiId, this.apiHash, {
        connectionRetries: 5,
      });

      await this.client.start({
        phoneNumber: async () => this.phone,
        password: async () => await input.text('Digite sua senha 2FA (se tiver): '),
        phoneCode: async () => await input.text('Digite o código recebido no Telegram: '),
        onError: (err) => console.error('Erro na autenticação:', err),
      });

      console.log('✅ Conectado ao Telegram com sucesso!');
      
      const session = this.client.session.save();
      await this.saveSession(session);

      return this.client;
    } catch (error) {
      console.error('❌ Erro ao conectar no Telegram:', error);
      throw error;
    }
  }

  async getDialogs(filter = 'all', limit = 100) {
    try {
      if (!this.client) {
        throw new Error('Cliente não conectado');
      }

      const dialogs = await this.client.getDialogs({ limit: 500 });
      
      const chats = dialogs.map(dialog => {
        let chatType = 'contact';
        
        if (dialog.isChannel) {
          chatType = dialog.entity.broadcast ? 'channel' : 'supergroup';
        } else if (dialog.isGroup) {
          chatType = 'group';
        }

        return {
          id: dialog.id.toString(),
          name: dialog.title || dialog.name || 'Sem nome',
          type: chatType,
          entity: dialog.entity
        };
      });

      let filteredChats = chats;
      
      if (filter === 'channels') {
        filteredChats = chats.filter(c => c.type === 'channel');
      } else if (filter === 'groups') {
        filteredChats = chats.filter(c => c.type === 'group' || c.type === 'supergroup');
      } else if (filter === 'contacts') {
        filteredChats = chats.filter(c => c.type === 'contact');
      }

      return filteredChats.slice(0, limit);
    } catch (error) {
      console.error('Erro ao buscar diálogos:', error);
      throw error;
    }
  }

  async downloadMedia(message) {
    try {
      if (!message.media) return null;

      const buffer = await this.client.downloadMedia(message, {
        progressCallback: (progress) => {
        }
      });

      return buffer;
    } catch (error) {
      console.error('Erro ao baixar mídia:', error);
      return null;
    }
  }

  getClient() {
    return this.client;
  }

  async disconnect() {
    if (this.client) {
      await this.client.disconnect();
      console.log('🔌 Desconectado do Telegram');
    }
  }
}

module.exports = TelegramClientManager;
