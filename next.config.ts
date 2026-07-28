import type { NextConfig } from "next";

/**
 * O diretório de build é configurável por variável de ambiente para que o
 * servidor do E2E possa rodar ao mesmo tempo que um `npm run dev` aberto.
 *
 * O Next 16 impede dois dev servers no mesmo projeto através de um lock em
 * `<distDir>/lock` — a checagem é por diretório de build, não por porta, então
 * só trocar a porta não basta. Com distDirs distintos os dois convivem, e o
 * E2E deixa de depender de o desenvolvedor ter fechado o servidor manual.
 */
const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default nextConfig;
