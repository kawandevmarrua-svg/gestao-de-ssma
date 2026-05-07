
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PlusCircle, MoreHorizontal, Edit, X, Download, AlertTriangle, ShieldX, CalendarClock, Trash2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { format, parseISO, differenceInDays, startOfToday } from 'date-fns';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { collection, getDocs, doc, deleteDoc, query, orderBy, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import Link from 'next/link';
import { onAuthStateChanged } from 'firebase/auth';


interface Employee {
  id: string;
  name: string;
  func: string;
  status: 'Ativo' | 'Inativo';
}

interface Training {
  id: string;
  name: string;
}

type TrainingStatus = 'Apto' | 'Inapto';
type TrainingCategory = 'Saúde' | 'Segurança' | 'Meio Ambiente';
type VigenciaStatus = 'Vencido' | 'Vence em 7 dias' | 'Vence em 30 dias' | 'Vigente';

interface TrainingRecord {
  id: string;
  plantId: string;
  employeeId: string;
  trainingId: string;
  category: TrainingCategory;
  realizationDate: string;
  expirationDate: string;
  status: TrainingStatus;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentPath: string | null;
}

const getVigencia = (expirationDate: string): { text: VigenciaStatus; color: string } => {
    const today = startOfToday();
    const expDate = parseISO(expirationDate);
    const daysRemaining = differenceInDays(expDate, today);

    if (daysRemaining < 0) return { text: 'Vencido', color: 'bg-red-500 text-white' };
    if (daysRemaining <= 7) return { text: 'Vence em 7 dias', color: 'bg-orange-500 text-white' };
    if (daysRemaining <= 30) return { text: 'Vence em 30 dias', color: 'bg-yellow-400 text-black' };
    return { text: 'Vigente', color: 'bg-green-500 text-white' };
};


export default function TrainingRegistrationPage() {
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);

  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  
  const [deletingRecord, setDeletingRecord] = useState<TrainingRecord | null>(null);
  
  const [filters, setFilters] = useState({
    employeeId: 'all',
    trainingId: 'all',
    status: 'all',
    vigencia: 'all',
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
        setLoading(true);
        const plantId = localStorage.getItem('selectedPlantId');
        if (!plantId && userProfile !== 'Administrador') {
            setLoading(false);
            return;
        }
        try {
            let recordsQuery, employeesQuery;
            if (userProfile === 'Administrador') {
                recordsQuery = getDocs(query(collection(db, 'training-records'), orderBy('realizationDate', 'desc')));
                employeesQuery = getDocs(query(collection(db, 'employees'), orderBy('name')));
            } else {
                recordsQuery = getDocs(query(collection(db, 'training-records'), where('plantId', '==', plantId), orderBy('realizationDate', 'desc')));
                employeesQuery = getDocs(query(collection(db, 'employees'), where('plantId', '==', plantId), orderBy('name')));
            }

            const [recordsSnapshot, trainingsSnapshot, employeesSnapshot] = await Promise.all([
                recordsQuery,
                getDocs(query(collection(db, 'trainings'), orderBy('name'))),
                employeesQuery
            ]);

            const fetchedRecords: TrainingRecord[] = [];
            recordsSnapshot.forEach(doc => fetchedRecords.push({ id: doc.id, ...doc.data() } as TrainingRecord));
            setRecords(fetchedRecords);

            const fetchedTrainings: Training[] = [];
            trainingsSnapshot.forEach(doc => fetchedTrainings.push({ id: doc.id, ...doc.data() } as Training));
            setTrainings(fetchedTrainings);

            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee));
            setEmployees(fetchedEmployees);

        } catch (error) {
            console.error("Error fetching initial data: ", error);
        } finally {
            setLoading(false);
        }
    };
    
    if (userProfile !== null) {
        fetchInitialData();
    }

    return () => unsubscribe();
  }, [userProfile]);

  
  const formatUTCDate = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const summaryStats = useMemo(() => {
    const stats = {
      vencido: 0,
      vence7dias: 0,
      inapto: 0,
    };
    const activeEmployeeIds = new Set(employees.filter(e => e.status === 'Ativo').map(e => e.id));

    records.forEach(record => {
      const vigencia = getVigencia(record.expirationDate).text;

      if (activeEmployeeIds.has(record.employeeId)) {
        if (vigencia === 'Vencido') {
          stats.vencido++;
        }
        if (vigencia === 'Vence em 7 dias') {
          stats.vence7dias++;
        }
      }
      
      if (record.status === 'Inapto') {
        stats.inapto++;
      }
    });
    return stats;
  }, [records, employees]);
  
  const filteredRecords = useMemo(() => {
    return records.filter(record => {
        const vigenciaStatus = getVigencia(record.expirationDate).text;
        const employeeMatch = filters.employeeId === 'all' || record.employeeId === filters.employeeId;
        const trainingMatch = filters.trainingId === 'all' || record.trainingId === filters.trainingId;
        const statusMatch = filters.status === 'all' || (vigenciaStatus === 'Vencido' ? 'Inapto' : record.status) === filters.status;
        const vigenciaMatch = filters.vigencia === 'all' || vigenciaStatus === filters.vigencia;
        return employeeMatch && trainingMatch && statusMatch && vigenciaMatch;
    });
  }, [records, filters]);
  
  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredRecords.slice(startIndex, endIndex);
  }, [filteredRecords, currentPage]);

  const totalPages = Math.ceil(filteredRecords.length / ITEMS_PER_PAGE);

  const handleFilterChange = (filterName: keyof typeof filters, value: string) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setFilters({ employeeId: 'all', trainingId: 'all', status: 'all', vigencia: 'all' });
  };

  const openDeleteDialog = (record: TrainingRecord) => {
    setDeletingRecord(record);
    setIsDeleteAlertOpen(true);
  };
  
  const handleDeleteRecord = async () => {
      if (!deletingRecord) return;
      try {
          await deleteDoc(doc(db, 'training-records', deletingRecord.id));
          setRecords(records.filter(r => r.id !== deletingRecord.id));
      } catch (error) {
          console.error("Error deleting record: ", error);
      }
      setIsDeleteAlertOpen(false);
      setDeletingRecord(null);
  };

  const handleDownloadExcel = () => {
    const dataToExport = filteredRecords.map(record => {
      const employee = employees.find(e => e.id === record.employeeId);
      const training = trainings.find(t => t.id === record.trainingId);
      const vigencia = getVigencia(record.expirationDate);
      const displayStatus = vigencia.text === 'Vencido' ? 'Inapto' : record.status;

      return {
        'ID': record.id,
        'Funcionário': employee?.name || 'N/A',
        'Função': employee?.func || 'N/A',
        'Treinamento': training?.name || 'N/A',
        'Categoria': record.category,
        'Data de Realização': formatUTCDate(record.realizationDate),
        'Data de Vencimento': formatUTCDate(record.expirationDate),
        'Status': displayStatus,
        'Vigência': vigencia.text,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Registros de Treinamento');
    XLSX.writeFile(workbook, 'registros_de_treinamento.xlsx');
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Controle de Treinamentos</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Gerencie a capacitação e a conformidade da sua equipe.</p>
        </div>
        <Button asChild>
            <Link href="/dashboard/training/form">
              <PlusCircle className="mr-2 h-4 w-4" />
              Registrar Treinamento
            </Link>
        </Button>
      </header>
      
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Treinamentos Vencidos</CardTitle>
                <AlertTriangle className="h-4 w-4 text-red-500" />
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{summaryStats.vencido}</div>
                <p className="text-xs text-muted-foreground">Total de registros fora da validade de funcionários ativos</p>
            </CardContent>
        </Card>
        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Vencem em 7 Dias</CardTitle>
                <CalendarClock className="h-4 w-4 text-orange-500" />
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{summaryStats.vence7dias}</div>
                <p className="text-xs text-muted-foreground">Registros que expiram na próxima semana</p>
            </CardContent>
        </Card>
        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Funcionários Inaptos</CardTitle>
                <ShieldX className="h-4 w-4 text-gray-500" />
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{summaryStats.inapto}</div>
                <p className="text-xs text-muted-foreground">Funcionários com status inapto em algum treinamento</p>
            </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Histórico de Registros</CardTitle>
            <CardDescription>Lista de todos os treinamentos registrados. Use os filtros para refinar a busca.</CardDescription>
          </div>
          <Button variant="outline" onClick={handleDownloadExcel}>
            <Download className="mr-2 h-4 w-4" />
            Baixar Excel
          </Button>
        </CardHeader>
        <CardContent>
            <div className="mb-6 p-4 border rounded-lg bg-muted/50">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <Select value={filters.employeeId} onValueChange={(v) => handleFilterChange('employeeId', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Funcionário" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todos Funcionários</SelectItem>
                          {employees.map(emp => <SelectItem key={emp.id} value={emp.id.toString()}>{emp.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                   <Select value={filters.trainingId} onValueChange={(v) => handleFilterChange('trainingId', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Treinamento" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todos Treinamentos</SelectItem>
                          {trainings.map(t => <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                  <Select value={filters.status} onValueChange={(v) => handleFilterChange('status', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Status" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todos Status</SelectItem>
                          <SelectItem value="Apto">Apto</SelectItem>
                          <SelectItem value="Inapto">Inapto</SelectItem>
                      </SelectContent>
                  </Select>
                  <Select value={filters.vigencia} onValueChange={(v) => handleFilterChange('vigencia', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Vigência" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todas Vigências</SelectItem>
                          <SelectItem value="Vigente">Vigente</SelectItem>
                          <SelectItem value="Vence em 30 dias">Vence em 30 dias</SelectItem>
                          <SelectItem value="Vence em 7 dias">Vence em 7 dias</SelectItem>
                          <SelectItem value="Vencido">Vencido</SelectItem>
                      </SelectContent>
                  </Select>
                  <Button variant="ghost" onClick={clearFilters}>
                      <X className="mr-2 h-4 w-4" />
                      Limpar Filtros
                  </Button>
              </div>
            </div>
           <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Funcionário</TableHead>
                        <TableHead>Treinamento</TableHead>
                        <TableHead>Data de Realização</TableHead>
                        <TableHead>Data de Vencimento</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Vigência</TableHead>
                        <TableHead>Anexo</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {paginatedRecords.map(record => {
                        const employee = employees.find(e => e.id === record.employeeId);
                        const training = trainings.find(t => t.id === record.trainingId);
                        const vigencia = getVigencia(record.expirationDate);
                        const displayStatus = vigencia.text === 'Vencido' ? 'Inapto' : record.status;
                        const displayStatusClass = displayStatus === 'Apto' ? 'bg-green-500' : '';

                        return (
                            <TableRow key={record.id}>
                                <TableCell className="max-w-[200px] truncate">{employee?.name}</TableCell>
                                <TableCell className="max-w-[200px] truncate">{training?.name}</TableCell>
                                <TableCell>{formatUTCDate(record.realizationDate)}</TableCell>
                                <TableCell>{formatUTCDate(record.expirationDate)}</TableCell>
                                <TableCell>
                                    <Badge variant={displayStatus === 'Apto' ? 'default' : 'destructive'} className={displayStatusClass}>{displayStatus}</Badge>
                                </TableCell>
                                <TableCell>
                                    <Badge className={vigencia.color}>{vigencia.text}</Badge>
                                </TableCell>
                                <TableCell>
                                  {record.attachmentUrl ? (
                                    <Button asChild variant="outline" size="icon">
                                      <a href={record.attachmentUrl} target="_blank" rel="noopener noreferrer" download={record.attachmentName ?? undefined}>
                                        <Download className="h-4 w-4" />
                                      </a>
                                    </Button>
                                  ) : (
                                    <span className="text-muted-foreground text-xs">N/A</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right">
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="icon">
                                          <MoreHorizontal className="h-4 w-4" />
                                        </Button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent>
                                        <DropdownMenuItem asChild>
                                            <Link href={`/dashboard/training/form?id=${record.id}`}>
                                                <Edit className="mr-2 h-4 w-4" />
                                                Editar
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem className="text-destructive" onClick={() => openDeleteDialog(record)}>
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            Excluir
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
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
      
      <Card>
        <CardHeader>
            <div className="flex justify-between items-center">
                <div>
                    <CardTitle>Matriz de Treinamentos</CardTitle>
                    <CardDescription>
                        Visualização do status dos treinamentos por funcionário.
                    </CardDescription>
                </div>
                <Button asChild variant="outline">
                    <Link href="/dashboard/training/matrix">
                        Ver Matriz Completa
                    </Link>
                </Button>
            </div>
        </CardHeader>
        <CardContent>
            <p className="text-sm text-muted-foreground text-center py-4">
                A matriz de treinamentos está disponível em uma página dedicada para melhor visualização.
            </p>
        </CardContent>
    </Card>

       <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. Você tem certeza que deseja excluir este registro de treinamento?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteRecord} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
