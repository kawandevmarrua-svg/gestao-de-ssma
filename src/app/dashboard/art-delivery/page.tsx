'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import {
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  Check,
  ShieldAlert,
  X,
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
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { format, parseISO, startOfWeek, endOfWeek, eachDayOfInterval, addWeeks, subWeeks, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

interface ArtDeliveryRecord {
  id: string;
  plantId: string;
  date: string;
  comment?: string;
  employeeId: string;
  employeeName: string;
  createdBy: string;
  status: 'present' | 'exception';
  justification?: string;
}

interface Employee {
    id: string;
    name: string;
    status: 'Ativo' | 'Inativo';
}

export default function ArtDeliveryPage() {
  const [artRecords, setArtRecords] = useState<ArtDeliveryRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;
  const { toast } = useToast();

  const [currentWeek, setCurrentWeek] = useState(new Date());
  const [matrixSearchTerm, setMatrixSearchTerm] = useState('');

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

    const fetchArtRecords = async () => {
      setLoading(true);
      const plantId = localStorage.getItem('selectedPlantId');
      if (!plantId && userProfile !== 'Administrador') {
        setLoading(false);
        return;
      }

      try {
        let artQuery, employeesQuery;
        if (userProfile === 'Administrador') {
          artQuery = query(collection(db, 'art-deliveries'), orderBy('date', 'desc'));
          employeesQuery = query(collection(db, 'employees'), where('status', '==', 'Ativo'), orderBy('name'));
        } else {
          artQuery = query(
            collection(db, 'art-deliveries'),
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
        
        const [artSnapshot, employeesSnapshot] = await Promise.all([
            getDocs(artQuery),
            getDocs(employeesQuery)
        ]);

        const fetchedRecords: ArtDeliveryRecord[] = [];
        artSnapshot.forEach((doc) => {
          fetchedRecords.push({ id: doc.id, ...doc.data() } as ArtDeliveryRecord);
        });
        setArtRecords(fetchedRecords);

        const fetchedEmployees: Employee[] = [];
        employeesSnapshot.forEach((doc) => {
            fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
        });
        setEmployees(fetchedEmployees);

      } catch (error) {
        console.error('Error fetching ART records: ', error);
        toast({
          variant: 'destructive',
          title: 'Erro',
          description: 'Não foi possível carregar os registros de ART.',
        });
      } finally {
        setLoading(false);
      }
    };
    fetchArtRecords();
  }, [userProfile, toast]);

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
            const record = artRecords.find(record => 
                isSameDay(parseISO(record.date), day) && record.employeeId === employee.id
            );
            return record ? { status: record.status, comment: record.comment, justification: record.justification } : { status: 'absent' };
        });
        return { employeeName: employee.name, attendance };
    });
  }, [filteredMatrixEmployees, artRecords, weekDays]);
  
  const paginatedAttendanceMatrix = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return attendanceMatrix.slice(startIndex, endIndex);
  }, [attendanceMatrix, currentPage]);

  const totalMatrixPages = Math.ceil(attendanceMatrix.length / ITEMS_PER_PAGE);


  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Entrega de ART
          </h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
            Acompanhe a entrega de ARTs para a equipe.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/art-delivery/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Novo Registro
          </Link>
        </Button>
      </header>

      <Card>
          <CardHeader>
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle>Matriz de Entrega Semanal</CardTitle>
                  <CardDescription>
                      Entregas de {format(weekDays[0], 'dd/MM')} a {format(weekDays[6], 'dd/MM/yyyy')}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                    <Input
                      placeholder="Buscar por funcionário..."
                      value={matrixSearchTerm}
                      onChange={(e) => {
                        setMatrixSearchTerm(e.target.value);
                        setCurrentPage(1);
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
                                {attendance.map((statusInfo, index) => (
                                    <TableCell key={index} className="text-center">
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button variant="ghost" size="icon" className="cursor-pointer">
                                                    {statusInfo.status === 'present' && <Check className="h-5 w-5 text-green-500 mx-auto" />}
                                                    {statusInfo.status === 'absent' && <X className="h-5 w-5 text-red-500 mx-auto" />}
                                                    {statusInfo.status === 'exception' && <ShieldAlert className="h-5 w-5 text-yellow-500 mx-auto" />}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent>
                                                {statusInfo.status === 'present' && <p className="text-sm">{statusInfo.comment || 'Nenhum comentário.'}</p>}
                                                {statusInfo.status === 'exception' && <p className="text-sm">Justificativa: {statusInfo.justification || 'Não informado.'}</p>}
                                                {statusInfo.status === 'absent' && <p className="text-sm">Nenhum registro encontrado.</p>}
                                            </PopoverContent>
                                        </Popover>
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
                Página {currentPage} de {totalMatrixPages}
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
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalMatrixPages))}
                disabled={currentPage === totalMatrixPages}
              >
                Próximo
              </Button>
            </CardFooter>
          )}
      </Card>
    </div>
  );
}
