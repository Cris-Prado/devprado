import { ChangeDetectionStrategy, Component, ElementRef, HostListener, ViewChild, inject, signal } from '@angular/core';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';

interface Note { title: string; body: string }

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
  private storage = inject(WorkspaceStorageService);
  @ViewChild('editor', { static: true }) editor!: ElementRef<HTMLElement>;
  private key = '';
  private range?: Range;
  notes: Note[] = [];
  index = 0;
  ready = signal(false);
  saving = signal(false);
  status = signal('Carregando…');
  dirty = false;

  async ngOnInit() {
    try {
      this.key = await this.storage.userKey('anotacoes');
      this.notes = await this.storage.load<Note[]>(this.key, []);
      if (!this.notes.length) this.notes.push({ title: '', body: '' });
      this.open(0);
      this.ready.set(true);
      this.status.set('');
    } catch {
      this.status.set('Erro ao carregar as anotações. Recarregue a página.');
    }
  }

  open(index: number) {
    this.range = undefined;
    this.index = index;
    this.editor.nativeElement.replaceChildren(restore(this.notes[index].body));
  }

  create() {
    this.notes.unshift({ title: '', body: '' });
    this.open(0);
    this.changed();
    this.editor.nativeElement.focus();
  }

  changed() {
    this.notes[this.index].body = this.editor.nativeElement.innerHTML;
    this.dirty = true;
    this.status.set('Alterações pendentes');
  }

  async save() {
    if (this.saving() || !this.dirty) return;
    this.saving.set(true);
    this.status.set('Salvando…');
    this.dirty = false;
    try {
      await this.storage.save(this.key, structuredClone(this.notes));
      if (!this.dirty) this.status.set('Salvo');
    } catch {
      this.dirty = true;
      this.status.set('Falha ao salvar. Tente novamente.');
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
