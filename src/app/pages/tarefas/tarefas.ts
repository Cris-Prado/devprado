import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
type Prioridade='Baixa'|'Média'|'Alta';
interface Tarefa{id:number;titulo:string;descricao:string;dataInicio:string;dataTermino?:string;prioridade:Prioridade;criadaEm?:string;concluidaEm?:string;}
@Component({ changeDetection: ChangeDetectionStrategy.Eager,selector:'app-tarefas',imports:[FormsModule,DatePipe],templateUrl:'./tarefas.html',styleUrl:'./tarefas.css'})
export class Tarefas{
 private readonly storage=inject(WorkspaceStorageService);private storageKey='';
 readonly tarefas=signal<Tarefa[]>([]);readonly aviso=signal('');readonly storageError=signal('');readonly carregando=signal(true);readonly editandoId=signal<number|null>(null);
 titulo='';descricao='';dataInicio='';dataTermino='';prioridade:Prioridade='Média';
 readonly filtroTitulo=signal('');readonly filtroData=signal('');readonly filtroPrioridade=signal('');
 private proximoId=Date.now();
 readonly tarefasFiltradas=computed(()=>{const n=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const q=n(this.filtroTitulo().trim());return this.tarefas().filter(t=>n(t.titulo).includes(q)&&(!this.filtroData()||t.dataInicio===this.filtroData())&&(!this.filtroPrioridade()||t.prioridade===this.filtroPrioridade()));});
 readonly atrasadas=computed(()=>this.tarefasFiltradas().filter(t=>t.dataTermino&&t.dataTermino<new Date().toISOString().slice(0,10)&&!t.concluidaEm));
 readonly emDia=computed(()=>this.tarefasFiltradas().filter(t=>!this.atrasadas().some(a=>a.id===t.id)));
 constructor(){void this.load();}
 async load(){this.carregando.set(true);try{this.storageKey=await this.storage.organizationKey('devprado-tarefas');const items=await this.storage.load<Tarefa[]>(this.storageKey,[]);if(!Array.isArray(items)||!items.every(t=>t&&Number.isSafeInteger(t.id)&&typeof t.titulo==='string'&&typeof t.descricao==='string'&&typeof t.dataInicio==='string'&&['Baixa','Média','Alta'].includes(t.prioridade)))throw new Error('Formato de tarefas inválido.');this.tarefas.set(items);this.proximoId=Math.max(Date.now(),...items.map(t=>t.id+1));this.storageError.set('');}catch(e){this.storageError.set(e instanceof Error?e.message:'Não foi possível carregar tarefas.');}finally{this.carregando.set(false);}}
 editar(t:Tarefa,f:NgForm){this.editandoId.set(t.id);this.titulo=t.titulo;this.descricao=t.descricao;this.dataInicio=t.dataInicio;this.dataTermino=t.dataTermino??'';this.prioridade=t.prioridade;f.resetForm({titulo:this.titulo,descricao:this.descricao,dataInicio:this.dataInicio,dataTermino:this.dataTermino,prioridade:this.prioridade});}
 cancelarEdicao(f?:NgForm){this.editandoId.set(null);this.titulo='';this.descricao='';this.dataInicio='';this.dataTermino='';this.prioridade='Média';f?.resetForm({titulo:'',descricao:'',dataInicio:'',dataTermino:'',prioridade:'Média'});}
 limparFiltros(){this.filtroTitulo.set('');this.filtroData.set('');this.filtroPrioridade.set('');}
 async excluir(id:number,f?:NgForm){const item=this.tarefas().find(t=>t.id===id);if(!item)return;const next=this.tarefas().filter(t=>t.id!==id);try{await this.storage.save(this.storageKey,next);this.tarefas.set(next);if(this.editandoId()===id)this.cancelarEdicao(f);this.storageError.set('');this.aviso.set('Tarefa '+item.titulo+' excluída.');}catch(e){this.storageError.set(e instanceof Error?e.message:'Não foi possível excluir.');}}
 async adicionar(f:NgForm){if(f.invalid||!this.titulo.trim()||!this.descricao.trim()||this.carregando())return;const editing=this.editandoId();const old=this.tarefas().find(t=>t.id===editing);const task:Tarefa={id:editing??this.proximoId++,titulo:this.titulo.trim(),descricao:this.descricao.trim(),dataInicio:this.dataInicio,dataTermino:this.dataTermino||undefined,prioridade:this.prioridade,criadaEm:old?.criadaEm??(editing===null?new Date().toISOString():undefined),concluidaEm:old?.concluidaEm};const next=editing===null?[task,...this.tarefas()]:this.tarefas().map(t=>t.id===editing?task:t);try{await this.storage.save(this.storageKey,next);this.tarefas.set(next);this.storageError.set('');this.aviso.set(editing===null?'Tarefa adicionada e sincronizada.':'Tarefa atualizada e sincronizada.');this.cancelarEdicao(f);}catch(e){this.storageError.set(e instanceof Error?e.message:'Não foi possível salvar no banco de dados.');}}
}