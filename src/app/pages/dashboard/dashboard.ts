import { FormsModule } from '@angular/forms';
import { isOpenTicket, ticketPhase } from '../../core/models/support-ticket';
import { formatDuration, GroupField, groupTickets, ReportTicket, ticketTimings } from './ticket-report';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
interface Column{id:string;name:string;}interface Board{columns:Column[];positions:Record<string,string>;}
type Status='pending'|'progress'|'late'|'done'|'other';
@Component({ changeDetection: ChangeDetectionStrategy.Eager,selector:'app-dashboard',imports:[FormsModule],templateUrl:'./dashboard.html',styleUrl:'./dashboard.css'})
export class Dashboard{
 private readonly storage=inject(WorkspaceStorageService);
 readonly counts=signal<Record<Status,number>>({pending:0,progress:0,late:0,done:0,other:0});
 readonly tickets = signal<ReportTicket[]>([]);
 readonly ticketCounts = computed(() => ({
   total: this.tickets().length,
   open: this.tickets().filter(isOpenTicket).length,
   closed: this.tickets().filter(ticket => ticketPhase(ticket) === 'resolved').length,
 }));
 readonly timings = computed(() => ticketTimings(this.tickets()));
 readonly groupField = signal<GroupField>('setor');
 readonly ticketGroups = computed(() => groupTickets(this.tickets(), this.groupField()));
 readonly formatDuration = formatDuration;
 readonly error=signal('');
 readonly total=computed(()=>Object.values(this.counts()).reduce((a,b)=>a+b,0));
 readonly cards=computed(()=>[{status:'pending',label:'Pendentes',count:this.counts().pending},{status:'progress',label:'Em andamento',count:this.counts().progress},{status:'late',label:'Atrasadas',count:this.counts().late},{status:'done',label:'Concluídas',count:this.counts().done}]);
 constructor(){void this.load();}
 async load(){try{const tasksKey=await this.storage.organizationKey('devprado-tarefas');const boardKey=await this.storage.organizationKey('devprado-kanban');const ticketKey=await this.storage.organizationKey('devprado-chamados');
 const [tasks,board,tickets]=await Promise.all([this.storage.load<Array<{id:number;dataTermino?:string;concluidaEm?:string}>>(tasksKey,[]),this.storage.load<Board>(boardKey,{columns:[{id:'pending',name:'Pendente'}],positions:{}}),this.storage.load<ReportTicket[]>(ticketKey,[])]);
 if(!Array.isArray(tasks)||!board||!Array.isArray(board.columns)||!Array.isArray(tickets))throw new Error('Dados inválidos.');
 const c:Record<Status,number>={pending:0,progress:0,late:0,done:0,other:0};const today=new Date().toISOString().slice(0,10);
 for(const t of tasks){const col=board.columns.find(x=>x.id===(board.positions[String(t.id)]??board.columns[0].id));const status=col?this.statusFor(col):'pending';if(status==='done'||t.concluidaEm)c.done++;else if(t.dataTermino&&t.dataTermino<today)c.late++;else c[status]++;}
 this.counts.set(c);this.tickets.set(tickets);this.error.set('');
 }catch(e){this.error.set(e instanceof Error?e.message:'Não foi possível carregar o relatório do banco de dados.');}}
 private statusFor(c:Column):Status{if(['pending','progress','done'].includes(c.id))return c.id as Status;const n=c.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();if(/^atrasad[oa]s?$/.test(n))return'late';if(/^concluid[oa]s?$/.test(n))return'done';if(/^pendentes?$/.test(n))return'pending';if(['em andamento','em analise'].includes(n))return'progress';return'other';}
}