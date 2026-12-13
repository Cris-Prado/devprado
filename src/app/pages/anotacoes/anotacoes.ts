import { revisar, type Sugestao } from "./revisao";
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, ViewChild, inject, signal } from '@angular/core';
import { SupabaseService } from '../../core/services/supabase';
import { AuthService } from '../../core/services/auth';

interface Note { id: string; updated_at?: string; title: string; body: string }

// Rebuild only editor elements and their supported styles, without HTML attributes or handlers.
function restore(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html;
  function copy(source: Node, target: Node) {
    for (const child of Array.from(source.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        target.appendChild(document.createTextNode(child.textContent ?? ''));
      } else if (child instanceof HTMLElement && /^(DIV|P|BR|SPAN|B|STRONG|I|EM|U|UL|OL|LI|FONT)$/.test(child.tagName)) {
        const el = document.createElement(child.tagName);
        for (const key of ['color','background-color','font-weight','font-style','text-decoration-line','text-align','list-style-type']) {
          el.style.setProperty(key, child.style.getPropertyValue(key));
        }
        if (child.hasAttribute('align')) el.style.textAlign = child.getAttribute('align')!;
        if (child.hasAttribute('color')) el.style.color = child.getAttribute('color')!;
        copy(child, target.appendChild(el));
      }
    }
  }
  const result = document.createDocumentFragment();
  copy(template.content, result);
  return result;
}

@Component({
  selector: 'app-anotacoes',
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './anotacoes.html',
  styleUrl: './anotacoes.css'
})
export class Anotacoes {
  private db = inject(SupabaseService).client;
  private auth = inject(AuthService);
  private generation = this.auth.generation;
  private owner = '';
  list = false;
  revisando = false;
  readonly sugestoes = signal<Sugestao[]>([]);

  revisarTexto() {
    this.revisando = !this.revisando;
    this.atualizarRevisao();
  }

  private timerRevisao?: ReturnType<typeof setTimeout>;

  private motor?: Worker;
  private revisaoId = 0;
  readonly dicionario = signal<'carregando' | 'pronto' | 'falha'>('carregando');

  private iniciarDicionario() {
    const falha = () => {
      this.motor?.terminate();
      this.motor = undefined;
      this.buscando.set(false);
      this.dicionario.set('falha');
    };
    try {
      this.motor = new Worker(new URL('ortografia/verificar.js?v=2', document.baseURI), { type: 'module' });
      this.motor.onerror = falha;
      this.motor.onmessage = ({ data }) => {
        if (data.tipo === 'sugerir') {
          if (data.id === this.pedido) {
            this.opcoes.set(data.opcoes);
            this.buscando.set(false);
          }
          return;
        }
        if (data.falha) return falha();
        if (data.pronto) {
          this.dicionario.set('pronto');
          this.atualizarRevisao();
        } else if (data.id === this.revisaoId) {
          this.atualizarRevisao(new Set<string>(data.erros));
        }
      };
    } catch { falha(); }
  }

  private atualizarRevisao(erros?: Set<string>) {
    clearTimeout(this.timerRevisao);
    const id = ++this.revisaoId;
    const palavrasUnicas = new Set<string>();
    const achados = revisar(this.editor.nativeElement, palavra => {
      if (erros) return erros.has(palavra);
      palavrasUnicas.add(palavra);
      return false;
    });
    if (!erros && palavrasUnicas.size && this.dicionario() === 'pronto') {
      this.motor?.postMessage({ id, palavras: [...palavrasUnicas] });
    }
    this.marcadas = achados.filter(item => item.substituir || item.desconhecida);
    this.sugestoes.set(this.revisando ? achados : []);
    // The overlay never becomes part of the note HTML or the undo history.
    if (typeof Highlight === 'undefined' || !CSS.highlights) return;
    const palavras = new Highlight();
    for (const item of achados) {
      if (item.substituir || item.desconhecida) palavras.add(item.faixa);
    }
    CSS.highlights.set('devprado-grafia', palavras);
  }

  @ViewChild('menuGrafia', { static: true }) menuGrafia!: ElementRef<HTMLElement>;
  private marcadas: Sugestao[] = [];
  private alvo?: Sugestao;
  private pedido = 0;
  readonly opcoes = signal<string[]>([]);
  readonly buscando = signal(false);

