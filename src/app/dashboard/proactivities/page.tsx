
'use client';

import React, { useState, useMemo, useEffect } from 'react';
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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Download, PlusCircle, MoreHorizontal, X, Calendar as CalendarIcon, Eye, Edit } from 'lucide-react';
import { format, parseISO, getYear, getMonth, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { collection, getDocs, query, orderBy, where, doc, setDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import * as XLSX from 'xlsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import Link from 'next/link';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { onAuthStateChanged } from 'firebase/auth';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export type ProactivityStatus = 'Aberta' | 'Em andamento' | 'Concluída';
export type ProactivityType = 'Ver e agir' | 'Programado';
export type DeviationType = 'Condição insegura – Ambiente' | 'Comportamento Inseguro - Ação pessoal';
export type ProactivitySeverity = 
  | 'Baixo - Sem potencial de perda pessoal ou lesão'
  | 'Moderada - Com potencial de incapacidade temporária ou lesão'
  | 'Alta - Com potencial de incapacidade permanente ou mudança de vida';

export interface Proactivity {
  id: string;
  displayId?: string;
  plantId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  deviation: string;
  correctiveAction: string;
  deadline: string;
  status: ProactivityStatus;
  proactivityType: ProactivityType;
  deviationType: DeviationType;
  severity: ProactivitySeverity;
  category: string;
  photoBeforeUrl: string | null;
  photoBeforeName: string | null;
  photoBeforePath: string | null;
  photoAfterUrl: string | null;
  photoAfterName: string | null;
  photoAfterPath: string | null;
  createdBy: string;
}

interface Employee {
  id: string;
  name: string;
}

const formatXAxisTick = (tick: string) => {
  if (tick.length > 10) {
    return `${tick.substring(0, 10)}...`;
  }
  return tick;
};

const statusConfig: Record<ProactivityStatus, string> = {
    'Aberta': 'bg-yellow-500',
    'Em andamento': 'bg-blue-500',
    'Concluída': 'bg-green-500',
};

export default function ProactivitiesPage() {
  const [proactivities, setProactivities] = useState<Proactivity[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  const { toast } = useToast();

  const [filters, setFilters] = useState<{
    employeeId: string;
    dateRange: DateRange | undefined;
    status: 'all' | ProactivityStatus;
    createdBy: string;
  }>({
    employeeId: 'all',
    dateRange: undefined,
    status: 'all',
    createdBy: 'all',
  });

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
          const userQuery = query(collection(db, "users"), where("email", "==", currentUser.email));
          const querySnapshot = await getDocs(userQuery);
          if (!querySnapshot.empty) {
              setUserProfile(querySnapshot.docs[0].data().profile);
          }
      }
    });
    
    const fetchInitialData = async () => {
      try {
        const plantId = localStorage.getItem('selectedPlantId');
        if (!plantId && userProfile !== 'Administrador') {
            setLoading(false);
            return;
        }

        let proactivitiesQuery;
        if (userProfile === 'Administrador') {
            proactivitiesQuery = query(collection(db, 'proactivities'), orderBy('date', 'desc'));
        } else {
            proactivitiesQuery = query(collection(db, 'proactivities'), where('plantId', '==', plantId), orderBy('date', 'desc'));
        }
        
        const [proactivitiesSnapshot, employeesSnapshot] = await Promise.all([
            getDocs(proactivitiesQuery),
            getDocs(query(collection(db, 'employees'), orderBy('name')))
        ]);
        
        const fetchedProactivities: Proactivity[] = [];
        proactivitiesSnapshot.forEach(doc => {
          fetchedProactivities.push({ id: doc.id, ...doc.data() } as Proactivity);
        });
        setProactivities(fetchedProactivities);
        
        const fetchedEmployees: Employee[] = [];
        employeesSnapshot.forEach(doc => {
          fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
        });
        setEmployees(fetchedEmployees);

      } catch (error) {
        console.error("Error fetching data: ", error);
      } finally {
        setLoading(false);
      }
    };
    
    if (userProfile !== null) {
        fetchInitialData();
    }
    
    return () => unsubscribe();
  }, [userProfile]);

  const handleFilterChange = (filterName: keyof typeof filters, value: any) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };
  
  const clearFilters = () => {
    setFilters({ employeeId: 'all', dateRange: undefined, status: 'all', createdBy: 'all' });
  };

  const observers = useMemo(() => {
    return Array.from(new Set(proactivities.map(p => p.createdBy).filter(Boolean))).sort();
  }, [proactivities]);

  const filteredRecords = useMemo(() => {
    return proactivities.filter(record => {
        const employeeMatch = filters.employeeId === 'all' || record.employeeId === filters.employeeId;
        const statusMatch = filters.status === 'all' || record.status === filters.status;
        const observerMatch = filters.createdBy === 'all' || record.createdBy === filters.createdBy;
        
        let dateMatch = true;
        if (filters.dateRange?.from) {
            const recordDate = parseISO(record.date);
            const toDate = filters.dateRange.to ? new Date(filters.dateRange.to.getTime() + 86400000 - 1) : filters.dateRange.from;
            dateMatch = isWithinInterval(recordDate, { start: filters.dateRange.from, end: toDate });
        }
        
        return employeeMatch && dateMatch && statusMatch && observerMatch;
    });
  }, [proactivities, filters]);

  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredRecords.slice(startIndex, endIndex);
  }, [filteredRecords, currentPage]);

  const totalPages = Math.ceil(filteredRecords.length / ITEMS_PER_PAGE);

  const proactivitiesByEmployee = useMemo(() => {
    const dataMap: { [key: string]: number } = {};
    filteredRecords.forEach(p => {
        dataMap[p.employeeName] = (dataMap[p.employeeName] || 0) + 1;
    });
    return Object.entries(dataMap).map(([employeeName, count]) => ({ employeeName, count }));
  }, [filteredRecords]);
  
  const formatUTCDate = (dateString: string) => {
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const handleDownloadExcel = () => {
    const dataToExport = proactivities.map(p => ({
      'ID': p.displayId || p.id.substring(0,8),
      'Funcionário': p.employeeName,
      'Data': formatUTCDate(p.date),
      'Tipo': p.proactivityType,
      'Desvio': p.deviation,
      'Tipo de Desvio': p.deviationType,
      'Categoria': p.category,
      'Severidade': p.severity,
      'Ação Corretiva': p.correctiveAction,
      'Prazo de Correção': formatUTCDate(p.deadline),
      'Registrado Por': p.createdBy,
      'Status': p.status
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Proativos');
    XLSX.writeFile(workbook, 'proativos.xlsx');
  };
  
  const handleSetStatus = async (record: Proactivity, newStatus: ProactivityStatus) => {
      try {
          const recordRef = doc(db, 'proactivities', record.id);
          await setDoc(recordRef, { status: newStatus }, { merge: true });
          setProactivities(proactivities.map(p => p.id === record.id ? { ...p, status: newStatus } : p));
          toast({ title: 'Sucesso', description: `Status alterado para ${newStatus}.`});
      } catch (error) {
          console.error("Error updating status: ", error);
          toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível alterar o status.'});
      }
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Proativos</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Registre e acompanhe os proativos dos funcionários.</p>
        </div>
        <Button asChild>
          <Link href="/dashboard/proactivities/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Novo Proativo
          </Link>
        </Button>
      </header>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Filtros e Relatórios</CardTitle>
          <Button variant="outline" onClick={handleDownloadExcel}>
            <Download className="mr-2 h-4 w-4" />
            Baixar Excel
          </Button>
        </CardHeader>
        <CardContent>
          <div className="mb-6 p-4 border rounded-lg bg-muted/50">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              <div className="space-y-2">
                <Label>Colaborador</Label>
                <Select value={filters.employeeId} onValueChange={(v) => handleFilterChange('employeeId', v)}>
                  <SelectTrigger><SelectValue placeholder="Todos os Funcionários" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os Funcionários</SelectItem>
                    {employees.map(emp => <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Observador</Label>
                <Select value={filters.createdBy} onValueChange={(v) => handleFilterChange('createdBy', v)}>
                  <SelectTrigger><SelectValue placeholder="Todos os Observadores" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os Observadores</SelectItem>
                    {observers.map(obs => <SelectItem key={obs} value={obs}>{obs}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Período</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button id="date" variant={"outline"} className={cn("w-full justify-start text-left font-normal", !filters.dateRange && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {filters.dateRange?.from ? (
                        filters.dateRange.to ? (
                          <>{format(filters.dateRange.from, "LLL dd, y")} - {format(filters.dateRange.to, "LLL dd, y")}</>
                        ) : (
                          format(filters.dateRange.from, "LLL dd, y")
                        )
                      ) : (
                        <span>Selecione um período...</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      initialFocus
                      mode="range"
                      defaultMonth={filters.dateRange?.from}
                      selected={filters.dateRange}
                      onSelect={date => handleFilterChange('dateRange', date)}
                      numberOfMonths={2}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={filters.status} onValueChange={v => handleFilterChange('status', v as 'all' | ProactivityStatus)}>
                    <SelectTrigger><SelectValue placeholder="Todos os Status" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Todos os Status</SelectItem>
                        <SelectItem value="Aberta">Aberta</SelectItem>
                        <SelectItem value="Em andamento">Em andamento</SelectItem>
                        <SelectItem value="Concluída">Concluída</SelectItem>
                    </SelectContent>
                </Select>
              </div>

              <div className="flex items-end">
                <Button variant="ghost" onClick={clearFilters} className="w-full">
                  <X className="mr-2 h-4 w-4" />
                  Limpar Filtros
                </Button>
              </div>
            </div>
          </div>

          {loading ? (
            <p className="text-center py-8">Carregando registros...</p>
          ) : (
            <div className="space-y-4">
              {paginatedRecords.map(record => (
                <div key={record.id} className="border p-4 rounded-lg flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">{record.displayId || record.id.substring(0,8)}</span>
                        <p className="font-semibold">{record.deviation}</p>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">{record.employeeName} em {formatUTCDate(record.date)} (Registrado por: {record.createdBy || 'N/A'})</p>
                    <div className="flex items-center gap-2 mt-2">
                        <Badge className={cn(statusConfig[record.status])}>
                            {record.status}
                        </Badge>
                        <Badge variant="outline">{record.proactivityType}</Badge>
                        <Badge variant="outline" className="text-[10px]">{record.category}</Badge>
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                            <Link href={`/dashboard/proactivities/${record.id}`}><Eye className="mr-2 h-4 w-4" />Ver Detalhes</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                            <Link href={`/dashboard/proactivities/form?id=${record.id}`}><Edit className="mr-2 h-4 w-4" />Editar</Link>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => handleSetStatus(record, 'Aberta')}>Marcar como Aberta</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleSetStatus(record, 'Em andamento')}>Marcar como Em andamento</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleSetStatus(record, 'Concluída')}>Marcar como Concluída</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ))}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex justify-end items-center gap-4">
          <span className="text-sm text-muted-foreground">Página {currentPage} de {totalPages}</span>
          <Button variant="outline" onClick={() => setCurrentPage(p => Math.max(p - 1, 1))} disabled={currentPage === 1}>Anterior</Button>
          <Button variant="outline" onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))} disabled={currentPage === totalPages}>Próximo</Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>Proativos por Colaborador</CardTitle>
              <CardDescription>Quantidade de registros agrupados por colaborador (considerando os filtros acima).</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={proactivitiesByEmployee} margin={{ top: 20, right: 30, left: 20, bottom: 50 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="employeeName" angle={-45} textAnchor="end" interval={0} fontSize={10} tickLine={false} axisLine={false} tickFormatter={formatXAxisTick} />
              <YAxis fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', borderColor: 'hsl(var(--border))' }} />
              <Legend verticalAlign="top" align="right" />
              <Bar dataKey="count" name="Proativos" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="count" position="insideTop" className="fill-white" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
