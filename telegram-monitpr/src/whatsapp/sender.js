const axios = require('axios');
const fs = require('fs');
const path = require('path');

class WhatsAppSender {
  constructor(evolutionApiUrl, evolutionApiKey) {
    this.apiUrl = evolutionApiUrl;
    this.apiKey = evolutionApiKey;
    this.instanceName = 'telegram-bridge';
  }

  setInstanceName(name) {
    this.instanceName = name;
  }

  async createInstance() {
    try {
      const payload = {
        instanceName: this.instanceName,
        qrcode: true,
        integration: 'WHATSAPP-BAILEYS'
      };

      const response = await axios.post(
        `${this.apiUrl}/instance/create`,
        payload,
        {
          headers: {
            'apikey': this.apiKey,
            'Content-Type': 'application/json'
          }
        }
      );

      return { success: true, data: response.data };
    } catch (error) {
      console.error('Erro ao criar instância:', error.response?.data || error.message);
      return { success: false, error: error.response?.data?.message || error.message };
    }
  }

  async connectInstance() {
    try {
      const response = await axios.get(
        `${this.apiUrl}/instance/connect/${this.instanceName}`,
        {
          headers: {
            'apikey': this.apiKey
          }
        }
      );

      return { success: true, data: response.data };
    } catch (error) {
      console.error('Erro ao conectar instância:', error.response?.data || error.message);
      return { success: false, error: error.response?.data?.message || error.message };
    }
  }

  async getQRCode() {
    try {
      const response = await axios.get(
        `${this.apiUrl}/instance/connect/${this.instanceName}`,
        {
          headers: {
            'apikey': this.apiKey
          }
        }
      );

      if (response.data && response.data.base64) {
        return { success: true, qrcode: response.data.base64 };
      } else if (response.data && response.data.code) {
        return { success: true, qrcode: response.data.code };
      }

      return { success: false, error: 'QR Code não disponível' };
    } catch (error) {
      console.error('Erro ao obter QR Code:', error.response?.data || error.message);
      return { success: false, error: error.response?.data?.message || error.message };
    }
  }

  async logoutInstance() {
    try {
      const response = await axios.delete(
        `${this.apiUrl}/instance/logout/${this.instanceName}`,
        {
          headers: {
            'apikey': this.apiKey
          }
        }
      );

      return { success: true, data: response.data };
    } catch (error) {
      console.error('Erro ao desconectar instância:', error.response?.data || error.message);
      return { success: false, error: error.response?.data?.message || error.message };
    }
  }

  async deleteInstance() {
    try {
      const response = await axios.delete(
        `${this.apiUrl}/instance/delete/${this.instanceName}`,
        {
          headers: {
            'apikey': this.apiKey
          }
        }
      );

      return { success: true, data: response.data };
    } catch (error) {
      console.error('Erro ao deletar instância:', error.response?.data || error.message);
      return { success: false, error: error.response?.data?.message || error.message };
    }
  }

  async restartInstance() {
    try {
      const response = await axios.put(
        `${this.apiUrl}/instance/restart/${this.instanceName}`,
        {},
        {
          headers: {
            'apikey': this.apiKey
          }
        }
      );

      return { success: true, data: response.data };
    } catch (error) {
      console.error('Erro ao reiniciar instância:', error.response?.data || error.message);
      return { success: false, error: error.response?.data?.message || error.message };
    }
  }

