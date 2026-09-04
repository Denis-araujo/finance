// Load environment variables before any other modules try to use them.
// In ESM, imports are hoisted, so this must be a separate module that's
// imported first to ensure process.loadEnvFile() executes before other imports.
try {
  process.loadEnvFile()
} catch (erro) {
  if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') throw erro
}
