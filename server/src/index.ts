import { createApp } from './app.js';
import { config } from './config.js';

createApp().listen(config.port, (error) => {
  if (error) {
    console.error(`No se pudo iniciar en el puerto ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`API en http://localhost:${config.port}`);
});