  async sendTextMessage(destination, text, destinationType, retries = 1) {
    const isGroup = destination.includes('@g.us');
    
    try {
      const number = destinationType === 'number' 
        ? this.formatNumber(destination)
        : destination;

      const payload = {
        number: number,
        text: text
      };

      console.log(`🔹 Enviando para: ${number}`);
      console.log(`🔹 Tipo: ${destinationType} ${isGroup ? '(GRUPO)' : ''}`);

      const response = await axios.post(
        `${this.apiUrl}/message/sendText/${this.instanceName}`,
        payload,
        {
          headers: {
            'apikey': this.apiKey,
            'Content-Type': 'application/json'
          },
          timeout: isGroup ? 15000 : 60000 // 15s para grupos, 60s para números
        }
      );

      console.log(`✅ Mensagem enviada! Status: ${response.status}`);
      return { success: true, data: response.data };
      
    } catch (error) {
      // Bug conhecido: grupos podem dar timeout mas a mensagem é enviada
      if (isGroup && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')) {
        console.log(`⚠️ Timeout em grupo (esperado). Mensagem provavelmente foi enviada.`);
        return { 
          success: true, 
          data: { 
            message: 'Mensagem enviada (timeout em grupo é normal)',
            status: 'PENDING'
          } 
        };
      }

      console.error(`❌ Erro ao enviar:`, {
        message: error.message,
        code: error.code,
        status: error.response?.status,
        data: error.response?.data
      });

      // Para erro 400, tenta formato alternativo uma vez
      if (error.response?.status === 400 && retries > 0) {
        console.log(`🔄 Tentando formato alternativo...`);
        try {
          const alternativePayload = {
            number: destination,
            options: {
              delay: 0
            },
            textMessage: {
              text: text
            }
          };

          const altResponse = await axios.post(
            `${this.apiUrl}/message/sendText/${this.instanceName}`,
            alternativePayload,
            {
              headers: {
                'apikey': this.apiKey,
                'Content-Type': 'application/json'
              },
              timeout: isGroup ? 15000 : 60000
            }
          );

          console.log(`✅ Enviado com formato alternativo! Status: ${altResponse.status}`);
          return { success: true, data: altResponse.data };
        } catch (altError) {
          // Se também der timeout em grupo, considera sucesso
          if (isGroup && (altError.code === 'ECONNABORTED' || altError.code === 'ETIMEDOUT')) {
            console.log(`⚠️ Timeout em grupo no formato alternativo (esperado)`);
            return { success: true, data: { message: 'Enviado', status: 'PENDING' } };
          }
          console.error(`❌ Formato alternativo falhou:`, altError.message);
        }
      }

      return { 
        success: false, 
        error: error.response?.data?.response?.message || error.message
      };
    }
  }

  async sendMediaMessage(destination, mediaBuffer, caption, mediaType, destinationType) {
    try {
      const number = destinationType === 'number'
        ? this.formatNumber(destination)
        : destination;

      const tempDir = path.join(__dirname, '../../data/temp');
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      const extension = this.getExtensionForMediaType(mediaType);
      const fileName = `${Date.now()}${extension}`;
      const filePath = path.join(tempDir, fileName);
      
      fs.writeFileSync(filePath, mediaBuffer);
      const base64Media = fs.readFileSync(filePath, { encoding: 'base64' });

      let endpoint = '';
      let payload = {
        number: number
      };

      switch (mediaType) {
        case 'photo':
          endpoint = 'sendMedia';
          payload.mediatype = 'image';
          payload.media = `data:image/jpeg;base64,${base64Media}`;
          if (caption) payload.caption = caption;
          break;
        
        case 'video':
          endpoint = 'sendMedia';
          payload.mediatype = 'video';
          payload.media = `data:video/mp4;base64,${base64Media}`;
          if (caption) payload.caption = caption;
          break;
        
        case 'audio':
          endpoint = 'sendWhatsAppAudio';
          payload.audio = `data:audio/ogg;base64,${base64Media}`;
          break;
        
        case 'document':
          endpoint = 'sendMedia';
          payload.mediatype = 'document';
          payload.media = `data:application/pdf;base64,${base64Media}`;
          payload.fileName = fileName;
          if (caption) payload.caption = caption;
          break;
        
        default:
          throw new Error(`Tipo de mídia não suportado: ${mediaType}`);
      }

      console.log(`🔹 Enviando mídia (${mediaType}) para: ${number}`);

      const response = await axios.post(
        `${this.apiUrl}/message/${endpoint}/${this.instanceName}`,
        payload,
        {
          headers: {
            'apikey': this.apiKey,
            'Content-Type': 'application/json'
          },
          timeout: 120000, // 2 minutos para mídia
          maxContentLength: Infinity,
          maxBodyLength: Infinity
        }
      );

      fs.unlinkSync(filePath);

      console.log(`✅ Mídia enviada com sucesso`);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('❌ Erro ao enviar mídia:', {
        message: error.message,
        code: error.code,
        response: error.response?.data
      });
      return { success: false, error: error.message };
    }
  }

