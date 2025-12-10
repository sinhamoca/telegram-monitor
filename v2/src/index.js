require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');

const TelegramClientManager = require('./telegram/client');
const TelegramMonitor = require('./telegram/monitor');
const BaileysSender = require('./whatsapp/baileysSender');
const MessageQueue = require('./queue/messageQueue');
const { router: apiRouter, setDependencies } = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3010;

// Middleware
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '../public')));

// Variáveis globais
let telegramClient;
let whatsappSender;
let telegramMonitor;
let messageQueue;

async function initializeSystem() {
  try {
    console.log('🚀 Iniciando Telegram to WhatsApp Bridge...\n');

    // Inicializa WhatsApp Sender com Baileys
    console.log('📱 Inicializando WhatsApp com Baileys...');
    whatsappSender = new BaileysSender();
    await whatsappSender.initialize();
    console.log('✅ WhatsApp Baileys inicializado\n');

    // Inicializa Telegram Client
    console.log('📲 Inicializando Telegram Client...');
    telegramClient = new TelegramClientManager(
      process.env.TELEGRAM_API_ID,
      process.env.TELEGRAM_API_HASH,
      process.env.TELEGRAM_PHONE
    );
    await telegramClient.connect();
    console.log('✅ Telegram Client conectado\n');

    // Inicializa Message Queue
    console.log('📦 Inicializando sistema de filas...');
    messageQueue = new MessageQueue(whatsappSender, telegramClient);
    console.log('✅ Sistema de filas inicializado\n');

    // Inicializa Monitor
    console.log('👁️ Inicializando monitor do Telegram...');
    telegramMonitor = new TelegramMonitor(telegramClient, messageQueue);
    await telegramMonitor.startMonitoring();
    console.log('✅ Monitor inicializado e ativo\n');

    // Configura dependências das rotas
    setDependencies({
      telegramClient,
      whatsappSender,
      telegramMonitor,
      messageQueue
    });

    console.log('✨ Sistema completamente inicializado!\n');
    console.log('═══════════════════════════════════════════════════');
    console.log('📊 PAINEL DE CONTROLE');
    console.log('═══════════════════════════════════════════════════');
    console.log(`🌐 Interface Web: http://localhost:${PORT}`);
    console.log(`🔌 API: http://localhost:${PORT}/api`);
    console.log('═══════════════════════════════════════════════════\n');

  } catch (error) {
    console.error('❌ Erro ao inicializar sistema:', error);
    process.exit(1);
  }
}

// Rotas
app.use('/api', apiRouter);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    monitoring: telegramMonitor ? telegramMonitor.getStatus().isMonitoring : false
  });
});

// Inicializa o servidor
app.listen(PORT, async () => {
  console.log(`\n🌟 Servidor rodando na porta ${PORT}\n`);
  await initializeSystem();
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\n🛑 Encerrando sistema graciosamente...');
  
  if (telegramMonitor) {
    console.log('⏸️ Parando monitor do Telegram...');
    await telegramMonitor.stopMonitoring();
  }
  
  if (telegramClient) {
    console.log('🔌 Desconectando Telegram...');
    await telegramClient.disconnect();
  }

  if (whatsappSender) {
    console.log('🔌 Fechando conexão WhatsApp (sessão mantida)...');
    await whatsappSender.disconnect();
  }
  
  console.log('👋 Sistema encerrado com sucesso!');
  console.log('💡 A sessão do WhatsApp foi mantida e será restaurada no próximo início.');
  process.exit(0);
});

process.on('unhandledRejection', (error) => {
  console.error('❌ Erro não tratado:', error);
});

module.exports = app;