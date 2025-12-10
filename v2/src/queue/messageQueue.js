const db = require('../config/database');

class MessageQueue {
  constructor(whatsappSender, telegramClient) {
    this.whatsappSender = whatsappSender;
    this.telegramClient = telegramClient;
    this.queue = [];
    this.isProcessing = false;
    
    // ⚡ CONFIGURAÇÕES OTIMIZADAS
    this.messagesPerMinute = 5;           // 5 mensagens por minuto
    this.delayBetweenMessages = 12000;    // 12 segundos entre cada mensagem (60s / 5 = 12s)
    
    console.log(`📦 Fila configurada: ${this.messagesPerMinute} mensagens/minuto`);
    console.log(`⏱️ Delay entre mensagens: ${this.delayBetweenMessages / 1000}s`);
  }

  async addMessage(messageData) {
    this.queue.push(messageData);
    console.log(`📥 Mensagem adicionada à fila (${this.queue.length} na fila)`);

    // Se não estiver processando, inicia o processamento
    if (!this.isProcessing) {
      this.processQueue();
    }
  }

  async processQueue() {
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;
    console.log(`🚀 Iniciando processamento da fila (${this.queue.length} mensagens)...`);

    while (this.queue.length > 0) {
      // Pega a próxima mensagem da fila
      const messageData = this.queue.shift();
      
      console.log(`📤 Processando mensagem (${this.queue.length} restantes)...`);
      
      // Envia a mensagem
      await this.sendMessage(messageData);
      
      // Se ainda há mensagens, aguarda o delay configurado
      if (this.queue.length > 0) {
        console.log(`⏳ Aguardando ${this.delayBetweenMessages / 1000}s antes da próxima mensagem...`);
        await this.sleep(this.delayBetweenMessages);
      }
    }

    this.isProcessing = false;
    console.log('✅ Fila processada completamente');
  }

  async sendMessage(messageData) {
    try {
      const {
        mappingId,
        telegramChatId,
        telegramChatName,
        telegramMessageId,
        senderName,
        whatsappDestination,
        whatsappDestinationType,
        text,
        media,
        mediaType
      } = messageData;

      // Formata o texto com informações da origem
      let formattedText = '';
      if (text) {
        formattedText = `📱 De: ${telegramChatName}\n👤 Autor: ${senderName}\n\n${text}`;
      } else {
        formattedText = `📱 De: ${telegramChatName}\n👤 Autor: ${senderName}\n\n[Mídia]`;
      }

      let result;

      // Se tem mídia, envia a mídia
      if (media && mediaType && mediaType !== 'other') {
        console.log(`📤 Enviando mídia (${mediaType}) para ${whatsappDestination}...`);
        
        // Baixa a mídia do Telegram
        const mediaBuffer = await this.telegramClient.downloadMedia(media);
        
        if (mediaBuffer) {
          result = await this.whatsappSender.sendMediaMessage(
            whatsappDestination,
            mediaBuffer,
            formattedText,
            mediaType,
            whatsappDestinationType
          );
        } else {
          // Se falhar ao baixar, envia apenas o texto
          result = await this.whatsappSender.sendTextMessage(
            whatsappDestination,
            formattedText,
            whatsappDestinationType
          );
        }
      } else {
        // Envia apenas texto
        console.log(`📤 Enviando mensagem de texto para ${whatsappDestination}...`);
        result = await this.whatsappSender.sendTextMessage(
          whatsappDestination,
          formattedText,
          whatsappDestinationType
        );
      }

      // Registra no log
      await this.logMessage(
        mappingId,
        telegramMessageId,
        telegramChatId,
        whatsappDestination,
        mediaType || 'text',
        result.success ? 'sent' : 'failed'
      );

      if (result.success) {
        console.log(`✅ Mensagem enviada com sucesso!`);
      } else {
        console.log(`❌ Falha ao enviar mensagem: ${result.error}`);
      }

    } catch (error) {
      console.error('❌ Erro ao enviar mensagem:', error);
    }
  }

  logMessage(mappingId, telegramMessageId, telegramChatId, whatsappDestination, messageType, status) {
    return new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO message_logs (mapping_id, telegram_message_id, telegram_chat_id, whatsapp_destination, message_type, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [mappingId, telegramMessageId, telegramChatId, whatsappDestination, messageType, status],
        (err) => {
          if (err) {
            console.error('Erro ao registrar log:', err);
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getQueueStatus() {
    return {
      queueLength: this.queue.length,
      isProcessing: this.isProcessing,
      messagesPerMinute: this.messagesPerMinute,
      delayBetweenMessages: this.delayBetweenMessages,
      estimatedTimeMinutes: this.queue.length > 0 
        ? ((this.queue.length * this.delayBetweenMessages) / 60000).toFixed(1)
        : 0
    };
  }

  clearQueue() {
    const clearedCount = this.queue.length;
    this.queue = [];
    console.log(`🗑️ Fila limpa (${clearedCount} mensagens removidas)`);
    return clearedCount;
  }

  // Métodos para ajustar configurações em tempo real
  setMessagesPerMinute(count) {
    if (count < 1 || count > 20) {
      console.log('⚠️ Valor deve estar entre 1 e 20 mensagens por minuto');
      return false;
    }
    
    this.messagesPerMinute = count;
    this.delayBetweenMessages = 60000 / count; // Recalcula delay
    
    console.log(`✅ Fila reconfigurada: ${this.messagesPerMinute} mensagens/minuto`);
    console.log(`⏱️ Novo delay entre mensagens: ${this.delayBetweenMessages / 1000}s`);
    return true;
  }

  getConfig() {
    return {
      messagesPerMinute: this.messagesPerMinute,
      delayBetweenMessages: this.delayBetweenMessages,
      delayInSeconds: this.delayBetweenMessages / 1000
    };
  }
}

module.exports = MessageQueue;