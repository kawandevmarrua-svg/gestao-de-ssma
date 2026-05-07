'use client';

import React, { useMemo } from 'react';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { ChevronLeft, ChevronRight, Check, X, AlertCircle } from 'lucide-react';
import { format, parseISO, isSameMonth, getYear, isWithinInterval, startOfMonth, endOfMonth, eachWeekOfInterval, endOfWeek, getDay, subMonths, addMonths, eachDayOfInterval as dateFnsEachDayOfInterval, isValid, getMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { TooltipProvider, Tooltip as UITooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';

interface User {
  id: string;
  name: string;
  profile: string;
}

interface InspectionGoal {
    id: string;
    userId: string;
    userName: string;
    year: number;
    type: InspectionArea;
    period: InspectionPeriod;
    quantity: number;
}

interface InspectionRecord {
    id: string;
    date: string;
    authorId: string;
    inspectionArea: InspectionArea;
    formName: string;
    status: 'Aprovada' | 'Reprovada' | 'Cancelada';
}

interface AdherenceMatrixProps {
  users: User[];
  inspectionGoals: InspectionGoal[];
  inspectionHistory: InspectionRecord[];
  matrixCurrentMonth: Date | null;
  setMatrixCurrentMonth: React.Dispatch<React.SetStateAction<Date | null>>;
}

const parseDateAsLocal = (dateString?: string): Date | null => {
    if (!dateString) return null;
    const date = parseISO(dateString);
    if (!date || isNaN(date.getTime())) return null;
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() + userTimezoneOffset);
};

export default function AdherenceMatrix({
  users,
  inspectionGoals,
  inspectionHistory,
  matrixCurrentMonth,
  setMatrixCurrentMonth,
}: AdherenceMatrixProps) {

  const adherenceMatrix = useMemo(() => {
    if (!matrixCurrentMonth || !isValid(matrixCurrentMonth)) return null;
    
    const start = startOfMonth(matrixCurrentMonth);
    const end = endOfMonth(matrixCurrentMonth);
    const weeks = eachWeekOfInterval({ start, end }, { weekStartsOn: 1 }).map(
      (weekStart) => ({
        start: weekStart,
        end: endOfWeek(weekStart, { weekStartsOn: 1 }),
      })
    );
  
    const matrixData = users
      .map((user) => {
        const userGoals = inspectionGoals.filter(
          (goal) => goal.userId === user.id && goal.year === getYear(matrixCurrentMonth)
        );

        const userInspectionsThisMonth = inspectionHistory.filter(
          (insp) => {
              const inspDate = parseDateAsLocal(insp.date);
              return insp.status !== 'Cancelada' && insp.authorId === user.id && inspDate && isSameMonth(inspDate, matrixCurrentMonth);
          }
        );

        if (userGoals.length === 0 && userInspectionsThisMonth.length === 0) return null;
  
        const weeklyStatus = weeks.map((week) => {
          const inspectionsInWeek = inspectionHistory.filter(
            (insp) => {
                const inspDate = parseDateAsLocal(insp.date);
                return insp.status !== 'Cancelada' && insp.authorId === user.id && inspDate && isWithinInterval(inspDate, { start: week.start, end: week.end });
            }
          );
  
          const details = (['Segurança', 'Meio Ambiente', 'Programa 5S'] as InspectionArea[])
            .map((type) => {
              const goalsForType = userGoals.filter((g) => g.type === type);
              
              let planned = 0;

              goalsForType.forEach((goal) => {
                const weeksInMonth = weeks.length;
                
                if (goal.period === 'Semanal') {
                  planned += goal.quantity;
                } else if (goal.period === 'Diário') {
                  let businessDaysInWeek = 0;
                  const weekDays = dateFnsEachDayOfInterval({ start: week.start, end: week.end });
                  weekDays.forEach((day) => {
                    if (getDay(day) >= 1 && getDay(day) <= 5 && isSameMonth(day, matrixCurrentMonth))
                      businessDaysInWeek++;
                  });
                  planned += goal.quantity * businessDaysInWeek;
                } else if (goal.period === 'Quinzenal') {
                   planned += goal.quantity / 2;
                } else if (goal.period === 'Mensal') {
                  if (weeksInMonth > 0) {
                      planned += goal.quantity / weeksInMonth;
                  }
                }
              });
  
              const actualInspections = inspectionsInWeek.filter((insp) => insp.inspectionArea === type);
              const actual = actualInspections.length;
  
              if (planned === 0 && actual === 0) return null;

              return {
                type,
                planned: planned,
                actual,
                inspections: actualInspections,
              };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);
              
          const allMet = details.length > 0 && details.every(d => d.actual >= d.planned - 0.01);
          const hasGoalsForWeek = details.some(d => d.planned > 0);
  
          return {
            overallStatus: !hasGoalsForWeek && details.length > 0 ? 'OK' : !hasGoalsForWeek ? 'NA' : allMet ? 'OK' : 'Pendente',
            details,
          };
        });
  
        return {
          userName: user.name,
          weeklyStatus,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  
    return { weeks, data: matrixData };
  }, [ users, inspectionGoals, inspectionHistory, matrixCurrentMonth ]);


  return (
    <Card id="adherence-matrix-card">
      <CardHeader>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex-1">
                <CardTitle>Matriz de Aderência Semanal</CardTitle>
                <CardDescription>
                    Cumprimento das metas de inspeção ao longo do mês. Inspeções canceladas são ignoradas.
                </CardDescription>
            </div>
            <div className="flex items-center gap-2 bg-muted/50 p-1 rounded-md">
                <Button variant="ghost" size="sm" onClick={() => matrixCurrentMonth && setMatrixCurrentMonth(subMonths(matrixCurrentMonth, 1))}>
                    <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="font-semibold text-sm capitalize min-w-[120px] text-center">
                    {matrixCurrentMonth ? format(matrixCurrentMonth, 'MMMM yyyy', { locale: ptBR }) : '---'}
                </span>
                <Button variant="ghost" size="sm" onClick={() => matrixCurrentMonth && setMatrixCurrentMonth(addMonths(matrixCurrentMonth, 1))}>
                    <ChevronRight className="h-4 w-4" />
                </Button>
            </div>
        </div>
      </CardHeader>
      <CardContent>
          <TooltipProvider>
              <div className="overflow-x-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="min-w-[180px]">Funcionário</TableHead>
                            {adherenceMatrix && adherenceMatrix.weeks.map((week, index) => (
                                <TableHead key={index} className="text-center min-w-[100px]">
                                    Semana {index + 1} <br/>
                                    <span className="text-[10px] font-normal text-muted-foreground">
                                        {format(week.start, 'dd/MM')} - {format(week.end, 'dd/MM')}
                                    </span>
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {!adherenceMatrix || adherenceMatrix.data.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={(adherenceMatrix?.weeks.length || 0) + 1} className="h-24 text-center text-muted-foreground">
                                    <div className="flex flex-col items-center gap-2">
                                        <AlertCircle className="h-5 w-5 opacity-50" />
                                        <span>Nenhuma meta ou inspeção registrada para este período.</span>
                                    </div>
                                </TableCell>
                            </TableRow>
                        ) : (
                            adherenceMatrix.data.map(row => (
                                <TableRow key={row.userName}>
                                    <TableCell className="font-medium text-xs md:text-sm">{row.userName}</TableCell>
                                    {row.weeklyStatus.map((status, index) => {
                                        const totalPlanned = status.details.reduce((sum, d) => sum + d.planned, 0);
                                        const totalActual = status.details.reduce((sum, d) => sum + d.actual, 0);
                                        const totalPercentage = totalPlanned > 0 ? Math.min(100, Math.round((totalActual / totalPlanned) * 100)) : (totalActual > 0 ? 100 : 0);
                                        
                                        const progressBarColor = totalPercentage >= 100 ? 'bg-green-500' : totalActual === 0 && totalPlanned > 0 ? 'bg-red-500' : 'bg-yellow-500';

                                        return (
                                            <TableCell key={index} className="text-center">
                                                <UITooltip>
                                                    <TooltipTrigger asChild>
                                                        <div className="flex flex-col items-center gap-1 w-full cursor-help">
                                                            {status.overallStatus === 'OK' ? <Check className="h-4 w-4 text-green-500" /> : status.overallStatus === 'Pendente' ? <X className="h-4 w-4 text-red-500" /> : <span className="text-muted-foreground text-xs">-</span>}
                                                            <div className="text-[10px] text-muted-foreground font-mono">{totalActual}/{Math.ceil(totalPlanned)}</div>
                                                            {totalPlanned > 0 && (
                                                                <div className="w-full bg-secondary h-1 rounded-full overflow-hidden">
                                                                    <div className={cn("h-full transition-all", progressBarColor)} style={{ width: `${totalPercentage}%` }} />
                                                                </div>
                                                            )}
                                                        </div>
                                                    </TooltipTrigger>
                                                    <TooltipContent side="top">
                                                        <div className="p-2 space-y-2 text-xs">
                                                            <h4 className="font-bold border-b pb-1">Progresso Semanal</h4>
                                                            {status.details.length > 0 ? status.details.map(detail => (
                                                                <div key={detail.type} className="space-y-1">
                                                                    <p className="font-semibold">{detail.type}: {detail.actual}/{Math.ceil(detail.planned)}</p>
                                                                    {detail.inspections.length > 0 && (
                                                                        <ul className="list-disc pl-4 text-[10px] text-muted-foreground">
                                                                            {detail.inspections.map(insp => (
                                                                                <li key={insp.id}>{insp.formName} ({format(parseDateAsLocal(insp.date)!, 'dd/MM')})</li>
                                                                            ))}
                                                                        </ul>
                                                                    )}
                                                                </div>
                                                            )) : <p>Sem atividades previstas.</p>}
                                                        </div>
                                                    </TooltipContent>
                                                </UITooltip>
                                            </TableCell>
                                        );
                                    })}
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
              </div>
          </TooltipProvider>
      </CardContent>
    </Card>
  );
}