  @HostListener('window:resize')
  fecharMenu() {
    this.pedido++;
    this.alvo = undefined;
    const menu = this.menuGrafia?.nativeElement;
    if (menu?.matches(':popover-open')) menu.hidePopover();
  }

  clicarPalavra(event: MouseEvent) {
    this.fecharMenu();
    if (!window.getSelection()?.isCollapsed) return;
    for (const item of this.marcadas) {
      const rect = Array.from(item.faixa.getClientRects()).find(r =>
        event.clientX >= r.left && event.clientX <= r.right &&
        event.clientY >= r.top - 1 && event.clientY <= r.bottom + 3);
      if (!rect || item.faixa.collapsed) continue;
      const palavra = item.faixa.toString().normalize('NFC');
      this.alvo = item;
      this.opcoes.set(item.substituir ? [item.substituir] : []);
      this.buscando.set(this.dicionario() === 'pronto');
      if (this.buscando()) {
        this.motor?.postMessage({ tipo: 'sugerir', id: this.pedido, palavra, preferida: item.substituir });
      }
      const menu = this.menuGrafia.nativeElement;
      menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 228)) + 'px';
      menu.style.top = Math.max(8, rect.bottom + 184 < window.innerHeight ? rect.bottom + 7 : rect.top - 178) + 'px';
      menu.showPopover();
      return;
    }
  }

  substituirPalavra(texto: string) {
    const item = this.alvo;
    this.fecharMenu();
    if (item && !item.faixa.collapsed) {
      this.corrigir({ ...item, desconhecida: false, substituir: texto });
    }
  }

  ngOnDestroy() {
    this.motor?.terminate();
    clearTimeout(this.timerRevisao);
    CSS.highlights?.delete('devprado-grafia');
  }

  selecionar(item: Sugestao) {
    this.editor.nativeElement.focus();
    const selecao = window.getSelection();
    selecao?.removeAllRanges();
    selecao?.addRange(item.faixa);
    this.remember();
  }

  corrigir(item: Sugestao) {
    this.selecionar(item);
    if (item.desconhecida) return;
    if (!this.editor.nativeElement.contains(item.faixa.commonAncestorContainer) || item.faixa.collapsed) return;
    if (item.substituir) {
      document.execCommand('insertText', false, item.substituir);
    } else {
      // Browser deletion can swallow the adjacent separator across formatted spans.
      item.faixa.deleteContents();
      this.changed();
    }
    this.atualizarRevisao();
  }

  private table() {
    if (!this.auth.isCurrent(this.generation) || this.auth.user()?.id !== this.owner) {
      throw new Error('Sessão alterada');
    }
    return this.db.from('personal_notes');
  }

  private blank(): Note {
    return { id: crypto.randomUUID(), title: '', body: '' };
  }

  @ViewChild('editor', { static: true }) editor!: ElementRef<HTMLElement>;

  private range?: Range;
  notes: Note[] = [];
  index = 0;
  ready = signal(false);
  saving = signal(false);
  status = signal('Carregando…');
  dirty = false;

  async ngOnInit() {
    this.iniciarDicionario();
    try {
      await this.auth.ready;
      this.owner = this.auth.user()!.id;
      const { data, error } = await this.table().select('id,title,body,updated_at')
        .eq('user_id', this.owner).order('updated_at', { ascending: false });
      if (error || !this.auth.isCurrent(this.generation)) throw error;
      this.notes = data;
      if (!this.notes.length) this.notes.push(this.blank());
      this.open(0);
      this.ready.set(true);
      this.status.set('');
    } catch {
      this.status.set('Erro ao carregar as anotações. Recarregue a página.');
    }
  }

  open(index: number) {
    this.fecharMenu();
    this.range = undefined;
    this.list = false;
    this.index = index;
    this.editor.nativeElement.replaceChildren(restore(this.notes[index].body));
    this.atualizarRevisao();
  }

  create() {
    if (this.saving()) return;
    if (!this.notes[0]?.updated_at && !this.dirty) { this.open(0); return; }
    this.notes.unshift(this.blank());
    this.open(0);
    this.changed();
    this.editor.nativeElement.focus();
  }

  changed() {
    this.fecharMenu();
    this.revisaoId++;
    if (this.revisando) {
      this.atualizarRevisao();
    } else {
      clearTimeout(this.timerRevisao);
      this.timerRevisao = setTimeout(() => this.atualizarRevisao(), 200);
    }
    this.notes[this.index].body = this.editor.nativeElement.innerHTML;
    this.pending.add(this.notes[this.index].id);
    this.dirty = true;
    this.status.set('Alterações pendentes');
  }

  private pending = new Set<string>();

  async save() {
    if (this.saving() || !this.dirty) return;
    this.saving.set(true);
    this.status.set('Salvando…');
    try {
      for (const note of this.notes.filter(n => this.pending.has(n.id))) {
        const values = { title: note.title, body: note.body, updated_at: new Date().toISOString() };
        const op = note.updated_at
          ? this.table().update(values).eq('user_id', this.owner).eq('id', note.id).eq('updated_at', note.updated_at)
          : this.table().insert({ ...values, id: note.id, user_id: this.owner });
        const { data, error } = await op.select('updated_at').single();
        if (error || !data) throw error;
        note.updated_at = data.updated_at;
        if (values.title === note.title && values.body === note.body) this.pending.delete(note.id);
      }
      this.dirty = this.pending.size > 0;
      this.status.set(this.dirty ? 'Alterações pendentes' : 'Salvo');
    } catch {
      this.status.set('Falha ao salvar. Confira a conexão ou se a nota mudou em outro dispositivo.');
    } finally {
      this.saving.set(false);
    }
  }

  async remove(note: Note) {
    if (this.saving() || !confirm('Excluir definitivamente “' + (note.title.trim() || 'Sem título') + '”?')) return;
    this.saving.set(true);
    try {
      if (note.updated_at) {
        const { error } = await this.table().delete().eq('user_id', this.owner)
          .eq('id', note.id).eq('updated_at', note.updated_at).select('id').single();
        if (error) throw error;
      }
      const active = this.notes[this.index];
      this.pending.delete(note.id);
      this.notes = this.notes.filter(n => n !== note);
      if (!this.notes.length) this.notes.push(this.blank());
      this.open(Math.max(0, this.notes.indexOf(active)));
      this.list = true;
      this.dirty = this.pending.size > 0;
      this.status.set(this.dirty ? 'Alterações pendentes' : 'Anotação excluída');
    } catch {
      this.status.set('Não foi possível excluir. Verifique se a nota mudou em outro dispositivo.');
    } finally {
      this.saving.set(false);
    }
  }

  canLeave() {
    return !(this.dirty || this.saving()) || confirm('Há alterações sem confirmação de salvamento. Sair mesmo assim?');
  }

  @HostListener('window:beforeunload', ['$event'])
  warn(event: BeforeUnloadEvent) {
    if (this.dirty || this.saving()) event.preventDefault();
  }

  @HostListener('document:selectionchange')
  remember() {
    const selection = window.getSelection();
    if (selection?.rangeCount && this.editor.nativeElement.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      this.range = selection.getRangeAt(0).cloneRange();
    }
  }

  format(command: string, value = '') {
    const editor = this.editor.nativeElement;
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return;
    if (this.range && editor.contains(this.range.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(this.range);
    }
    if (!editor.contains(selection.anchorNode)) return;
    document.execCommand('styleWithCSS', false, 'true');
    if (command === 'ordered') {
      const current = selection.anchorNode?.parentElement?.closest('ol');
      if (current && (current.style.listStyleType || 'decimal') !== value) {
        current.style.listStyleType = value;
      } else {
        document.execCommand('insertOrderedList');
        const list = selection.anchorNode?.parentElement?.closest('ol');
        if (!current && list) list.style.listStyleType = value;
      }
    } else {
      document.execCommand(command, false, value);
    }
    this.remember();
    this.changed();
  }

  paste(event: ClipboardEvent) {
    event.preventDefault();
    this.remember();
    this.format('insertText', event.clipboardData?.getData('text/plain') ?? '');
  }
}
