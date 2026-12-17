// Loads the TypeScript generator through Vite's module runner (no extra dependency).
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const { module } = await runnerImport(fileURLToPath(import.meta.resolve('./main.ts')));
module.main(process.argv.slice(2));
