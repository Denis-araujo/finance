// Carrega as variáveis de ambiente antes que qualquer outro módulo tente usá-las.
// Em ESM, todos os módulos importados estaticamente são avaliados, em ordem de
// declaração, antes do próprio código de topo do módulo que os importa —
// independentemente da posição textual de uma instrução que não seja import.
// Por isso este arquivo precisa ser um módulo separado, importado primeiro,
// para garantir que process.loadEnvFile() rode antes dos outros imports.
try {
  process.loadEnvFile()
} catch (erro) {
  if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') throw erro
}
