'use client';

import React, { useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { format, isSameDay, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { AlertTriangle, Dot } from 'lucide-react';
import type { ActionPlan } from './page';

interface ActionCalendarProps {
  currentMonth: Date;
  changeMonth: (amount: number) => void;
  plansByDay: { [key: string]: ActionPlan[] };
  today: Date | null;
  formatUTCDate: (dateString: string | undefined) => string;
  isOverdue: (plan: ActionPlan) => boolean;
}

export default function ActionCalendar({
  currentMonth,
  changeMonth,
  plansByDay,
  today,
  formatUTCDate,
  isOverdue,
}: ActionCalendarProps) {
  const calendarDays = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Calendário de Prazos</CardTitle>
        <div className="flex justify-between items-center">
          <Button variant="outline" onClick={() => changeMonth(-1)}>
            Anterior
          </Button>
          <h3 className="text-lg font-semibold capitalize">
            {format(currentMonth, 'MMMM yyyy', { locale: ptBR })}
          </h3>
          <Button variant="outline" onClick={() => changeMonth(1)}>
            Próximo
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-7 gap-1 text-center font-semibold text-sm mb-2 text-muted-foreground">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(
            (day) => (
              <div key={day}>{day}</div>
            )
          )}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: startOfMonth(currentMonth).getDay() }).map((_, i) => <div key={`empty-${i}`} />)}
          {calendarDays.map((day) => {
            const dayKey = format(day, 'yyyy-MM-dd');
            const dayPlans = plansByDay[dayKey] || [];
            const isToday = today ? isSameDay(day, today) : false;
            return (
              <div
                key={day.toString()}
                className={cn("border rounded-md p-2 h-28 flex flex-col overflow-hidden", { "bg-primary/10": isToday })}
              >
                <span className={cn("font-bold text-sm", { "text-primary": isToday })}>{format(day, 'd')}</span>
                <div className="overflow-y-auto text-xs mt-1 space-y-1 text-left">
                  {dayPlans.map((plan) => {
                    const overdue = isOverdue(plan);
                    return (
                      <Popover key={plan.id}>
                        <PopoverTrigger asChild>
                           <div className={cn(
                                "p-1 rounded-md cursor-pointer flex items-center gap-1 text-white",
                                plan.status === 'Vencida' ? 'bg-destructive' : 'bg-gray-500',
                                overdue && "bg-destructive/80"
                              )}>
                            {overdue ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <Dot className="h-4 w-4 shrink-0" />}
                            <span className="truncate">{plan.deviation}</span>
                          </div>
                        </PopoverTrigger>
                        <PopoverContent className="text-sm w-auto p-3 max-w-xs">
                          <p><strong>Prazo:</strong> {formatUTCDate(plan.deadline)}</p>
                          <p><strong>Responsável:</strong> {plan.responsavel}</p>
                          <p><strong>Status:</strong> {plan.status}</p>
                          {overdue && <p className="font-bold text-destructive">AÇÃO ATRASADA</p>}
                          <p className="mt-2">{plan.action}</p>
                        </PopoverContent>
                      </Popover>
                    )
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
