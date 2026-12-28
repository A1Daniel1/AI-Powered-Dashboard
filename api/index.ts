import { bootstrap } from '../server/src/bootstrap.js';

// Vercel ejecuta la app de Express como una función. Los datos se cargan una vez por instancia, no en cada solicitud.
export default bootstrap();
