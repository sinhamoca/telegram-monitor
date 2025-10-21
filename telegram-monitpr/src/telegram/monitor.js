const { NewMessage } = require('telegram/events');
const db = require('../config/database');

class TelegramMonitor {
  constructor(telegramClient, messageQueue) {
    this.client = telegramClient;
    this.messageQueue = messageQueue;
    this.activeMappings = new Map();
    this.isMonitoring = false;
  }

  async loadMappings() {
    return new Promise((resolve, reject) => {
      db.all('SELECT * FROM mappings WHERE active = 1', [], (err, rows) => {
        if (err) {
          reject(err);
          return;
        }

        this.activeMappings.clear();
        rows.forEach(row => {
          const chatId = row.telegram_chat_id;
          if (!this.activeMappings.has(chatId)) {
            this.activeMappings.set(chatId, []);
          }
          this.activeMappings.get(chatId).push(row);
        });

        console.log(`📋 ${rows.length} mapeamentos carregados`);
        resolve(this.activeMappings);
      });
    });
  }

  async startMonitoring() {
    if (this.isMonitoring) {
      console.log('⚠️ Monitoramento já está ativo');
      return;
    }

    try {
      await this.loadMappings();

      const client = this.client.getClient();
      
      client.addEventHandler(async (event) => {
        await this.handleNewMessage(event);
      }, new NewMessage({}));

      this.isMonitoring = true;
      console.log('👁️ Monitoramento do Telegram iniciado!');
      console.log(`📱 Monitorando ${this.activeMappings.size} chats`);
    } catch (error) {
      console.error('Erro ao iniciar monitoramento:', error);
      throw error;
    }
  }

  async handleNewMessage(event) {
    try {
      const message = event.message;
      const chatId = message.chatId?.toString();

      if (!chatId || !this.activeMappings.has(chatId)) {
        return;
      }

      const chat = await event.message.getChat();
      const sender = await event.message.getSender();
      
      const chatName = chat.title || chat.firstName || 'Desconhecido';
      const senderName = sender ? (sender.username || sender.firstName || 'Anônimo') : 'Sistema';

      // Processa cada mapeamento para este chat
      const mappings = this.activeMappings.get(chatId);
      
      for (const mapping of mappings) {
        const messageData = {
          mappingId: mapping.id,
          telegramChatId: chatId,
          telegramChatName: chatName,
          telegramMessageId: message.id.toString(),
          senderName: senderName,
          whatsappDestination: mapping.whatsapp_destination,
          whatsappDestinationType: mapping.whatsapp_destination_type,
          text: message.text || '',
          media: null,
          mediaType: null
        };

        // Verifica se tem mídia
        if (message.media) {
          messageData.media = message;
          messageData.mediaType = this.getMediaType(message.media);
        }

        // Adiciona à fila
        await this.messageQueue.addMessage(messageData);
        
        console.log(`📨 Nova mensagem capturada: ${chatName} -> ${mapping.whatsapp_destination_name || mapping.whatsapp_destination}`);
      }
    } catch (error) {
      console.error('Erro ao processar mensagem:', error);
    }
  }

  getMediaType(media) {
    const mediaClassName = media.className;
    
    if (mediaClassName === 'MessageMediaPhoto') return 'photo';
    if (mediaClassName === 'MessageMediaDocument') {
      const mimeType = media.document?.mimeType || '';
      if (mimeType.startsWith('video/')) return 'video';
      if (mimeType.startsWith('audio/')) return 'audio';
      return 'document';
    }
    if (mediaClassName === 'MessageMediaWebPage') return null; // Ignora preview de links
    
    return 'other';
  }

  async stopMonitoring() {
    this.isMonitoring = false;
    this.activeMappings.clear();
    console.log('🛑 Monitoramento pausado');
  }

  async reloadMappings() {
    await this.loadMappings();
    console.log('🔄 Mapeamentos recarregados');
  }

  getStatus() {
    return {
      isMonitoring: this.isMonitoring,
      activeMappings: this.activeMappings.size,
      monitoredChats: Array.from(this.activeMappings.keys())
    };
  }
}

module.exports = TelegramMonitor;
