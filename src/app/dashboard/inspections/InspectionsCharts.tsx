'use client';

import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LabelList,
} from 'recharts';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { HelpCircle, Users, UserCog } from 'lucide-react';
import { TooltipProvider, Tooltip as UITooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import type { DateRange } from 'react-day-picker';
import { ptBR } from 'date-fns/locale';

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';

const formatXAxisTick = (tick: string) => {
    if (tick.length > 15) {
      return `${tick.substring(0, 15)}...`;
    }
    return tick;
};

interface InspectionsByProfileChartFilters {
    year: string;
    month: string;
    type: InspectionArea | 'all';
    period: InspectionPeriod | 'all';
}

interface InspectionsByUserChartFilters {
    year: string;
    month: string;
    type: InspectionArea | 'all';
    period: InspectionPeriod | 'all';
}

interface InspectionsChartsProps {
    inspectionChartView: 'profile' | 'user';
    setInspectionChartView: (view: 'profile' | 'user') => void;
    inspectionsByMonthAndProfile: { label: string; Previsto: number; Realizado: number; }[];
    inspectionsByMonthAndName: { label: string; Previsto: number; Realizado: number; }[];
    chartYears: number[];
    inspectionsByProfileChartFilters: InspectionsByProfileChartFilters;
    handleInspectionsByProfileChartFilterChange: (filterName: keyof InspectionsByProfileChartFilters, value: string) => void;
    inspectionsByUserChartFilters: InspectionsByUserChartFilters;
    handleInspectionsByUserChartFilterChange: (filterName: keyof InspectionsByUserChartFilters, value: string) => void;
}

export default function InspectionsCharts({
    inspectionChartView,
    setInspectionChartView,
    inspectionsByMonthAndProfile,
    inspectionsByMonthAndName,
    chartYears,
    inspectionsByProfileChartFilters,
    handleInspectionsByProfileChartFilterChange,
    inspectionsByUserChartFilters,
    handleInspectionsByUserChartFilterChange,
}: InspectionsChartsProps) {
    return (
        <Card>
            <CardHeader>
              <div className="flex flex-wrap gap-2 justify-between items-start">
                <div className="flex-1 flex items-center gap-2">
                  <div>
                    <CardTitle>
                      {inspectionChartView === 'profile'
                        ? 'Insp. Mensal por Funções'
                        : 'Insp. Mensal por Autor'}
                    </CardTitle>
                    <CardDescription>
                      {inspectionChartView === 'profile'
                        ? 'Compare o número de inspeções planejadas com as realizadas por função.'
                        : 'Compare o número de inspeções planejadas com as realizadas por cada usuário.'}
                    </CardDescription>
                  </div>
                  <TooltipProvider>
                    <UITooltip>
                      <TooltipTrigger asChild>
                         <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setInspectionChartView(inspectionChartView === 'profile' ? 'user' : 'profile')}>
                            {inspectionChartView === 'profile' ? <UserCog className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Alternar visualização</p>
                      </TooltipContent>
                    </UITooltip>
                  </TooltipProvider>
                  <TooltipProvider>
                    <UITooltip>
                      <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <HelpCircle className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        <p>
                          Este gráfico considera as metas de inspeção previstas no Planejamento de SSMA. Para o número previsto semanal, consideramos como semana válida, aquela que apresentar mais de 02 (dois) dias úteis.
                        </p>
                      </TooltipContent>
                    </UITooltip>
                  </TooltipProvider>
                </div>
                <div className="flex flex-wrap gap-2 justify-end">
                  {inspectionChartView === 'profile' ? (
                    <>
                      <Select value={inspectionsByProfileChartFilters.year} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('year', v)}>
                        <SelectTrigger className="w-full sm:w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todo Ano</SelectItem>
                          {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={inspectionsByProfileChartFilters.month} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('month', v)}>
                        <SelectTrigger className="w-full sm:w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todo Ano</SelectItem>
                          {Array.from({ length: 12 }, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={inspectionsByProfileChartFilters.type} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('type', v)}>
                        <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Tipo" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos os Tipos</SelectItem>
                          <SelectItem value="Segurança">Segurança</SelectItem>
                          <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                          <SelectItem value="Programa 5S">Programa 5S</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={inspectionsByProfileChartFilters.period} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('period', v)}>
                        <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Período" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos Períodos</SelectItem>
                          <SelectItem value="Diário">Diário</SelectItem>
                          <SelectItem value="Semanal">Semanal</SelectItem>
                          <SelectItem value="Quinzenal">Quinzenal</SelectItem>
                          <SelectItem value="Mensal">Mensal</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  ) : (
                    <>
                       <Select value={inspectionsByUserChartFilters.year} onValueChange={(v) => handleInspectionsByUserChartFilterChange('year', v)}>
                        <SelectTrigger className="w-full sm:w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todo Ano</SelectItem>
                          {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={inspectionsByUserChartFilters.month} onValueChange={(v) => handleInspectionsByUserChartFilterChange('month', v)}>
                        <SelectTrigger className="w-full sm:w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todo Ano</SelectItem>
                          {Array.from({ length: 12 }, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={inspectionsByUserChartFilters.type} onValueChange={(v) => handleInspectionsByUserChartFilterChange('type', v)}>
                        <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Tipo" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos os Tipos</SelectItem>
                          <SelectItem value="Segurança">Segurança</SelectItem>
                          <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                          <SelectItem value="Programa 5S">Programa 5S</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={inspectionsByUserChartFilters.period} onValueChange={(v) => handleInspectionsByUserChartFilterChange('period', v)}>
                        <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Período" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos Períodos</SelectItem>
                          <SelectItem value="Diário">Diário</SelectItem>
                          <SelectItem value="Semanal">Semanal</SelectItem>
                          <SelectItem value="Quinzenal">Quinzenal</SelectItem>
                          <SelectItem value="Mensal">Mensal</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="h-[400px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={inspectionChartView === 'profile' ? inspectionsByMonthAndProfile : inspectionsByMonthAndName} margin={{ top: 20, right: 20, left: -20, bottom: 80 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke="#888888" fontSize={10} tickLine={false} axisLine={false} interval={0} angle={-45} textAnchor="end" tickFormatter={formatXAxisTick} />
                  <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      borderColor: 'hsl(var(--border))'
                    }}
                    cursor={{ fill: 'hsl(var(--muted))' }}
                  />
                  <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: "12px", top: 0, right: 0 }} />
                  <Bar dataKey="Previsto" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]}>
                    <LabelList position="insideTop" className="fill-white" />
                  </Bar>
                  <Bar dataKey="Realizado" fill="hsl(var(--chart-1))" radius={[4, 4, 0, 0]}>
                    <LabelList position="insideTop" className="fill-white" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
    );
}
