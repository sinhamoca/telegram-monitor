
const db = require('../config/database');

class MessageQueue {
  constructor(whatsappSender, telegramClient) {
    this.whatsappSender = whatsappSender;
    this.telegramClient = telegramClient;
    this.queue = [];
    this.isProcessing = false;
    this.batchSize = 5;
    this.batchDelay = 60000; // 1 minuto em milissegundos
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
    console.log('🚀 Iniciando processamento da fila...');

    while (this.queue.length > 0) {
      // Pega um lote de até 5 mensagens
      const batch = this.queue.splice(0, this.batchSize);
      console.log(`📦 Processando lote de ${batch.length} mensagens`);

      // Processa o lote
      for (const messageData of batch) {
        await this.sendMessage(messageData);
      }

      // Se ainda há mensagens na fila, aguarda 1 minuto
      if (this.queue.length > 0) {
        console.log(`⏳ Aguardando 1 minuto antes do próximo lote... (${this.queue.length} mensagens restantes)`);
        await this.sleep(this.batchDelay);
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

      // Pequeno delay entre mensagens do mesmo lote
      await this.sleep(2000);
    } catch (error) {
      console.error('Erro ao enviar mensagem:', error);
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
      batchSize: this.batchSize,
      batchDelayMinutes: this.batchDelay / 60000
    };
  }

  clearQueue() {
    const clearedCount = this.queue.length;
    this.queue = [];
    console.log(`🗑️ Fila limpa (${clearedCount} mensagens removidas)`);
    return clearedCount;
  }
}

module.exports = MessageQueue;
