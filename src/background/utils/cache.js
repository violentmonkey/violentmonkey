import initCache from '@/common/cache';
import { addOwnCommands } from './init';

const cache = initCache({
  lifetime: 5 * 60 * 1000,
});

addOwnCommands({
  CachePop: key => cache.pop(key) || null,
});

export default cache;
