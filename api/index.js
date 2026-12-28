// Vercel ejecuta la app de Express como una función. Importa el server ya compilado por `npm run build`.
// Los datos se cargan una vez por instancia, no en cada solicitud.
import { bootstrap } from '../server/dist/bootstrap.js';

export default bootstrap();
