// Gera o retrato de um site pela linha de comando, sem banco e sem cPanel (só o que é público).
// Uso: npm run retrato -w server -- https://www.exemplo.com.br [pasta-de-saida] [caminho/do/.htaccess]
// Grava retrato.json (para a plataforma) e retrato.md (para ler).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gerarRetrato } from "./lib/retratoSite.js";
import { retratoEmMarkdown } from "./lib/retrato.js";

const [dominio, saida = ".", htaccessArq] = process.argv.slice(2);
if (!dominio || !/^https?:\/\//.test(dominio)) {
  console.error("Uso: npm run retrato -w server -- https://www.exemplo.com.br [pasta-de-saida] [.htaccess]");
  process.exit(1);
}
const htaccess = htaccessArq ? await readFile(htaccessArq, "utf8") : null;
const r = await gerarRetrato({ dominio, htaccess });
await mkdir(saida, { recursive: true });
await writeFile(path.join(saida, "retrato.json"), JSON.stringify(r, null, 2));
await writeFile(path.join(saida, "retrato.md"), retratoEmMarkdown(r));
console.log(`${r.paginas.length} páginas. Avisos: ${r.avisos.length}. Gravado em ${path.resolve(saida)}`);
