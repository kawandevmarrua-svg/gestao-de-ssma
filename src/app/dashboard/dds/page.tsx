
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  doc,
  deleteDoc,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { db, auth, storage } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { deleteObject, ref } from 'firebase/storage';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  PlusCircle,
  MoreHorizontal,
  Edit,
  Trash2,
  Eye,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  ShieldAlert,
} from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { format, parseISO, startOfWeek, endOfWeek, eachDayOfInterval, addWeeks, subWeeks, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';


interface Attachment {
  name: string;
  url: string;
  path: string;
}

interface ExceptedAttendee {
    id: string;
    name: string;
    justification: string;
}

interface DdsRecord {
  id: string;
  plantId: string;
  date: string;
  theme: string;
  objective: string;
  attendees: { id: string; name: string }[];
  exceptedAttendees?: ExceptedAttendee[];
  photos: Attachment[];
  createdBy: string;
}

interface Employee {
    id: string;
    name: string;
    status: 'Ativo' | 'Inativo';
}

export default function DdsListPage() {
  const [ddsRecords, setDdsRecords] = useState<DdsRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState<DdsRecord | null>(null);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;
  const { toast } = useToast();

  const [currentWeek, setCurrentWeek] = useState(new Date());
  const [matrixSearchTerm, setMatrixSearchTerm] = useState('');
  const [matrixCurrentPage, setMatrixCurrentPage] = useState(1);
  const MATRIX_ITEMS_PER_PAGE = 10;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        const userQuery = query(
          collection(db, 'users'),
          where('email', '==', user.email)
        );
        getDocs(userQuery).then((querySnapshot) => {
          if (!querySnapshot.empty) {
            setUserProfile(querySnapshot.docs[0].data().profile);
          }
        });
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (userProfile === null) return;

    const fetchDdsRecords = async () => {
      setLoading(true);
      const plantId = localStorage.getItem('selectedPlantId');
      if (!plantId && userProfile !== 'Administrador') {
        setLoading(false);
        return;
      }

      try {
        let ddsQuery, employeesQuery;
        if (userProfile === 'Administrador') {
          ddsQuery = query(collection(db, 'dds'), orderBy('date', 'desc'));
          employeesQuery = query(collection(db, 'employees'), where('status', '==', 'Ativo'), orderBy('name'));
        } else {
          ddsQuery = query(
            collection(db, 'dds'),
            where('plantId', '==', plantId),
            orderBy('date', 'desc')
          );
          employeesQuery = query(
            collection(db, 'employees'),
            where('plantId', '==', plantId),
            where('status', '==', 'Ativo'),
            orderBy('name')
          );
        }
        
        const [ddsSnapshot, employeesSnapshot] = await Promise.all([
            getDocs(ddsQuery),
            getDocs(employeesQuery)
        ]);

        const fetchedRecords: DdsRecord[] = [];
        ddsSnapshot.forEach((doc) => {
          fetchedRecords.push({ id: doc.id, ...doc.data() } as DdsRecord);
        });
        setDdsRecords(fetchedRecords);

        const fetchedEmployees: Employee[] = [];
        employeesSnapshot.forEach((doc) => {
            fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
        });
        setEmployees(fetchedEmployees);

      } catch (error) {
        console.error('Error fetching DDS records: ', error);
        toast({
          variant: 'destructive',
          title: 'Erro',
          description: 'Não foi possível carregar os registros de DDS.',
        });
      } finally {
        setLoading(false);
      }
    };
    fetchDdsRecords();
  }, [userProfile, toast]);

  const openDeleteDialog = (record: DdsRecord) => {
    setDeletingRecord(record);
    setIsDeleteAlertOpen(true);
  };

  const handleDeleteRecord = async () => {
    if (!deletingRecord) return;
    try {
      // Delete photos from storage
      for (const photo of deletingRecord.photos) {
        if (photo.path) {
          const photoRef = ref(storage, photo.path);
          await deleteObject(photoRef);
        }
      }
      // Delete document from firestore
      await deleteDoc(doc(db, 'dds', deletingRecord.id));
      setDdsRecords(ddsRecords.filter((r) => r.id !== deletingRecord.id));
      toast({ title: 'Sucesso', description: 'Registro de DDS excluído.' });
    } catch (error) {
      console.error('Error deleting DDS record:', error);
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: 'Não foi possível excluir o registro.',
      });
    } finally {
      setIsDeleteAlertOpen(false);
      setDeletingRecord(null);
    }
  };

  const formatUTCDate = (dateString: string) => {
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return ddsRecords.slice(startIndex, endIndex);
  }, [ddsRecords, currentPage]);

  const totalPages = Math.ceil(ddsRecords.length / ITEMS_PER_PAGE);

  const weekDays = useMemo(() => {
    const start = startOfWeek(currentWeek, { weekStartsOn: 1 }); // Monday
    const end = endOfWeek(currentWeek, { weekStartsOn: 1 }); // Sunday
    return eachDayOfInterval({ start, end }); // Monday to Sunday
  }, [currentWeek]);

  const filteredMatrixEmployees = useMemo(() => {
    return employees.filter(employee =>
      employee.name.toLowerCase().includes(matrixSearchTerm.toLowerCase())
    );
  }, [employees, matrixSearchTerm]);

  const attendanceMatrix = useMemo(() => {
    return filteredMatrixEmployees.map(employee => {
        const attendance = weekDays.map(day => {
            const ddsOnDay = ddsRecords.find(record => isSameDay(parseISO(record.date), day));
            if (!ddsOnDay) return { status: 'absent' };
            if (ddsOnDay.attendees.some(attendee => attendee.id === employee.id)) {
                return { status: 'present' };
            }
            const exception = ddsOnDay.exceptedAttendees?.find(attendee => attendee.id === employee.id);
            if (exception) {
                return { status: 'exception', justification: exception.justification };
            }
            return { status: 'absent' };
        });
        return { employeeName: employee.name, attendance };
    });
  }, [filteredMatrixEmployees, ddsRecords, weekDays]);
  
  const paginatedAttendanceMatrix = useMemo(() => {
    const startIndex = (matrixCurrentPage - 1) * MATRIX_ITEMS_PER_PAGE;
    const endIndex = startIndex + MATRIX_ITEMS_PER_PAGE;
    return attendanceMatrix.slice(startIndex, endIndex);
  }, [attendanceMatrix, matrixCurrentPage]);

  const totalMatrixPages = Math.ceil(attendanceMatrix.length / MATRIX_ITEMS_PER_PAGE);


  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Diálogo Diário de Segurança (DDS)
          </h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
            Gerencie os registros de DDS da sua equipe.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/dds/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Novo Registro de DDS
          </Link>
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Registros</CardTitle>
          <CardDescription>
            Lista de todos os DDS registrados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Tema</TableHead>
                <TableHead>Nº de Participantes</TableHead>
                <TableHead>Nº de Fotos</TableHead>
                <TableHead>Registrado por</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center">
                    Carregando...
                  </TableCell>
                </TableRow>
              ) : paginatedRecords.length > 0 ? (
                paginatedRecords.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell>{formatUTCDate(record.date)}</TableCell>
                    <TableCell className="font-medium max-w-xs truncate">{record.theme}</TableCell>
                    <TableCell>{record.attendees.length}</TableCell>
                    <TableCell>{record.photos.length}</TableCell>
                    <TableCell>{record.createdBy}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem asChild>
                            <Link href={`/dashboard/dds/${record.id}`}>
                              <Eye className="mr-2 h-4 w-4" />
                              Ver Detalhes
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/dashboard/dds/form?id=${record.id}`}>
                              <Edit className="mr-2 h-4 w-4" />
                              Editar
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => openDeleteDialog(record)}
                            className="text-destructive"
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Excluir
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center">
                    Nenhum registro de DDS encontrado.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        {totalPages > 1 && (
          <CardFooter className="flex justify-end items-center gap-4">
            <span className="text-sm text-muted-foreground">
              Página {currentPage} de {totalPages}
            </span>
            <Button
              variant="outline"
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                setCurrentPage((prev) => Math.min(prev + 1, totalPages))
              }
              disabled={currentPage === totalPages}
            >
              Próximo
            </Button>
          </CardFooter>
        )}
      </Card>

      <Card>
          <CardHeader>
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle>Matriz de Presença Semanal</CardTitle>
                  <CardDescription>
                      Presença dos funcionários nos DDS de {format(weekDays[0], 'dd/MM')} a {format(weekDays[6], 'dd/MM/yyyy')}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                    <Input
                      placeholder="Buscar por funcionário..."
                      value={matrixSearchTerm}
                      onChange={(e) => {
                        setMatrixSearchTerm(e.target.value);
                        setMatrixCurrentPage(1);
                      }}
                      className="max-w-xs"
                    />
                    <Button variant="outline" size="icon" onClick={() => setCurrentWeek(subWeeks(currentWeek, 1))}>
                        <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={() => setCurrentWeek(addWeeks(currentWeek, 1))}>
                        <ChevronRight className="h-4 w-4" />
                    </Button>
                </div>
              </div>
          </CardHeader>
          <CardContent>
              <TooltipProvider>
              <Table>
                  <TableHeader>
                      <TableRow>
                          <TableHead>Funcionário</TableHead>
                          {weekDays.map(day => (
                              <TableHead key={day.toISOString()} className="text-center">{format(day, 'EEE dd/MM', { locale: ptBR })}</TableHead>
                          ))}
                      </TableRow>
                  </TableHeader>
                  <TableBody>
                      {loading ? (
                          <TableRow><TableCell colSpan={8} className="text-center">Carregando...</TableCell></TableRow>
                      ) : paginatedAttendanceMatrix.length > 0 ? (
                        paginatedAttendanceMatrix.map(({ employeeName, attendance }) => (
                            <TableRow key={employeeName}>
                                <TableCell className="font-medium">{employeeName}</TableCell>
                                {attendance.map((status, index) => (
                                    <TableCell key={index} className="text-center">
                                        {status.status === 'present' && <Check className="h-5 w-5 text-green-500 mx-auto" />}
                                        {status.status === 'absent' && <X className="h-5 w-5 text-red-500 mx-auto" />}
                                        {status.status === 'exception' && (
                                            <Tooltip>
                                                <TooltipTrigger>
                                                    <ShieldAlert className="h-5 w-5 text-yellow-500 mx-auto" />
                                                </TooltipTrigger>
                                                <TooltipContent>
                                                    <p>{status.justification || 'Sem justificativa'}</p>
                                                </TooltipContent>
                                            </Tooltip>
                                        )}
                                    </TableCell>
                                ))}
                            </TableRow>
                        ))
                      ) : (
                          <TableRow><TableCell colSpan={8} className="text-center">Nenhum funcionário ativo encontrado.</TableCell></TableRow>
                      )}
                  </TableBody>
              </Table>
              </TooltipProvider>
          </CardContent>
          {totalMatrixPages > 1 && (
            <CardFooter className="flex justify-end items-center gap-4">
              <span className="text-sm text-muted-foreground">
                Página {matrixCurrentPage} de {totalMatrixPages}
              </span>
              <Button
                variant="outline"
                onClick={() => setMatrixCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={matrixCurrentPage === 1}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                onClick={() => setMatrixCurrentPage(prev => Math.min(prev + 1, totalMatrixPages))}
                disabled={matrixCurrentPage === totalMatrixPages}
              >
                Próximo
              </Button>
            </CardFooter>
          )}
      </Card>

      <AlertDialog
        open={isDeleteAlertOpen}
        onOpenChange={setIsDeleteAlertOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Você tem certeza que deseja
              excluir este registro de DDS? Todas as fotos associadas
              também serão excluídas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteRecord}
              className="bg-destructive hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
