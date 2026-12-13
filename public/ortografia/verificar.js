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
    if (data.tipo === 'sugerir') {
      const original = data.palavra;
      const opcoes = new Set();
      const incluir = texto => {
        if (original === original.toUpperCase()) texto = texto.toUpperCase();
        else if (original[0] === original[0].toUpperCase()) texto = texto[0].toUpperCase() + texto.slice(1);
        if (texto !== original && opcoes.size < 3) opcoes.add(texto);
      };
      if (data.preferida) incluir(data.preferida);
      // Try accidental repeats and extra keystrokes before more distant matches.
      const curta = original.replace(/(\p{L})\1{2,}/gu, '$1$1');
      for (const base of new Set([curta, original])) {
        if (base.length < 4) continue;
        if (base !== original && motor.testSpelling(base)) incluir(base);
        for (let i = base.length - 1; i >= 0 && opcoes.size < 3; i--) {
          const candidata = base.slice(0, i) + base.slice(i + 1);
          if (motor.testSpelling(candidata)) incluir(candidata);
        }
      }
      if (opcoes.size < 3) {
        for (const texto of motor.getSpellingSuggestions(original)) incluir(texto);
      }
      self.postMessage({ tipo: 'sugerir', id: data.id, opcoes: [...opcoes] });
      return;
    }
    const erros = data.palavras.filter(p => !motor.testSpelling(p) && !motor.testSpelling(p.toLowerCase()));
    self.postMessage({ id: data.id, erros });
  };
  self.postMessage({ pronto: true });
}
iniciar().catch(() => self.postMessage({ falha: true }));
