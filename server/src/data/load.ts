import fs from 'node:fs';
import path from 'node:path';
import { buildDataset, type Dataset } from './dataset.js';

// Lee todos los CSV de la carpeta. Falla si no queda ninguna lectura: sin datos no hay nada que mostrar.
export function loadDataset(dir: string): Dataset {
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.csv')) : [];
  if (names.length === 0) throw new Error(`No hay archivos CSV en ${dir}`);

  const dataset = buildDataset(names.map((name) => ({ name, content: fs.readFileSync(path.join(dir, name), 'utf8') })));
  if (dataset.readings.length === 0) {
    const { file, reason } = dataset.quality.skipped[0];
    throw new Error(`Ningún CSV de ${dir} tiene lecturas válidas. Por ejemplo, ${file}: ${reason}`);
  }
  return dataset;
}
