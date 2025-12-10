const express = require('express');
const router = express.Router();
const db = require('../config/database');

let telegramClient = null;
let whatsappSender = null;
let telegramMonitor = null;
let messageQueue = null;

function setDependencies(deps) {
  telegramClient = deps.telegramClient;
  whatsappSender = deps.whatsappSender;
  telegramMonitor = deps.telegramMonitor;
  messageQueue = deps.messageQueue;
}

router.get('/status', async (req, res) => {
  try {
    const monitorStatus = telegramMonitor.getStatus();
    const queueStatus = messageQueue.getQueueStatus();
    const whatsappStatus = await whatsappSender.getInstanceStatus();

    res.json({
      success: true,
      telegram: {
        connected: !!telegramClient,
        monitoring: monitorStatus
      },
      whatsapp: whatsappStatus,
      queue: queueStatus
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/telegram/chats', async (req, res) => {
  try {
    const { filter = 'all', limit = 100 } = req.query;
    const chats = await telegramClient.getDialogs(filter, parseInt(limit));
    
    for (const chat of chats) {
      db.run(
        `INSERT OR REPLACE INTO telegram_chats (chat_id, chat_name, chat_type, last_updated)
         VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
        [chat.id, chat.name, chat.type]
      );
    }

    res.json({ success: true, chats, filter, count: chats.length });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/whatsapp/groups', async (req, res) => {
  try {
    const result = await whatsappSender.fetchGroups();
    
    if (result.success) {
      // Salva grupos no banco com instance_name
      for (const group of result.groups) {
        db.run(
          `INSERT OR REPLACE INTO whatsapp_groups (group_id, group_name, instance_name, last_updated)
           VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
          [group.id, group.name, whatsappSender.instanceName || 'telegram-bridge'],
          (err) => {
            if (err) {
              console.error('Erro ao salvar grupo no banco:', err);
            }
          }
        );
      }
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/whatsapp/instance/create', async (req, res) => {
  try {
    const result = await whatsappSender.createInstance();
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/whatsapp/instance/connect', async (req, res) => {
  try {
    const result = await whatsappSender.getQRCode();
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/whatsapp/instance/logout', async (req, res) => {
  try {
    const result = await whatsappSender.logoutInstance();
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/whatsapp/instance/delete', async (req, res) => {
  try {
    const result = await whatsappSender.deleteInstance();
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/whatsapp/instance/restart', async (req, res) => {
  try {
    const result = await whatsappSender.restartInstance();
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/mappings', (req, res) => {
  db.all('SELECT * FROM mappings ORDER BY created_at DESC', [], (err, rows) => {
    if (err) {
      res.status(500).json({ success: false, error: err.message });
    } else {
      res.json({ success: true, mappings: rows });
    }
  });
});

router.post('/mappings', (req, res) => {
  const {
    telegram_chat_id,
    telegram_chat_name,
    telegram_chat_type,
    whatsapp_destination,
    whatsapp_destination_type,
    whatsapp_destination_name
  } = req.body;

  if (!telegram_chat_id || !whatsapp_destination) {
    return res.status(400).json({ 
      success: false, 
      error: 'Campos obrigatórios: telegram_chat_id, whatsapp_destination' 
    });
  }

  db.run(
    `INSERT INTO mappings (telegram_chat_id, telegram_chat_name, telegram_chat_type, 
                          whatsapp_destination, whatsapp_destination_type, whatsapp_destination_name)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [telegram_chat_id, telegram_chat_name, telegram_chat_type, 
     whatsapp_destination, whatsapp_destination_type, whatsapp_destination_name],
    async function(err) {
      if (err) {
        res.status(500).json({ success: false, error: err.message });
      } else {
        await telegramMonitor.reloadMappings();
        
        res.json({ 
          success: true, 
          mapping_id: this.lastID,
          message: 'Mapeamento criado com sucesso!' 
        });
      }
    }
  );
});

router.delete('/mappings/:id', (req, res) => {
  const { id } = req.params;

  db.run('DELETE FROM mappings WHERE id = ?', [id], async function(err) {
    if (err) {
      res.status(500).json({ success: false, error: err.message });
    } else {
      await telegramMonitor.reloadMappings();
      
      res.json({ 
        success: true, 
        message: 'Mapeamento removido com sucesso!',
        deleted: this.changes 
      });
    }
  });
});

router.put('/mappings/:id/toggle', (req, res) => {
  const { id } = req.params;
  const { active } = req.body;

  db.run(
    'UPDATE mappings SET active = ? WHERE id = ?',
    [active ? 1 : 0, id],
    async function(err) {
      if (err) {
        res.status(500).json({ success: false, error: err.message });
      } else {
        await telegramMonitor.reloadMappings();
        
        res.json({ 
          success: true, 
          message: `Mapeamento ${active ? 'ativado' : 'desativado'}!`,
          updated: this.changes 
        });
      }
    }
  );
});

router.get('/logs', (req, res) => {
  const { limit = 50 } = req.query;

  db.all(
    'SELECT * FROM message_logs ORDER BY sent_at DESC LIMIT ?',
    [parseInt(limit)],
    (err, rows) => {
      if (err) {
        res.status(500).json({ success: false, error: err.message });
      } else {
        res.json({ success: true, logs: rows });
      }
    }
  );
});

router.post('/monitoring/toggle', async (req, res) => {
  try {
    const status = telegramMonitor.getStatus();
    
    if (status.isMonitoring) {
      await telegramMonitor.stopMonitoring();
      res.json({ success: true, message: 'Monitoramento pausado', monitoring: false });
    } else {
      await telegramMonitor.startMonitoring();
      res.json({ success: true, message: 'Monitoramento iniciado', monitoring: true });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/queue/status', (req, res) => {
  const status = messageQueue.getQueueStatus();
  res.json({ success: true, queue: status });
});

router.post('/queue/clear', (req, res) => {
  const cleared = messageQueue.clearQueue();
  res.json({ success: true, message: 'Fila limpa', cleared });
});

router.get('/stats', (req, res) => {
  const stats = {};

  db.get('SELECT COUNT(*) as total FROM mappings WHERE active = 1', [], (err, row) => {
    stats.activeMappings = row ? row.total : 0;

    db.get(
      `SELECT COUNT(*) as total FROM message_logs 
       WHERE DATE(sent_at) = DATE('now')`,
      [],
      (err, row) => {
        stats.messagesToday = row ? row.total : 0;

        db.get(
          `SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as success
           FROM message_logs
           WHERE DATE(sent_at) = DATE('now')`,
          [],
          (err, row) => {
            stats.successRate = row && row.total > 0 
              ? ((row.success / row.total) * 100).toFixed(2) 
              : 0;

            res.json({ success: true, stats });
          }
        );
      }
    );
  });
});

module.exports = { router, setDependencies };