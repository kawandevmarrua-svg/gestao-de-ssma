
'use client';

import React, { useState, useMemo, useEffect } from 'react';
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
import { ArrowLeft } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { format, parseISO, differenceInDays, startOfToday, isBefore } from 'date-fns';
import { collection, getDocs, query, orderBy, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import Link from 'next/link';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';


interface Employee {
  id: string;
  name: string;
  func: string;
}

interface Training {
  id: string;
  name: string;
}

type TrainingStatus = 'Apto' | 'Inapto';
type VigenciaStatus = 'Vencido' | 'Vence em 7 dias' | 'Vence em 30 dias' | 'Vigente';

interface TrainingRecord {
  id: string;
  employeeId: string;
  trainingId: string;
  realizationDate: string;
  expirationDate: string;
  status: TrainingStatus;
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

export default function TrainingMatrixPage() {
    const router = useRouter();
    const [records, setRecords] = useState<TrainingRecord[]>([]);
    const [trainings, setTrainings] = useState<Training[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [userProfile, setUserProfile] = useState<string | null>(null);
    const ITEMS_PER_PAGE = 7;

    const today = useMemo(() => startOfToday(), []);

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

    const filteredEmployees = useMemo(() => {
        const employeesWithRecordsIds = new Set(records.map(record => record.employeeId));
        let employeesToShow = employees.filter(employee => employeesWithRecordsIds.has(employee.id));
        if (searchTerm) {
            employeesToShow = employeesToShow.filter(employee =>
                employee.name.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }
        return employeesToShow;
    }, [employees, records, searchTerm]);

    const paginatedEmployees = useMemo(() => {
        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
        const endIndex = startIndex + ITEMS_PER_PAGE;
        return filteredEmployees.slice(startIndex, endIndex);
    }, [filteredEmployees, currentPage]);

    const totalPages = Math.ceil(filteredEmployees.length / ITEMS_PER_PAGE);

    const truncateText = (text: string, maxLength: number) => {
        if (text.length <= maxLength) {
          return text;
        }
        return text.substring(0, maxLength) + '...';
    };

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Matriz de Treinamentos</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Visualização completa do status dos treinamentos por funcionário.
                    </p>
                </div>
            </header>
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <Input
                            placeholder="Buscar funcionário..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="max-w-xs"
                        />
                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1.5"><div className="h-3 w-3 rounded-full bg-green-500"></div>Vigente</span>
                            <span className="flex items-center gap-1.5"><div className="h-3 w-3 rounded-full bg-yellow-400"></div>Vence em 30 dias</span>
                            <span className="flex items-center gap-1.5"><div className="h-3 w-3 rounded-full bg-orange-500"></div>Vence em 7 dias</span>
                            <span className="flex items-center gap-1.5"><div className="h-3 w-3 rounded-full bg-red-500"></div>Vencido</span>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto">
                        <TooltipProvider>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="sticky left-0 bg-card z-10 min-w-[250px]">Funcionário / Status</TableHead>
                                        {trainings.map(t => (
                                            <TableHead key={t.id} className="text-center min-w-[150px]">
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <span className="block truncate">{truncateText(t.name, 20)}</span>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                        <p>{t.name}</p>
                                                    </TooltipContent>
                                                </Tooltip>
                                            </TableHead>
                                        ))}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow><TableCell colSpan={trainings.length + 1} className="text-center">Carregando...</TableCell></TableRow>
                                    ) : paginatedEmployees.map(employee => {
                                        const employeeRecords = records.filter(r => r.employeeId === employee.id);
                                        const isInapto = employeeRecords.some(r => isBefore(parseISO(r.expirationDate), today));
                                        const overallStatus = isInapto ? 'Inapto' : 'Apto';

                                        return (
                                            <TableRow key={employee.id}>
                                                <TableCell className="font-medium sticky left-0 bg-card z-10">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="truncate max-w-[150px]" title={employee.name}>{employee.name}</span>
                                                        <Badge variant={overallStatus === 'Apto' ? 'default' : 'destructive'} className={cn('text-[10px] px-1.5 h-5', overallStatus === 'Apto' ? 'bg-green-500' : '')}>
                                                            {overallStatus}
                                                        </Badge>
                                                    </div>
                                                </TableCell>
                                                {trainings.map(training => {
                                                    const record = employeeRecords.find(r => r.trainingId === training.id);
                                                    if (!record) return <TableCell key={training.id} className="text-center text-muted-foreground">-</TableCell>;
                                                    
                                                    const vigencia = getVigencia(record.expirationDate);

                                                    return (
                                                        <TableCell key={training.id} className="text-center">
                                                            <div className="flex flex-col items-center gap-1">
                                                                <Popover>
                                                                    <PopoverTrigger asChild>
                                                                        <Badge className={`${vigencia.color} cursor-pointer text-[10px]`}>{vigencia.text}</Badge>
                                                                    </PopoverTrigger>
                                                                    <PopoverContent className="w-auto p-2 text-sm">
                                                                        <span>Vence em: {formatUTCDate(record.expirationDate)}</span>
                                                                    </PopoverContent>
                                                                </Popover>
                                                            </div>
                                                        </TableCell>
                                                    );
                                                })}
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </TooltipProvider>
                    </div>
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
        </div>
    );
}
