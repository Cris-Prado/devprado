import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';

type TicketStatus = 'Aberto' | 'Em contato' | 'Em atendimento' | 'Aguardando usuário' | 'Aguardando terceiro' | 'Resolvido' | 'Fechado' | 'Cancelado';
type Priority = 'Crítica' | 'Alta' | 'Média' | 'Baixa';
interface Ticket {
  id: string; createdAt: string; solicitante: string; empresa: string; setor: string;
  canal: string; tipo: string; categoria: string; titulo: string; descricao: string;
  prioridade: Priority; responsavel: string; status: TicketStatus; primeiroContato: string;
  inicioAtendimento: string; resolucao: string; solucao: string; observacoes: string;
}
const empty = () => ({ solicitante:'', empresa:'', setor:'', canal:'Presencial', tipo:'Incidente', categoria:'', titulo:'', descricao:'', prioridade:'Média' as Priority, responsavel:'', status:'Aberto' as TicketStatus, solucao:'', observacoes:'' });
@Component({ selector:'app-chamados', imports:[FormsModule, DatePipe], templateUrl:'./chamados.html', styleUrl:'./chamados.css' })
export class Chamados {
  private readonly storage=inject(WorkspaceStorageService);
  readonly settings=inject(WorkspaceSettingsService);
  private key=''; readonly tickets=signal<Ticket[]>([]); readonly loading=signal(true);
  readonly error=signal(''); readonly notice=signal(''); readonly editing=signal<string|null>(null);
  form=empty(); readonly search=signal(''); readonly statusFilter=signal('');
  readonly filtered=computed(()=>this.tickets().filter(t=>(!this.statusFilter()||t.status===this.statusFilter()) &&
    (t.titulo+' '+t.solicitante+' '+t.id).toLocaleLowerCase().includes(this.search().toLocaleLowerCase())));
  readonly openCount=computed(()=>this.tickets().filter(t=>!['Resolvido','Fechado','Cancelado'].includes(t.status)).length);
  constructor(){void this.load();}
  async load(){this.loading.set(true);try{await this.settings.load();this.key=await this.storage.organizationKey('devprado-chamados');const data=await this.storage.load<Ticket[]>(this.key,[]);
    if(!Array.isArray(data))throw new Error('Formato de chamados inválido.');this.tickets.set(data);this.error.set('');
  }catch(e){this.error.set(e instanceof Error?e.message:'Falha ao carregar chamados.');}finally{this.loading.set(false);}}
  isKnownCompany(name:string):boolean{return name===this.settings.organizationName()||this.settings.companies().some(company=>company.name===name);}
  reset(form?:NgForm){this.form=empty();this.editing.set(null);form?.resetForm(this.form);}
  edit(t:Ticket,form:NgForm){this.editing.set(t.id);this.form={...t};form.resetForm(this.form);}
  async save(form:NgForm){if(form.invalid||this.loading())return;
    const now=new Date().toISOString();const id=this.editing()??'CH-'+new Date().getFullYear()+'-'+String(Date.now()).slice(-6);
    const old=this.tickets().find(t=>t.id===id);
    const ticket:Ticket={...this.form,categoria:this.form.categoria.trim(),id,createdAt:old?.createdAt??now,primeiroContato:old?.primeiroContato??'',inicioAtendimento:old?.inicioAtendimento??'',resolucao:old?.resolucao??''};
    if(ticket.status==='Em contato'&&!ticket.primeiroContato)ticket.primeiroContato=now;
    if(ticket.status==='Em atendimento'&&!ticket.inicioAtendimento)ticket.inicioAtendimento=now;
    if(['Resolvido','Fechado'].includes(ticket.status)&&!ticket.resolucao)ticket.resolucao=now;
    const next=old?this.tickets().map(x=>x.id===id?ticket:x):[ticket,...this.tickets()];
    try{await this.storage.save(this.key,next);this.tickets.set(next);this.notice.set(old?'Chamado atualizado e sincronizado.':'Chamado aberto e salvo na nuvem.');this.error.set('');this.reset(form);}
    catch(e){this.error.set(e instanceof Error?e.message:'Não foi possível salvar o chamado.');}}
  async remove(t:Ticket){const next=this.tickets().filter(x=>x.id!==t.id);try{await this.storage.save(this.key,next);this.tickets.set(next);this.notice.set('Chamado removido.');}catch(e){this.error.set(e instanceof Error?e.message:'Falha ao remover.');}}
}