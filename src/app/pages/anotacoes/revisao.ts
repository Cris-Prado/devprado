export interface Sugestao {
  desconhecida?: boolean;
  trecho: string;
  motivo: string;
  faixa: Range;
  substituir: string;
}

const grafias = new Map(Object.entries({
  'acresentar': 'acrescentar', 'acresente': 'acrescente', 'anotacao': 'anotação',
  'anotacoes': 'anotações', 'tambem': 'também', 'nao': 'não', 'voce': 'você',
  'voces': 'vocês', 'possivel': 'possível', 'necessario': 'necessário',
  'necessaria': 'necessária', 'correcao': 'correção', 'informacao': 'informação',
  'informacoes': 'informações', 'portugues': 'português', 'excessao': 'exceção',
  'exceçao': 'exceção', 'excecao': 'exceção', 'concerteza': 'com certeza',
  'derrepente': 'de repente', 'apartir': 'a partir', 'agentee': 'agente',
  'errrado': 'errado', 'erradao': 'erradão', 'escrrita': 'escrita',
  'geito': 'jeito', 'menas': 'menos', 'previlegio': 'privilégio',
  'beneficiente': 'beneficente', 'paralizar': 'paralisar', 'analizar': 'analisar',
  'atrazo': 'atraso', 'atrazado': 'atrasado', 'dificil': 'difícil',
  'facil': 'fácil', 'horario': 'horário', 'reuniao': 'reunião', 'amanha': 'amanhã',
  'obrigatorio': 'obrigatório', 'duvida': 'dúvida', 'problemaas': 'problemas',
  'oque': 'o que', 'muinto': 'muito', 'ezemplo': 'exemplo', 'exenplo': 'exemplo'
}));

// Combine inline spans for analysis, keeping paragraph and list boundaries intact.
export function revisar(editor: HTMLElement, desconhecida?: (palavra: string) => boolean): Sugestao[] {
  const resultados: Sugestao[] = [];
  let texto = '';
  let partes: { no: Text; inicio: number }[] = [];

  function analisar() {
    if (!texto) return;
    let i = 0;
    function ponto(pos: number): [Text, number] {
      while (i + 1 < partes.length && partes[i + 1].inicio <= pos) i++;
      return [partes[i].no, pos - partes[i].inicio];
    }
    function sugerir(pos: number, tamanho: number, motivo: string, substituir: string, incerta = false) {
      const faixa = document.createRange();
      faixa.setStart(...ponto(pos));
      const [fim, offset] = ponto(pos + tamanho - 1);
      faixa.setEnd(fim, offset + 1);
      const trecho = texto.slice(Math.max(0, pos - 18), pos + tamanho + 18).replace(/[ \u00a0]/g, '·');
      resultados.push({ desconhecida: incerta, trecho, faixa, motivo, substituir });
    }
    for (const m of texto.matchAll(/https?:\/\/\S+|\S+@\S+|[ \u00a0]+|[\p{L}\p{M}\d_]+/gu)) {
      const valor = m[0];
      const pos = m.index!;
      if (/^[ \u00a0]/.test(valor)) {
        const manter = pos === 0 || pos + valor.length === texto.length ||
          /^[,.;:!?]/.test(texto.slice(pos + valor.length, pos + valor.length + 1)) ? 0 : 1;
        if (valor.length > manter) sugerir(pos + manter, valor.length - manter, 'Espaço extra', '');
      } else {
        const palavra = grafias.get(valor.toLowerCase());
        if (!palavra) {
          if (/^[\p{L}\p{M}]{2,64}$/u.test(valor) && desconhecida?.(valor.normalize('NFC'))) {
            sugerir(pos, valor.length, 'Verificar “' + valor + '”', '', true);
          }
          continue;
        }
        const ajuste = valor === valor.toUpperCase() ? palavra.toUpperCase()
          : valor[0] === valor[0].toUpperCase() ? palavra[0].toUpperCase() + palavra.slice(1) : palavra;
        sugerir(pos, valor.length, valor + ' → ' + ajuste, ajuste);
      }
    }
    partes = [];
    texto = '';
  }

  function visitar(no: Node) {
    if (no instanceof Text && no.length) {
      partes.push({ no, inicio: texto.length });
      texto += no.data;
      return;
    }
    const bloco = /^(DIV|P|BR|LI|UL|OL)$/.test(no.nodeName);
    if (bloco) analisar();
    no.childNodes.forEach(visitar);
    if (bloco) analisar();
  }
  visitar(editor);
  return resultados;
}
