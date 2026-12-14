import { build } from './build.js';
import { listen, preview } from './local.js';

await build();
listen(preview, 4173);