  async getInstanceStatus() {
    try {
      const response = await axios.get(
        `${this.apiUrl}/instance/connectionState/${this.instanceName}`,
        {
          headers: {
            'apikey': this.apiKey
          },
          timeout: 10000
        }
      );

      return { success: true, status: response.data };
    } catch (error) {
      console.error('Erro ao verificar status da instância:', error.response?.data || error.message);
      return { success: false, error: error.message, status: { state: 'disconnected' } };
    }
  }

  async fetchGroups() {
    try {
      console.log('📞 Buscando grupos do WhatsApp...');
      console.log(`URL: ${this.apiUrl}/chat/findChats/${this.instanceName}`);
      
      const response = await axios.post(
        `${this.apiUrl}/chat/findChats/${this.instanceName}`,
        {
          where: {
            owner: this.instanceName
          }
        },
        {
          headers: {
            'apikey': this.apiKey,
            'Content-Type': 'application/json'
          },
          timeout: 30000
        }
      );

      console.log('📦 Resposta recebida, processando...');
      
      let chatsData = response.data;

      // Garante que é um array
      if (!Array.isArray(chatsData)) {
        console.log('⚠️ Resposta não é um array, tentando extrair...');
        if (chatsData.data && Array.isArray(chatsData.data)) {
          chatsData = chatsData.data;
        } else {
          chatsData = [];
        }
      }

      console.log(`🔍 Total de chats recebidos: ${chatsData.length}`);

      // Filtra apenas grupos (IDs terminam com @g.us)
      const groups = chatsData
        .filter(chat => {
          const remoteJid = chat.remoteJid || chat.id || '';
          return remoteJid.includes('@g.us');
        })
        .map(group => ({
          id: group.remoteJid || group.id,
          name: group.name || group.pushName || 'Sem nome',
          participants: 0
        }))
        .filter(group => group.id); // Remove grupos sem ID

      console.log(`✅ ${groups.length} grupos encontrados`);
      
      // Log dos primeiros 5 grupos para debug
      if (groups.length > 0) {
        console.log('📋 Primeiros grupos:');
        groups.slice(0, 5).forEach((g, i) => {
          console.log(`  ${i+1}. ${g.name} (${g.id})`);
        });
      }

      return { success: true, groups };
    } catch (error) {
      console.error('❌ Erro ao buscar grupos:', error.response?.data || error.message);
      return { 
        success: false, 
        error: 'Erro ao buscar grupos: ' + (error.response?.data?.message || error.message),
        groups: [] 
      };
    }
  }

  async fetchGroupsFromCache() {
    return await this.fetchGroups();
  }

  formatNumber(number) {
    let cleaned = number.replace(/\D/g, '');
    
    // Se já tem @s.whatsapp.net ou @g.us, mantém como está
    if (cleaned.includes('@')) {
      return number;
    }
    
    // Se é um grupo (termina com @g.us), mantém o formato
    if (number.includes('@g.us')) {
      return number;
    }
    
    // Se é um número comum, adiciona @s.whatsapp.net
    if (!cleaned.endsWith('@s.whatsapp.net') && !cleaned.endsWith('@g.us')) {
      cleaned = `${cleaned}@s.whatsapp.net`;
    }
    
    return cleaned;
  }

  getExtensionForMediaType(mediaType) {
    const extensions = {
      'photo': '.jpg',
      'video': '.mp4',
      'audio': '.ogg',
      'document': '.pdf'
    };
    return extensions[mediaType] || '.bin';
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = WhatsAppSender;
