module.exports = {
  apps: [
    {
      name: 'telegram-whatsapp-bridge',
      script: './src/index.js',
      
      // Configurações de Instância
      instances: 1,
      exec_mode: 'fork',
      
      // Auto Restart
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      
      // Logs
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      log_file: './logs/combined.log',
      time: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      
      // Variáveis de Ambiente
      env: {
        NODE_ENV: 'production',
        PORT: 3010
      },
      
      // Restart Delays
      min_uptime: '10s',
      max_restarts: 10,
      restart_delay: 4000,
      
      // Graceful Shutdown
      kill_timeout: 5000,
      wait_ready: true,
      listen_timeout: 10000,
      
      // Configurações de Erro
      exp_backoff_restart_delay: 100,
      
      // Merge logs
      merge_logs: true,
      
      // Cron restart (opcional - reinicia todo dia às 3h da manhã)
      cron_restart: '0 3 * * *',
      
      // Source map support
      source_map_support: true,
      
      // Ignora watch nestas pastas
      ignore_watch: [
        'node_modules',
        'logs',
        'data',
        '.git'
      ]
    }
  ]
};
