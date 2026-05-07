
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
} from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Download, Lightbulb, MoreVertical, FileText, PlusCircle, Trash2, X, Calendar as CalendarIcon } from 'lucide-react';
import { format, parseISO, getYear, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Image from 'next/image';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { collection, getDocs, doc, deleteDoc, query, orderBy, where } from 'firebase/firestore';
import { db, storage, auth } from '@/lib/firebase';
import { ref, deleteObject } from 'firebase/storage';
import { onAuthStateChanged } from 'firebase/auth';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import Link from 'next/link';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

interface AppUser {
  profile: string;
}

interface Employee {
  id: string;
  name: string;
  func: string;
}

interface BestPractice {
  id: string;
  plantId: string;
  sequentialId: number;
  employeeId: string;
  employeeName: string;
  employeeFunction: string;
  date: string;
  description: string;
  situationBefore: string;
  situationAfter: string;
  photoBeforeUrl: string | null;
  photoBeforeName: string | null;
  photoBeforePath: string | null;
  photoAfterUrl: string | null;
  photoAfterName: string | null;
  photoAfterPath: string | null;
}

export default function BestPracticesPage() {
  const [practices, setPractices] = useState<BestPractice[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [selectedPractice, setSelectedPractice] = useState<BestPractice | null>(null);
  const [deletingPractice, setDeletingPractice] = useState<BestPractice | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  
  const [chartYear, setChartYear] = useState(new Date().getFullYear().toString());

  const [filters, setFilters] = useState<{
    employeeId: string;
    dateRange: DateRange | undefined;
  }>({
    employeeId: 'all',
    dateRange: undefined,
  });

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            const q = query(collection(db, "users"), where("email", "==", currentUser.email));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                const userDocData = querySnapshot.docs[0].data() as AppUser;
                setAppUser(userDocData);
                setUserProfile(userDocData.profile);
            }
        }
    });

    const fetchInitialData = async () => {
      const plantId = localStorage.getItem('selectedPlantId');
      if (!plantId && userProfile !== 'Administrador') {
          setLoading(false);
          return;
      }

      try {
        let practicesQuery;
        if (userProfile === 'Administrador') {
            practicesQuery = query(collection(db, 'best-practices'), orderBy('date', 'desc'));
        } else {
            practicesQuery = query(collection(db, 'best-practices'), where('plantId', '==', plantId), orderBy('date', 'desc'));
        }

        const [practicesSnapshot, employeesSnapshot] = await Promise.all([
          getDocs(practicesQuery),
          getDocs(query(collection(db, 'employees'), orderBy('name'))),
        ]);

        const fetchedPractices: Omit<BestPractice, 'sequentialId'>[] = [];
        practicesSnapshot.forEach(doc => {
          fetchedPractices.push({ id: doc.id, ...doc.data() } as Omit<BestPractice, 'sequentialId'>);
        });
        
        const practicesWithSeqId = fetchedPractices
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .map((p, index) => ({...p, sequentialId: fetchedPractices.length - index }));
        setPractices(practicesWithSeqId);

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
  
  const handleFilterChange = (filterName: keyof typeof filters, value: string | DateRange | undefined) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };
  
  const clearFilters = () => {
    setFilters({ employeeId: 'all', dateRange: undefined });
    setCurrentPage(1);
  };

  const filteredPractices = useMemo(() => {
    return practices.filter(record => {
        const employeeMatch = filters.employeeId === 'all' || record.employeeId === filters.employeeId;
        
        let dateMatch = true;
        if (filters.dateRange?.from) {
            const recordDate = parseISO(record.date);
            const toDate = filters.dateRange.to ? new Date(filters.dateRange.to.getTime() + 86400000 - 1) : filters.dateRange.from;
            dateMatch = isWithinInterval(recordDate, { start: filters.dateRange.from, end: toDate });
        }
        
        return employeeMatch && dateMatch;
    });
  }, [practices, filters]);
  
  const chartYears = useMemo(() => {
    const years = new Set(practices.map(p => getYear(parseISO(p.date))));
    return Array.from(years).sort((a,b) => b - a);
  }, [practices]);

  const monthlyData = useMemo(() => {
    const yearNumber = parseInt(chartYear);
    const months = Array.from({ length: 12 }, (_, i) => ({
      month: ptBR.localize?.month(i, { width: 'short' }),
      total: 0,
    }));

    practices
      .filter(p => getYear(parseISO(p.date)) === yearNumber)
      .forEach(practice => {
        const monthIndex = parseISO(practice.date).getMonth();
        months[monthIndex].total += 1;
      });
      
    return months;
  }, [practices, chartYear]);
  
  const { employeeMonthlyData, employeesInChart } = useMemo(() => {
    const yearNumber = parseInt(chartYear);
    
    const practicesInYear = practices.filter(p => getYear(parseISO(p.date)) === yearNumber);
    const employeeIdsInYear = new Set(practicesInYear.map(p => p.employeeId));
    const employeesInChart = employees.filter(e => employeeIdsInYear.has(e.id));

    const months = Array.from({ length: 12 }, (_, i) => {
      const monthData: { month: string; [key: string]: any } = {
        month: ptBR.localize?.month(i, { width: 'short' }),
      };
      employeesInChart.forEach(e => {
        monthData[e.name] = 0;
      });
      return monthData;
    });
  
    practicesInYear.forEach(practice => {
      const monthIndex = parseISO(practice.date).getMonth();
      const employeeName = practice.employeeName;
      if (months[monthIndex] && typeof months[monthIndex][employeeName] !== 'undefined') {
        months[monthIndex][employeeName] += 1;
      }
    });
  
    return { employeeMonthlyData: months, employeesInChart };
  }, [practices, employees, chartYear]);
  
  const employeeColors = useMemo(() => {
    return employees.reduce((acc, employee, index) => {
      acc[employee.name] = `hsl(var(--chart-${(index % 5) + 1}))`;
      return acc;
    }, {} as { [key: string]: string });
  }, [employees]);

  const paginatedPractices = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredPractices.slice(startIndex, endIndex);
  }, [filteredPractices, currentPage]);

  const totalPages = Math.ceil(filteredPractices.length / ITEMS_PER_PAGE);

  const handleDeletePractice = async () => {
    if (!deletingPractice) return;
    try {
        if (deletingPractice.photoBeforePath) {
            await deleteObject(ref(storage, deletingPractice.photoBeforePath));
        }
        if (deletingPractice.photoAfterPath) {
            await deleteObject(ref(storage, deletingPractice.photoAfterPath));
        }
        await deleteDoc(doc(db, 'best-practices', deletingPractice.id));
        const updatedPractices = practices
            .filter(p => p.id !== deletingPractice.id)
            .sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .map((p, index, arr) => ({ ...p, sequentialId: arr.length - index }));
        setPractices(updatedPractices);
    } catch (error) {
        console.error("Error deleting practice:", error);
    } finally {
        setIsDeleteAlertOpen(false);
        setDeletingPractice(null);
    }
  };

  const openDetailDialog = (practice: BestPractice) => {
    setSelectedPractice(practice);
    setIsDetailOpen(true);
  };
  
  const openDeleteDialog = (practice: BestPractice) => {
    setDeletingPractice(practice);
    setIsDeleteAlertOpen(true);
  };
  
  const formatUTCDate = (dateString: string) => {
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const handleGeneratePdf = (practice: BestPractice) => {
    const doc: any = new jsPDF();
    let y = 20;

    doc.setFontSize(18);
    doc.text('MARRUÁ ENGENHARIA', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 10;
    
    doc.setFontSize(14);
    doc.text('Relatório de Boa Prática', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 10;
    
    doc.setFontSize(12);
    doc.text(`Registro #${practice.sequentialId}: ${practice.description}`, 14, y);
    y += 15;

    doc.autoTable({
        startY: y,
        body: [
            ['Funcionário:', practice.employeeName],
            ['Função:', practice.employeeFunction],
            ['Data:', formatUTCDate(practice.date)],
        ],
        theme: 'plain',
        styles: { fontSize: 10 },
    });
    y = doc.autoTable.previous.finalY + 10;
    
    doc.autoTable({
        startY: y,
        head: [['Situação do Antes', 'Situação do Depois']],
        body: [[practice.situationBefore, practice.situationAfter]],
        theme: 'grid',
        headStyles: { fillColor: [22, 160, 133] }
    });
    y = doc.autoTable.previous.finalY + 10;
    
    const addImageToPdf = (url: string, title: string, currentY: number) => {
        try {
            const imgProps = doc.getImageProperties(url);
            const imgWidth = 80;
            const imgHeight = (imgProps.height * imgWidth) / imgProps.width;
            
            if (currentY + imgHeight > doc.internal.pageSize.getHeight() - 20) {
                doc.addPage();
                currentY = 20;
            }
            doc.setFontSize(11);
            doc.text(title, 14, currentY);
            currentY += 5;
            doc.addImage(url, 'JPEG', 14, currentY, imgWidth, imgHeight);
            return currentY + imgHeight + 10;
        } catch (e) {
            console.error("Error adding image:", e);
            return currentY;
        }
    };
    
    if (practice.photoBeforeUrl) {
      y = addImageToPdf(practice.photoBeforeUrl, 'Foto do Antes', y);
    }
    if (practice.photoAfterUrl) {
      addImageToPdf(practice.photoAfterUrl, 'Foto do Depois', y);
    }

    doc.save(`boa_pratica_${practice.sequentialId}.pdf`);
  };
  
  const handleDownloadExcel = () => {
    const dataToExport = practices.map(p => ({
      'Registro #': p.sequentialId,
      'Descrição': p.description,
      'Funcionário': p.employeeName,
      'Função': p.employeeFunction,
      'Data': formatUTCDate(p.date),
      'Situação Antes': p.situationBefore,
      'Situação Depois': p.situationAfter,
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Boas Práticas');
    XLSX.writeFile(workbook, 'boas_praticas.xlsx');
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Cadastro de Boas Práticas</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Compartilhe e gerencie as melhores práticas da equipe.</p>
        </div>
        <Button asChild>
          <Link href="/dashboard/best-practices/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Adicionar Boa Prática
          </Link>
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center"><Lightbulb className="mr-2 h-5 w-5" /> Registros Totais</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-bold">{practices.length}</p>
          <p className="text-sm text-muted-foreground">Total de boas práticas cadastradas.</p>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Histórico de Registros</CardTitle>
          <Button variant="outline" onClick={handleDownloadExcel}>
            <Download className="mr-2 h-4 w-4" />
            Baixar Excel
          </Button>
        </CardHeader>
        <CardContent>
          <div className="mb-6 p-4 border rounded-lg bg-muted/50">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Select value={filters.employeeId} onValueChange={(v) => handleFilterChange('employeeId', v)}>
                <SelectTrigger><SelectValue placeholder="Filtrar por Funcionário" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Funcionários</SelectItem>
                  {employees.map(emp => <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>)}
                </SelectContent>
              </Select>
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
                      <span>Filtrar por período...</span>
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
              <Button variant="ghost" onClick={clearFilters}>
                <X className="mr-2 h-4 w-4" />
                Limpar Filtros
              </Button>
            </div>
          </div>

          {loading ? (
            <p>Carregando...</p>
          ) : (
            <div className="space-y-4">
              {paginatedPractices.map(practice => (
                <div key={practice.id} className="border p-4 rounded-lg flex justify-between items-center">
                  <div>
                    <p className="font-semibold">{practice.sequentialId}. {practice.description}</p>
                    <p className="text-sm text-muted-foreground">{practice.employeeName} em {formatUTCDate(practice.date)}</p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openDetailDialog(practice)}>Ver Detalhes</DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={`/dashboard/best-practices/form?id=${practice.id}`}>Editar</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleGeneratePdf(practice)}>Gerar PDF</DropdownMenuItem>
                      {appUser?.profile === 'Administrador' && (
                        <DropdownMenuItem onClick={() => openDeleteDialog(practice)} className="text-destructive">Excluir</DropdownMenuItem>
                      )}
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
                <CardTitle>Registros por Mês</CardTitle>
                <CardDescription>Total de boas práticas registradas em cada mês do ano.</CardDescription>
              </div>
              <Select value={chartYear} onValueChange={setChartYear}>
                  <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                      {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                  </SelectContent>
              </Select>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', borderColor: 'hsl(var(--border))' }} />
              <Bar dataKey="total" name="Nº de Registros" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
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
                <CardTitle>Registros por Funcionário</CardTitle>
                <CardDescription>Boas práticas registradas por cada funcionário no mês.</CardDescription>
              </div>
               <Select value={chartYear} onValueChange={setChartYear}>
                  <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                      {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                  </SelectContent>
              </Select>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={employeeMonthlyData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', borderColor: 'hsl(var(--border))' }} />
              <Legend wrapperStyle={{fontSize: "12px"}}/>
              {employeesInChart.map(employee => (
                  <Bar key={employee.id} dataKey={employee.name} stackId="a" fill={employeeColors[employee.name]} radius={[4, 4, 0, 0]}>
                     <LabelList position="insideTop" className="fill-white" />
                  </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Detalhes da Boa Prática #{selectedPractice?.sequentialId}</DialogTitle>
          </DialogHeader>
          {selectedPractice && (
            <div className="max-h-[80vh] overflow-y-auto p-4 space-y-6">
              <div className="grid md:grid-cols-3 gap-4 text-sm">
                <div><span className="font-semibold">Funcionário:</span> {selectedPractice.employeeName}</div>
                <div><span className="font-semibold">Função:</span> {selectedPractice.employeeFunction}</div>
                <div><span className="font-semibold">Data:</span> {formatUTCDate(selectedPractice.date)}</div>
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold">Descrição</h3>
                <p className="text-sm text-muted-foreground">{selectedPractice.description}</p>
              </div>
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h3 className="font-semibold">Situação do Antes</h3>
                  <p className="text-sm text-muted-foreground">{selectedPractice.situationBefore}</p>
                  {selectedPractice.photoBeforeUrl && (
                    <div className="mt-2">
                       <Image src={selectedPractice.photoBeforeUrl} alt="Foto do Antes" width={400} height={300} className="rounded-md object-cover" data-ai-hint="before situation" />
                       <Button asChild variant="link" size="sm" className="p-0 h-auto mt-1">
                         <a href={selectedPractice.photoBeforeUrl} download={selectedPractice.photoBeforeName || 'antes.jpg'} target="_blank" rel="noopener noreferrer"><Download className="mr-1 h-3 w-3" />Baixar Foto</a>
                       </Button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-semibold">Situação do Depois</h3>
                  <p className="text-sm text-muted-foreground">{selectedPractice.situationAfter}</p>
                  {selectedPractice.photoAfterUrl && (
                    <div className="mt-2">
                      <Image src={selectedPractice.photoAfterUrl} alt="Foto do Depois" width={400} height={300} className="rounded-md object-cover" data-ai-hint="after situation" />
                      <Button asChild variant="link" size="sm" className="p-0 h-auto mt-1">
                        <a href={selectedPractice.photoAfterUrl} download={selectedPractice.photoAfterName || 'depois.jpg'} target="_blank" rel="noopener noreferrer"><Download className="mr-1 h-3 w-3" />Baixar Foto</a>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Isso excluirá permanentemente o registro de boa prática.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeletePractice}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
