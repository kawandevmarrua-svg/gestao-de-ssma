

'use client';

import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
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
import { Eye, Download, PlusCircle, MoreVertical, Edit, X as XIcon, Calendar as CalendarIcon, FileText, Trash2 } from 'lucide-react';
import { format, parseISO, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { collection, getDocs, query, doc, deleteDoc, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import { useToast } from "@/hooks/use-toast";


interface Employee {
  id: string;
  name: string;
  status: 'Ativo' | 'Inativo';
}

interface BehavioralRecord {
  id: string;
  plantId: string;
  date: string;
  observer: string;
  observedEmployees: { id: string, name: string }[];
  behavior: string;
  activity: string;
  location: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  actionTaken: string;
}


export default function BehavioralRecordPage() {
  const [records, setRecords] = useState<BehavioralRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  const { toast } = useToast();
  
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState<BehavioralRecord | null>(null);

  const [filters, setFilters] = useState<{
    employeeName: string;
    dateRange: DateRange | undefined;
  }>({
    employeeName: '',
    dateRange: undefined,
  });

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            const q = query(collection(db, "users"), where("email", "==", currentUser.email));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                setUserProfile(querySnapshot.docs[0].data().profile);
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
            let recordsQuery;
            if (userProfile === 'Administrador') {
                recordsQuery = query(collection(db, 'behavioral-records'));
            } else {
                recordsQuery = query(collection(db, 'behavioral-records'), where('plantId', '==', plantId));
            }

            const [recordsSnapshot, employeesSnapshot] = await Promise.all([
              getDocs(recordsQuery),
              getDocs(query(collection(db, 'employees')))
            ]);
            
            const fetchedRecords: BehavioralRecord[] = [];
            recordsSnapshot.forEach(doc => {
                fetchedRecords.push({ id: doc.id, ...doc.data() } as BehavioralRecord);
            });
            setRecords(fetchedRecords.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
            
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
                fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees.filter(e => e.status === 'Ativo').sort((a,b) => a.name.localeCompare(b.name)));
        } catch (error) {
            console.error("Error fetching data: ", error);
        } finally {
            setLoading(false);
        }
    };
    
    if(userProfile) {
        fetchInitialData();
    }
    return () => unsubscribe();
  }, [userProfile]);

  const handleFilterChange = (filterName: keyof typeof filters, value: string | DateRange | undefined) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };
  
  const clearFilters = () => {
    setFilters({ employeeName: '', dateRange: undefined });
    setCurrentPage(1);
  };

  const filteredRecords = useMemo(() => {
    return records.filter(record => {
      const employeeMatch = filters.employeeName === '' || record.observedEmployees.some(e => e.name.toLowerCase().includes(filters.employeeName.toLowerCase()));
      
      let dateMatch = true;
      if (filters.dateRange?.from) {
        const recordDate = parseISO(record.date);
        const toDate = filters.dateRange.to ? new Date(filters.dateRange.to.getTime() + 86400000 - 1) : filters.dateRange.from;
        dateMatch = isWithinInterval(recordDate, { start: filters.dateRange.from, end: toDate });
      }
      
      return employeeMatch && dateMatch;
    });
  }, [records, filters]);

  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredRecords.slice(startIndex, endIndex);
  }, [filteredRecords, currentPage]);

  const totalPages = Math.ceil(filteredRecords.length / ITEMS_PER_PAGE);

  const monthlyData = useMemo(() => {
    const months: { [key: string]: { month: string; total: number } } = {};
    records.forEach(record => {
        const monthKey = format(parseISO(record.date), 'yyyy-MM');
        if (!months[monthKey]) {
            months[monthKey] = {
                month: format(parseISO(record.date), 'MMM/yy', { locale: ptBR }),
                total: 0,
            };
        }
        months[monthKey].total += 1;
    });
    return Object.values(months).sort((a, b) => a.month.localeCompare(b.month));
  }, [records]);

  const recordsByObserver = useMemo(() => {
    const months: { [key: string]: { month: string; [key: string]: any } } = {};
    const observers = Array.from(new Set(records.map(r => r.observer)));

    records.forEach(record => {
      const monthKey = format(parseISO(record.date), 'yyyy-MM');
      if (!months[monthKey]) {
        months[monthKey] = {
          month: format(parseISO(record.date), 'MMM/yy', { locale: ptBR }),
        };
        observers.forEach(obs => {
          months[monthKey][obs] = 0;
        });
      }
      months[monthKey][record.observer] = (months[monthKey][record.observer] || 0) + 1;
    });

    return Object.values(months).sort((a, b) => a.month.localeCompare(b.month));
  }, [records]);

  const observerColors: { [key: string]: string } = useMemo(() => {
    const observers = Array.from(new Set(records.map(r => r.observer)));
    return observers.reduce((acc, obs, index) => {
      acc[obs] = `hsl(var(--chart-${(index % 5) + 1}))`;
      return acc;
    }, {} as { [key: string]: string });
  }, [records]);
  
  const formatUTCDate = (dateString: string) => {
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const openDeleteDialog = (record: BehavioralRecord) => {
    setDeletingRecord(record);
    setIsDeleteAlertOpen(true);
  };
  
  const handleDelete = async () => {
    if (!deletingRecord) return;
    try {
        await deleteDoc(doc(db, 'behavioral-records', deletingRecord.id));
        setRecords(records.filter(r => r.id !== deletingRecord.id));
    } catch (error) {
        console.error("Error deleting record:", error);
    } finally {
        setIsDeleteAlertOpen(false);
        setDeletingRecord(null);
    }
  };

  const handleDownloadExcel = () => {
    const dataToExport = records.map(record => ({
      'ID': record.id,
      'Data': formatUTCDate(record.date),
      'Observador': record.observer,
      'Funcionários Observados': record.observedEmployees.map(e => e.name).join(', '),
      'Comportamento': record.behavior,
      'Atividade': record.activity,
      'Local': record.location,
      'Ação Realizada': record.actionTaken,
      'Possui Anexo': record.attachmentUrl ? 'Sim' : 'Não',
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Registros Comportamentais');
    XLSX.writeFile(workbook, 'registros_comportamentais.xlsx');
  };

  const handleGeneratePdf = async (record: BehavioralRecord) => {
    const doc: any = new jsPDF();
    let y = 20;

    // Header
    doc.setFontSize(16);
    doc.text('MARRUA ENGENHARIA', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(12);
    doc.text('REGISTRO COMPORTAMENTAL', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 12;

    // Data table
    doc.autoTable({
        startY: y,
        body: [
            ['Data:', formatUTCDate(record.date)],
            ['Observador:', record.observer],
            ['Local:', record.location],
            ['Funcionário(s) Observado(s):', record.observedEmployees.map(e => e.name).join(', ')],
            ['Atividade:', record.activity],
            ['Comportamento Observado:', record.behavior],
            ['Ação Realizada:', record.actionTaken],
        ],
        theme: 'plain',
        styles: { fontSize: 10 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 } }
    });
    y = doc.autoTable.previous.finalY + 10;
    
    // Photo
    if (record.attachmentUrl) {
      try {
        const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(record.attachmentUrl)}`;
        const imgResponse = await fetch(proxyUrl);
        if (!imgResponse.ok) throw new Error('Failed to fetch image');
        const imgBlob = await imgResponse.blob();
        
        const reader = new FileReader();
        const imgData = await new Promise<string>((resolve, reject) => {
          reader.onload = e => resolve(e.target?.result as string);
          reader.onerror = e => reject(e);
          reader.readAsDataURL(imgBlob);
        });

        const imgProps = doc.getImageProperties(imgData);
        const imgWidth = 100;
        const imgHeight = (imgProps.height * imgWidth) / imgProps.width;

        if (y + imgHeight > doc.internal.pageSize.getHeight() - 20) {
            doc.addPage();
            y = 20;
        }
        
        doc.addImage(imgData, 'JPEG', 14, y, imgWidth, imgHeight);

      } catch (error) {
        console.error("Error adding image to PDF: ", error);
        toast({
            variant: "destructive",
            title: "Erro ao gerar PDF",
            description: "Não foi possível carregar a imagem anexa.",
        });
      }
    }

    doc.save(`registro_comportamental_${record.id.substring(0, 8)}.pdf`);
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Registro Comportamental</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Consulte e analise as observações comportamentais da equipe.</p>
        </div>
         <Button asChild>
          <Link href="/dashboard/behavioral-records/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Novo Registro
          </Link>
        </Button>
      </header>
      
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Registros Salvos</CardTitle>
          <Button variant="outline" onClick={handleDownloadExcel}>
            <Download className="mr-2 h-4 w-4" />
            Baixar Excel
          </Button>
        </CardHeader>
        <CardContent>
             <div className="mb-6 p-4 border rounded-lg bg-muted/50">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Input 
                      placeholder="Filtrar por funcionário..." 
                      value={filters.employeeName} 
                      onChange={(e) => handleFilterChange('employeeName', e.target.value)}
                  />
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
                      <XIcon className="mr-2 h-4 w-4" />
                      Limpar Filtros
                  </Button>
                </div>
             </div>
             {loading ? (
                <p>Carregando registros...</p>
             ) : (
                <div className="space-y-4">
                    {paginatedRecords.map(record => (
                        <div key={record.id} className="border p-4 rounded-lg flex justify-between items-center">
                            <div>
                               <p className="font-semibold">{record.behavior}</p>
                               <p className="text-sm text-muted-foreground">Observador: {record.observer} em {formatUTCDate(record.date)}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Badge>{record.location}</Badge>
                                <Button variant="outline" size="icon" asChild>
                                  <Link href={`/dashboard/behavioral-records/${record.id}`}>
                                    <Eye className="h-4 w-4" />
                                  </Link>
                                </Button>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="icon">
                                            <MoreVertical className="h-4 w-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent>
                                        <DropdownMenuItem asChild>
                                          <Link href={`/dashboard/behavioral-records/form?id=${record.id}`}>Editar</Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => handleGeneratePdf(record)}>
                                          <FileText className="mr-2 h-4 w-4"/> Gerar PDF
                                        </DropdownMenuItem>
                                        {userProfile === 'Administrador' && (
                                            <DropdownMenuItem onClick={() => openDeleteDialog(record)} className="text-destructive">
                                              <Trash2 className="mr-2 h-4 w-4"/>Excluir
                                            </DropdownMenuItem>
                                        )}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </div>
                    ))}
                </div>
             )}
        </CardContent>
        <CardFooter className="flex justify-end items-center gap-4">
          <span className="text-sm text-muted-foreground">
            Página {currentPage} de {totalPages}
          </span>
          <Button
            variant="outline"
            onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
            disabled={currentPage === 1}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
            disabled={currentPage === totalPages}
          >
            Próximo
          </Button>
        </CardFooter>
      </Card>
      
      <div className="grid grid-cols-1 gap-8 items-start">
        <Card>
          <CardHeader>
            <CardTitle>Registros por Mês</CardTitle>
            <CardDescription>Visualização da quantidade de registros comportamentais por mês.</CardDescription>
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
                <Bar dataKey="total" name="Nº de Registros" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
                  <LabelList position="insideTop" className="fill-white" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registros por Observador</CardTitle>
            <CardDescription>Visualização da quantidade de registros por observador por mês.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={350}>
              <BarChart data={recordsByObserver}>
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
                {Object.keys(observerColors).map(observer => (
                  <Bar key={observer} dataKey={observer} fill={observerColors[observer]} radius={[4, 4, 0, 0]}>
                    <LabelList position="insideTop" className="fill-white" />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
      
       <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. Você tem certeza que deseja excluir este registro?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

