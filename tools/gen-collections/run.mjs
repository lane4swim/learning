// Loads the TypeScript generator through Vite's module runner (no extra dependency).
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const { module } = await runnerImport(fileURLToPath(import.meta.resolve('./main.ts')));
await module.main();
