import { bootstrap } from './bootstrap.js';
import { config } from './config.js';

bootstrap().listen(config.port, (error) => {
  if (error) {
    console.error(`No se pudo iniciar en el puerto ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`API en http://localhost:${config.port}`);
});
