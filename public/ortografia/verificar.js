// Hunspell runs locally, off the editor's main thread. Only dictionary files are fetched.
import { createHunspellFromStrings } from './motor/dist/Hunspell.js';

async function carregar(ext) {
  const resposta = await fetch('./pt/index.' + ext);
  if (!resposta.ok) throw Error('Dicionário indisponível');
  const texto = await resposta.text();
  if (texto.trimStart().startsWith('<')) throw Error('Arquivo de dicionário inválido');
  return texto;
}

async function iniciar() {
  const [aff, dic] = await Promise.all([carregar('aff'), carregar('dic')]);
  const motor = await createHunspellFromStrings(aff, dic);
  if (!motor.testSpelling('palavras')) throw Error('Falha no dicionário');
  motor.addWord('DevPrado');
  self.onmessage = ({ data }) => {
    const erros = data.palavras.filter(p => !motor.testSpelling(p) && !motor.testSpelling(p.toLowerCase()));
    self.postMessage({ id: data.id, erros });
  };
  self.postMessage({ pronto: true });
}
iniciar().catch(() => self.postMessage({ falha: true }));
