
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { differenceInDays, format, parseISO, startOfToday } from 'date-fns';
import { Badge } from './ui/badge';
import { cn } from '@/lib/utils';
import { ScrollArea } from './ui/scroll-area';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { BookUser, ShieldAlert } from 'lucide-react';
import type { ActionPlan } from '../app/dashboard/action-plans/page';

interface TrainingRecord {
  id: string;
  employeeId: string;
  trainingId: string;
  expirationDate: string;
  status: 'Apto' | 'Inapto';
}

interface Employee {
  id: string;
  name: string;
  status: 'Ativo' | 'Inativo';
}

interface Training {
  id: string;
  name: string;
}

interface NotificationDialogProps {
  triggerElement?: React.ReactNode;
  openOnMount?: boolean;
  actionPlans?: ActionPlan[];
  trainings?: Training[];
  employees?: Employee[];
}

const getDeadlineBadge = (days: number) => {
    if (days < 0) return { text: `Vencido há ${Math.abs(days)} dias`, color: 'bg-red-600 text-white' };
    if (days === 0) return { text: 'Vence Hoje', color: 'bg-orange-500 text-white' };
    return { text: `Vence em ${days} dias`, color: 'bg-yellow-400 text-black' };
};

export default function NotificationDialog({ triggerElement, openOnMount = false }: NotificationDialogProps) {
  const [isOpen, setIsOpen] = useState(openOnMount);
  const [actionPlans, setActionPlans] = useState<ActionPlan[]>([]);
  const [trainingRecords, setTrainingRecords] = useState<TrainingRecord[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState<Date>(startOfToday());

  useEffect(() => {
    const fetchData = async () => {
        setLoading(true);
        try {
            const plantId = localStorage.getItem('selectedPlantId');
            const getQuery = (collectionName: string) => {
                if (!plantId) {
                    return query(collection(db, collectionName));
                }
                return query(collection(db, collectionName), where("plantId", "==", plantId));
            };

            const [
                actionPlansSnapshot,
                trainingRecordsSnapshot,
                trainingsSnapshot,
                employeesSnapshot
            ] = await Promise.all([
                getDocs(getQuery("action-plans")),
                getDocs(getQuery("training-records")),
                getDocs(collection(db, "trainings")),
                getDocs(getQuery("employees")),
            ]);

            const fetchedPlans: ActionPlan[] = [];
            actionPlansSnapshot.forEach(doc => fetchedPlans.push({ id: doc.id, ...doc.data() } as ActionPlan));
            setActionPlans(fetchedPlans);

            const fetchedTrainingRecords: TrainingRecord[] = [];
            trainingRecordsSnapshot.forEach(doc => fetchedTrainingRecords.push({ id: doc.id, ...doc.data() } as TrainingRecord));
            setTrainingRecords(fetchedTrainingRecords);

            const fetchedTrainings: Training[] = [];
            trainingsSnapshot.forEach(doc => fetchedTrainings.push({ id: doc.id, ...doc.data() } as Training));
            setTrainings(fetchedTrainings);

            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee));
            setEmployees(fetchedEmployees);
        } catch (error) {
            console.error("Error fetching notification data: ", error);
        } finally {
            setLoading(false);
        }
    };

    if (isOpen) {
      fetchData();
    }
  }, [isOpen]);

  const upcomingDeadlines = useMemo(() => {
    return actionPlans
      .filter(plan => plan.status !== 'Concluída' && plan.status !== 'Cancelada')
      .map(plan => ({
        ...plan,
        daysRemaining: differenceInDays(parseISO(plan.deadline), today)
      }))
      .filter(plan => plan.daysRemaining <= 7)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [actionPlans, today]);

  const upcomingTrainingExpirations = useMemo(() => {
    const activeEmployeeIds = new Set(employees.filter(e => e.status === 'Ativo').map(e => e.id));
    return trainingRecords
      .filter(record => record.status !== 'Inapto' && activeEmployeeIds.has(record.employeeId))
      .map(record => ({
        ...record,
        daysRemaining: differenceInDays(parseISO(record.expirationDate), today)
      }))
      .filter(record => record.daysRemaining <= 30)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [trainingRecords, employees, today]);

  const content = (
    <div className="space-y-6">
        {loading ? (
            <p>Carregando notificações...</p>
        ) : (
            <>
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg"><ShieldAlert className="h-5 w-5 text-destructive" /> Prazos de Planos de Ação</CardTitle>
                        <CardDescription>Ações com prazo de vencimento nos próximos 7 dias.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {upcomingDeadlines.length > 0 ? (
                            <div className="space-y-3">
                                {upcomingDeadlines.map(plan => {
                                    const badge = getDeadlineBadge(plan.daysRemaining);
                                    return(
                                        <div key={plan.id} className="flex flex-col items-start gap-2 text-sm">
                                            <div className="flex-1 min-w-0">
                                                <p className="font-medium truncate">{plan.action}</p>
                                                <p className="text-xs text-muted-foreground">Responsável: {plan.responsavel}</p>
                                            </div>
                                            <Badge className={cn("text-xs whitespace-nowrap", badge.color)}>{badge.text}</Badge>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground text-center py-4">Nenhuma ação com prazo próximo.</p>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg"><BookUser className="h-5 w-5 text-blue-500" /> Vencimento de Treinamentos</CardTitle>
                        <CardDescription>Treinamentos que vencem nos próximos 30 dias.</CardDescription>
                    </CardHeader>
                    <CardContent>
                         {upcomingTrainingExpirations.length > 0 ? (
                            <div className="space-y-3">
                                {upcomingTrainingExpirations.map(record => {
                                    const badge = getDeadlineBadge(record.daysRemaining);
                                    const employee = employees.find(e => e.id === record.employeeId);
                                    const training = trainings.find(t => t.id === record.trainingId);
                                    return (
                                        <div key={record.id} className="flex flex-col items-start gap-2 text-sm">
                                            <div className="flex-1 min-w-0">
                                                <p className="font-medium truncate">{training?.name}</p>
                                                <p className="text-xs text-muted-foreground">Funcionário: {employee?.name}</p>
                                            </div>
                                            <Badge className={cn("text-xs whitespace-nowrap", badge.color)}>{badge.text}</Badge>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground text-center py-4">Nenhum treinamento com vencimento próximo.</p>
                        )}
                    </CardContent>
                </Card>
            </>
        )}
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      {triggerElement && <DialogTrigger asChild>{triggerElement}</DialogTrigger>}
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Resumo de Notificações</DialogTitle>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh] pr-4">
            {content}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
