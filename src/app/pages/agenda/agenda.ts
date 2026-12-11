import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { localDateKey, recordDay } from '../../core/models/local-date';
import { SupportTicket } from '../../core/models/support-ticket';
import { AgendaItem, AgendaTask, calendarEvents } from './calendar-events';

type Ticket = Pick<SupportTicket, 'id' | 'titulo' | 'status' | 'createdAt' | 'resolucao' | 'encerradoEm' | 'agendadoPara'>;
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

@Component({ changeDetection: ChangeDetectionStrategy.Eager,selector:'app-agenda',imports:[FormsModule,DatePipe],templateUrl:'./agenda.html',styleUrl:'./agenda.css'})
export class Agenda{
 private readonly storage=inject(WorkspaceStorageService);private key='';
 readonly items=signal<AgendaItem[]>([]);readonly tasks=signal<AgendaTask[]>([]);readonly tickets=signal<Ticket[]>([]);
 readonly selectedDate=signal(localDateKey());readonly error=signal('');readonly notice=signal('');
 readonly view = signal<'agenda' | 'calendar'>('agenda');
 readonly month = signal(localDateKey().slice(0, 7));
 readonly calendarDay = signal(localDateKey());
 readonly weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
 readonly monthLabel = computed(() => monthFormatter.format(new Date(this.month() + '-01T12:00:00')));
 readonly eventIndex = computed(() => calendarEvents(this.items(), this.tasks(), this.tickets()));
 readonly selectedEvents = computed(() => this.eventIndex().get(this.calendarDay()) ?? []);
 readonly calendarDays = computed(() => {
   const first = new Date(this.month() + '-01T12:00:00');
   const offset = (first.getDay() + 6) % 7;
   return Array.from({ length: 42 }, (_, index) => {
     const date = new Date(first.getFullYear(), first.getMonth(), index - offset + 1, 12);
     const key = localDateKey(date);
     return { key, number: date.getDate(), inMonth: key.startsWith(this.month()), count: this.eventIndex().get(key)?.length ?? 0 };
   });
 });
 titulo='';descricao='';hora='09:00';
 readonly itemsOfDay=computed(()=>this.items().filter(x=>x.data===this.selectedDate()).sort((a,b)=>a.hora.localeCompare(b.hora)));
 readonly tasksOfDay=computed(()=>this.tasks().filter(t=>t.dataInicio<=this.selectedDate()&&(!t.dataTermino||t.dataTermino>=this.selectedDate())));
 readonly ticketsOfDay=computed(()=>this.tickets().filter(t=>recordDay(t.createdAt)===this.selectedDate()));
 readonly completedHistory=computed(()=>this.items().filter(x=>x.feito&&x.data===this.selectedDate()).sort((a,b)=>(b.concluidoEm??'').localeCompare(a.concluidoEm??'')).slice(0,30));
 constructor(){void this.load();}
 async load(){try{this.key=await this.storage.organizationKey('devprado-agenda');const taskKey=await this.storage.organizationKey('devprado-tarefas');const ticketKey=await this.storage.organizationKey('devprado-chamados');const [items,tasks,tickets]=await Promise.all([this.storage.load<AgendaItem[]>(this.key,[]),this.storage.load<AgendaTask[]>(taskKey,[]),this.storage.load<Ticket[]>(ticketKey,[])]);this.items.set(items);this.tasks.set(tasks);this.tickets.set(tickets);this.error.set('');}catch(e){this.error.set(e instanceof Error?e.message:'Não foi possível carregar a agenda.');}}
 async add(){if(!this.key||!this.selectedDate()||!this.titulo.trim()||!this.hora)return;const item:AgendaItem={id:crypto.randomUUID(),data:this.selectedDate(),hora:this.hora,titulo:this.titulo.trim(),descricao:this.descricao.trim(),feito:false};const next=[item,...this.items()];try{await this.storage.save(this.key,next);this.items.set(next);this.titulo='';this.descricao='';this.notice.set('Atividade adicionada à agenda.');}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao salvar atividade.');}}
 async toggle(item:AgendaItem){const next=this.items().map(x=>x.id===item.id?{...x,feito:!x.feito,concluidoEm:!x.feito?new Date().toISOString():undefined}:x);try{await this.storage.save(this.key,next);this.items.set(next);}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao atualizar atividade.');}}
 async remove(item:AgendaItem){const next=this.items().filter(x=>x.id!==item.id);try{await this.storage.save(this.key,next);this.items.set(next);}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao excluir atividade.');}}
 today(){this.selectedDate.set(localDateKey());}
 openCalendar(): void {
   const date = this.selectedDate() || localDateKey();
   this.selectCalendarDay(date);
   this.view.set('calendar');
 }
 selectCalendarDay(date: string): void {
   this.calendarDay.set(date);
   this.month.set(date.slice(0, 7));
 }
 changeMonth(delta: number): void {
   const first = new Date(this.month() + '-01T12:00:00');
   first.setMonth(first.getMonth() + delta);
   this.selectCalendarDay(localDateKey(first));
 }
 calendarToday(): void {
   this.selectCalendarDay(localDateKey());
 }
 openAgendaDay(): void {
   this.selectedDate.set(this.calendarDay());
   this.view.set('agenda');
 }
 changeDay(delta:number){const d=new Date((this.selectedDate() || localDateKey())+'T12:00:00');d.setDate(d.getDate()+delta);this.selectedDate.set(localDateKey(d));}
}