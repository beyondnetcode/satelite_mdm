import { ENGINES, type Engine } from '../../../domain/database-target.ts';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';

/** Los motores de base de datos, para la vista previa y para «Tablas». */
export const engineOptions = () => ENGINES.map((id) => ({ id, name: T.engines[id] }));
export const engineOf = (value: string): Engine => ENGINES.find((id) => id === value) ?? 'postgresql';
