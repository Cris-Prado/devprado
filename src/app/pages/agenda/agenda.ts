import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
interface AgendaItem{id:string;data:string;hora:string;titulo:string;descricao:string;feito:boolean;concluidoEm?:string;}
interface Task{id:number;titulo:string;dataInicio:string;dataTermino?:string;concluidaEm?:string;}
interface Ticket{id:string;titulo:string;createdAt:string;status:string;}
@Component({selector:'app-agenda',imports:[FormsModule,DatePipe],templateUrl:'./agenda.html',styleUrl:'./agenda.css'})
export class Agenda{
 private readonly storage=inject(WorkspaceStorageService);private key='';
 readonly items=signal<AgendaItem[]>([]);readonly tasks=signal<Task[]>([]);readonly tickets=signal<Ticket[]>([]);
 readonly selectedDate=signal(new Date().toISOString().slice(0,10));readonly error=signal('');readonly notice=signal('');
 titulo='';descricao='';hora='09:00';
 readonly itemsOfDay=computed(()=>this.items().filter(x=>x.data===this.selectedDate()).sort((a,b)=>a.hora.localeCompare(b.hora)));
 readonly tasksOfDay=computed(()=>this.tasks().filter(t=>t.dataInicio<=this.selectedDate()&&(!t.dataTermino||t.dataTermino>=this.selectedDate())));
 readonly ticketsOfDay=computed(()=>this.tickets().filter(t=>t.createdAt.slice(0,10)===this.selectedDate()));
 readonly completedHistory=computed(()=>this.items().filter(x=>x.feito&&x.data===this.selectedDate()).sort((a,b)=>(b.concluidoEm??'').localeCompare(a.concluidoEm??'')).slice(0,30));
 constructor(){void this.load();}
 async load(){try{this.key=await this.storage.organizationKey('devprado-agenda');const taskKey=await this.storage.organizationKey('devprado-tarefas');const ticketKey=await this.storage.organizationKey('devprado-chamados');const [items,tasks,tickets]=await Promise.all([this.storage.load<AgendaItem[]>(this.key,[]),this.storage.load<Task[]>(taskKey,[]),this.storage.load<Ticket[]>(ticketKey,[])]);this.items.set(items);this.tasks.set(tasks);this.tickets.set(tickets);this.error.set('');}catch(e){this.error.set(e instanceof Error?e.message:'Não foi possível carregar a agenda.');}}
 async add(){if(!this.titulo.trim())return;const item:AgendaItem={id:crypto.randomUUID(),data:this.selectedDate(),hora:this.hora,titulo:this.titulo.trim(),descricao:this.descricao.trim(),feito:false};const next=[item,...this.items()];try{await this.storage.save(this.key,next);this.items.set(next);this.titulo='';this.descricao='';this.notice.set('Atividade adicionada à agenda.');}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao salvar atividade.');}}
 async toggle(item:AgendaItem){const next=this.items().map(x=>x.id===item.id?{...x,feito:!x.feito,concluidoEm:!x.feito?new Date().toISOString():undefined}:x);try{await this.storage.save(this.key,next);this.items.set(next);}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao atualizar atividade.');}}
 async remove(item:AgendaItem){const next=this.items().filter(x=>x.id!==item.id);try{await this.storage.save(this.key,next);this.items.set(next);}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao excluir atividade.');}}
 today(){this.selectedDate.set(new Date().toISOString().slice(0,10));}
 changeDay(delta:number){const d=new Date(this.selectedDate()+'T12:00:00');d.setDate(d.getDate()+delta);this.selectedDate.set(d.toISOString().slice(0,10));}
}