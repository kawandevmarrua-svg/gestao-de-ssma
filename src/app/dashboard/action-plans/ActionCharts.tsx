'use client';

import React from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
  Cell,
} from 'recharts';
import { ptBR } from 'date-fns/locale';

interface MonthlyChartFilters {
  year: string;
  month: string;
}

interface UserChartFilters {
  year: string;
  month: string;
}

interface ActionChartsProps {
  monthlyData: any[];
  registeredByUserMonthlyData: any[];
  chartYears: number[];
  monthlyChartFilters: MonthlyChartFilters;
  handleMonthlyChartFilterChange: (filterName: keyof MonthlyChartFilters, value: string) => void;
  userChartFilters: UserChartFilters;
  handleUserChartFilterChange: (filterName: keyof UserChartFilters, value: string) => void;
  usersInChart: string[];
  userColors: { [key: string]: string };
}

export default function ActionCharts({
  monthlyData,
  registeredByUserMonthlyData,
  chartYears,
  monthlyChartFilters,
  handleMonthlyChartFilterChange,
  userChartFilters,
  handleUserChartFilterChange,
  usersInChart,
  userColors,
}: ActionChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-8">
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>Ações por Status por Mês</CardTitle>
              <CardDescription>Acompanhamento mensal da resolução de pendências.</CardDescription>
            </div>
            <div className="flex gap-2">
              <Select value={monthlyChartFilters.year} onValueChange={(v) => handleMonthlyChartFilterChange('year', v)}>
                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todo Ano</SelectItem>
                  {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={monthlyChartFilters.month} onValueChange={(v) => handleMonthlyChartFilterChange('month', v)}>
                <SelectTrigger className="w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todo Mês</SelectItem>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--background))',
                  borderColor: 'hsl(var(--border))'
                }}
              />
              <Legend />
              <Bar dataKey="Abertas" name="Abertas" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
                 <LabelList position="insideTop" className="fill-white" />
              </Bar>
              <Bar dataKey="Em Andamento" name="Em Andamento" fill="hsl(var(--accent))" radius={[4, 4, 0, 0]}>
                 <LabelList position="insideTop" className="fill-white" />
              </Bar>
              <Bar dataKey="Concluídas" name="Concluídas" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]}>
                 <LabelList position="insideTop" className="fill-white" />
              </Bar>
              <Bar dataKey="Vencidas" name="Vencidas" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]}>
                 <LabelList position="insideTop" className="fill-white" />
              </Bar>
              <Bar dataKey="Canceladas" name="Canceladas" fill="hsl(var(--muted-foreground))" radius={[4, 4, 0, 0]}>
                 <LabelList position="insideTop" className="fill-white" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
              <div>
                <CardTitle>Ações Registradas por Responsável</CardTitle>
                <CardDescription>Quantidade de ações registradas para cada responsável ao longo do ano.</CardDescription>
              </div>
              <div className="flex gap-2">
                <Select value={userChartFilters.year} onValueChange={(v) => handleUserChartFilterChange('year', v)}>
                    <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Select value={userChartFilters.month} onValueChange={(v) => handleUserChartFilterChange('month', v)}>
                    <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Todo Mês</SelectItem>
                        {Array.from({length: 12}, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                    </SelectContent>
                </Select>
              </div>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={registeredByUserMonthlyData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey={userChartFilters.month === 'all' ? 'month' : 'responsavel'} fontSize={12} tickLine={false} axisLine={false} />
              <YAxis fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', borderColor: 'hsl(var(--border))' }} />
              <Legend wrapperStyle={{fontSize: "12px"}}/>
              {userChartFilters.month === 'all' ? (
                usersInChart.map(user => (
                    <Bar key={user} dataKey={user} fill={userColors[user]} radius={[4, 4, 0, 0]}>
                       <LabelList position="insideTop" className="fill-white" />
                    </Bar>
                ))
              ) : (
                <Bar dataKey="count" name="Ações Registradas" radius={[4, 4, 0, 0]}>
                    {(registeredByUserMonthlyData as {responsavel: string, count: number}[]).map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={userColors[entry.responsavel]} />
                    ))}
                    <LabelList dataKey="count" position="insideTop" className="fill-white" />
                </Bar>
              )}
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
