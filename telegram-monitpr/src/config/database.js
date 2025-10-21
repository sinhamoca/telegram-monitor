const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

// Garante que a pasta data existe
const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'database.db');
const db = new sqlite3.Database(dbPath);

// Inicializa as tabelas
db.serialize(() => {
  // Tabela de mapeamentos (origem Telegram -> destino WhatsApp)
  db.run(`
    CREATE TABLE IF NOT EXISTS mappings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_chat_id TEXT NOT NULL,
      telegram_chat_name TEXT NOT NULL,
      telegram_chat_type TEXT NOT NULL,
      whatsapp_destination TEXT NOT NULL,
      whatsapp_destination_type TEXT NOT NULL,
      whatsapp_destination_name TEXT,
      active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Tabela de chats do Telegram disponíveis
  db.run(`
    CREATE TABLE IF NOT EXISTS telegram_chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT UNIQUE NOT NULL,
      chat_name TEXT NOT NULL,
      chat_type TEXT NOT NULL,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Tabela de grupos WhatsApp disponíveis
  db.run(`
    CREATE TABLE IF NOT EXISTS whatsapp_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL,
      group_name TEXT NOT NULL,
      instance_name TEXT NOT NULL,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Tabela de logs de mensagens enviadas
  db.run(`
    CREATE TABLE IF NOT EXISTS message_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mapping_id INTEGER,
      telegram_message_id TEXT,
      telegram_chat_id TEXT,
      whatsapp_destination TEXT,
      message_type TEXT,
      status TEXT,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (mapping_id) REFERENCES mappings(id)
    )
  `);

  // Tabela de configurações
  db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
});

module.exports = db;
