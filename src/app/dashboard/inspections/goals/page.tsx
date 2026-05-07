

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  setDoc,
  doc,
  deleteDoc,
  query,
  orderBy,
  writeBatch,
  where,
} from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { PlusCircle, Edit, Trash2, Download, X as XIcon, Check, X, ShieldAlert, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import * as XLSX from 'xlsx';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { getDaysInMonth, startOfMonth, endOfMonth, eachWeekOfInterval, getDay, eachDayOfInterval, format, parseISO, isWithinInterval, addMonths, subMonths, getYear } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { InspectionRecord } from '../page';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { onAuthStateChanged } from 'firebase/auth';


interface User {
    id: string;
    name: string;
    profile: string;
    plantId?: string;
    plantName?: string;
}

type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';
type InspectionType = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';


interface InspectionGoal {
    id: string;
    plantId: string;
    plantName: string;
    userId: string;
    userName: string;
    profile: string;
    year: number;
    type: InspectionType;
    period: InspectionPeriod;
    quantity: number;
}

const inspectionPeriods: InspectionPeriod[] = ['Diário', 'Semanal', 'Quinzenal', 'Mensal'];
const inspectionTypes: InspectionType[] = ['Segurança', 'Meio Ambiente', 'Programa 5S'];
const ITEMS_PER_PAGE = 5;


export default function InspectionGoalsPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [inspectionGoals, setInspectionGoals] = useState<InspectionGoal[]>([]);
    const [isGoalEditDialogOpen, setIsGoalEditDialogOpen] = useState(false);
    const [editingGoal, setEditingGoal] = useState<InspectionGoal | null>(null);
    const [userProfile, setUserProfile] = useState<string | null>(null);
    const [newGoalData, setNewGoalData] = useState<{
      userIds: Set<string>;
      type: InspectionType | '';
      period: InspectionPeriod | '';
      quantity: number | string;
      year: number;
    }>({
      userIds: new Set(),
      type: '',
      period: '',
      quantity: '',
      year: new Date().getFullYear(),
    });
    const [currentGoalData, setCurrentGoalData] = useState<Partial<InspectionGoal>>({});
    
    const [goalsCurrentPage, setGoalsCurrentPage] = useState(1);
  
    const [goalFilters, setGoalFilters] = useState({
      userName: '',
      profile: 'all',
      type: 'all',
      period: 'all',
      year: 'all',
    });
    const [userSearchTerm, setUserSearchTerm] = useState('');

    const monthlyProjection = useMemo(() => {
        const year = newGoalData.year;
        const period = newGoalData.period;
        const quantity = Number(newGoalData.quantity) || 0;
        
        if (!period || !quantity) return Array(12).fill(0);

        return Array.from({ length: 12 }).map((_, monthIndex) => {
            const dateForMonth = new Date(year, monthIndex, 1);
            switch (period) {
                case 'Mensal':
                    return quantity;
                case 'Quinzenal':
                    return quantity * 2;
                case 'Semanal':
                    const weeksInMonth = eachWeekOfInterval({ start: startOfMonth(dateForMonth), end: endOfMonth(dateForMonth) });
                    let validWeeksCount = 0;
                    weeksInMonth.forEach(weekStart => {
                        const weekDays = eachDayOfInterval({ start: weekStart, end: new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000) });
                        let businessDaysInWeek = 0;
                        weekDays.forEach(day => {
                            const dayOfWeek = getDay(day);
                            if (day.getMonth() === monthIndex && dayOfWeek >= 1 && dayOfWeek <= 5) {
                                businessDaysInWeek++;
                            }
                        });
                        if (businessDaysInWeek > 2) {
                            validWeeksCount++;
                        }
                    });
                    return quantity * validWeeksCount;
                case 'Diário':
                    const totalDays = getDaysInMonth(dateForMonth);
                    let businessDays = 0;
                    for (let day = 1; day <= totalDays; day++) {
                        const currentDate = new Date(year, monthIndex, day);
                        const dayOfWeek = getDay(currentDate);
                        if (dayOfWeek >= 1 && dayOfWeek <= 5) { // Mon-Fri
                            businessDays++;
                        }
                    }
                    return quantity * businessDays;
                default:
                    return 0;
            }
        });
    }, [newGoalData.year, newGoalData.period, newGoalData.quantity]);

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
                const [goalsSnapshot, usersSnapshot] = await Promise.all([
                    getDocs(collection(db, 'inspection-goals')),
                    getDocs(collection(db, 'users')),
                ]);

                const fetchedGoals: InspectionGoal[] = [];
                goalsSnapshot.forEach(doc => {
                    fetchedGoals.push({ id: doc.id, ...doc.data() } as InspectionGoal);
                });
                setInspectionGoals(fetchedGoals);
                
                const fetchedUsers: User[] = [];
                usersSnapshot.forEach(doc => {
                    fetchedUsers.push({ id: doc.id, ...doc.data() } as User);
                });
                setUsers(fetchedUsers);
            } catch (error) {
                console.error("Error fetching data: ", error);
            } finally {
                setLoading(false);
            }
        };
        fetchInitialData();
        return () => unsubscribe();
    }, []);
    
    const calculateAnnualGoal = (goal: InspectionGoal) => {
        const year = goal.year;
        const period = goal.period;
        const quantity = Number(goal.quantity) || 0;

        if (!period || !quantity) return 0;
        
        let total = 0;
        for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
            const dateForMonth = new Date(year, monthIndex, 1);
            switch (period) {
                case 'Mensal':
                    total += quantity;
                    break;
                case 'Quinzenal':
                    total += quantity * 2;
                    break;
                case 'Semanal':
                    const weeksInMonth = eachWeekOfInterval({ start: startOfMonth(dateForMonth), end: endOfMonth(dateForMonth) });
                    let validWeeksCount = 0;
                    weeksInMonth.forEach(weekStart => {
                        const weekDays = eachDayOfInterval({ start: weekStart, end: new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000) });
                        let businessDaysInWeek = 0;
                        weekDays.forEach(day => {
                            const dayOfWeek = getDay(day);
                            if (day.getMonth() === monthIndex && dayOfWeek >= 1 && dayOfWeek <= 5) {
                                businessDaysInWeek++;
                            }
                        });
                        if (businessDaysInWeek > 2) {
                            validWeeksCount++;
                        }
                    });
                    total += quantity * validWeeksCount;
                    break;
                case 'Diário':
                    const totalDays = getDaysInMonth(dateForMonth);
                    let businessDays = 0;
                    for (let day = 1; day <= totalDays; day++) {
                        const currentDate = new Date(year, monthIndex, day);
                        const dayOfWeek = getDay(currentDate);
                        if (dayOfWeek >= 1 && dayOfWeek <= 5) { // Mon-Fri
                            businessDays++;
                        }
                    }
                    total += quantity * businessDays;
                    break;
            }
        }
        return total;
    };

    const handleGoalFilterChange = (filterName: keyof typeof goalFilters, value: string) => {
        setGoalFilters(prev => ({ ...prev, [filterName]: value }));
        setGoalsCurrentPage(1);
    };

    const clearGoalFilters = () => {
        setGoalFilters({ userName: '', profile: 'all', type: 'all', period: 'all', year: 'all' });
        setGoalsCurrentPage(1);
    };
    
    const filteredEmployeesForSelection = useMemo(() => {
        return users.filter(user => user.name.toLowerCase().includes(userSearchTerm.toLowerCase()));
    }, [users, userSearchTerm]);

    const handleEmployeeSelection = (userId: string) => {
        setNewGoalData(prev => {
            const newUserIds = new Set(prev.userIds);
            if (newUserIds.has(userId)) {
                newUserIds.delete(userId);
            } else {
                newUserIds.add(userId);
            }
            return { ...prev, userIds: newUserIds };
        });
    };

    const filteredGoals = useMemo(() => {
        return inspectionGoals.filter(goal => {
          const nameMatch = goalFilters.userName === '' || goal.userName.toLowerCase().includes(goalFilters.userName.toLowerCase());
          const profileMatch = goalFilters.profile === 'all' || goal.profile === goalFilters.profile;
          const typeMatch = goalFilters.type === 'all' || goal.type === goalFilters.type;
          const periodMatch = goalFilters.period === 'all' || goal.period === goalFilters.period;
          const yearMatch = goalFilters.year === 'all' || goal.year.toString() === goalFilters.year;
          return nameMatch && profileMatch && typeMatch && periodMatch && yearMatch;
        });
      }, [inspectionGoals, goalFilters]);
      
    const goalYears = useMemo(() => {
        const years = new Set(inspectionGoals.map(g => g.year));
        return Array.from(years).sort((a, b) => b - a);
    }, [inspectionGoals]);
      
      const paginatedGoals = useMemo(() => {
        const startIndex = (goalsCurrentPage - 1) * ITEMS_PER_PAGE;
        const endIndex = startIndex + ITEMS_PER_PAGE;
        return filteredGoals.slice(startIndex, endIndex);
      }, [filteredGoals, goalsCurrentPage]);
    
      const totalGoalPages = Math.ceil(filteredGoals.length / ITEMS_PER_PAGE);


    const handleSaveGoal = async () => {
        const { userIds, type, period, quantity, year } = newGoalData;
        if (userIds.size === 0 || !type || !period || !quantity || !year) {
            alert('Por favor, selecione ao menos um usuário e preencha todos os campos da meta.');
            return;
        }
    
        const batch = writeBatch(db);
        const goalsToAdd: InspectionGoal[] = [];

        userIds.forEach(userId => {
            const selectedUser = users.find(u => u.id === userId);
            if (!selectedUser) return;
        
            const newGoalDataToSave: Omit<InspectionGoal, 'id'> = {
                plantId: selectedUser.plantId || '',
                plantName: selectedUser.plantName || '',
                userId: selectedUser.id,
                userName: selectedUser.name,
                profile: selectedUser.profile,
                year,
                type,
                period,
                quantity: Number(quantity),
            };

            const docRef = doc(collection(db, 'inspection-goals'));
            batch.set(docRef, newGoalDataToSave);
            goalsToAdd.push({ id: docRef.id, ...newGoalDataToSave });
        });
    
        try {
            await batch.commit();
            setInspectionGoals(prev => [...prev, ...goalsToAdd].sort((a,b) => a.userName.localeCompare(b.userName)));
            setNewGoalData({ userIds: new Set(), type: '', period: '', quantity: '', year: new Date().getFullYear() });
        } catch(error) {
            console.error("Error saving goals: ", error);
        }
      };
      
      const handleDeleteGoal = async (id: string) => {
        try {
            await deleteDoc(doc(db, 'inspection-goals', id));
            setInspectionGoals(inspectionGoals.filter(goal => goal.id !== id));
        } catch(error) {
            console.error("Error deleting goal: ", error);
        }
      };
      
      const openGoalEditDialog = (goal: InspectionGoal) => {
        setEditingGoal(goal);
        setCurrentGoalData(goal);
        setIsGoalEditDialogOpen(true);
      };
      
      const handleUpdateGoal = async () => {
        if (!editingGoal || !currentGoalData.userId || !currentGoalData.type || !currentGoalData.period || !currentGoalData.quantity || !currentGoalData.year) {
            alert('Por favor, preencha todos os campos para editar a meta.');
            return;
        }
        const selectedUser = users.find(u => u.id === currentGoalData.userId);
        if (!selectedUser) {
            alert('Usuário selecionado não é válido.');
            return;
        }
    
        const updatedGoalData: Partial<InspectionGoal> = {
            userId: selectedUser.id,
            userName: selectedUser.name,
            profile: selectedUser.profile,
            year: currentGoalData.year,
            type: currentGoalData.type,
            period: currentGoalData.period,
            quantity: Number(currentGoalData.quantity),
        };
    
        try {
            const goalDocRef = doc(db, 'inspection-goals', editingGoal.id);
            await setDoc(goalDocRef, updatedGoalData, { merge: true });
            setInspectionGoals(inspectionGoals.map(goal =>
                goal.id === editingGoal.id ? { ...goal, ...updatedGoalData } as InspectionGoal : goal
            ));
            setIsGoalEditDialogOpen(false);
            setEditingGoal(null);
        } catch (error) {
            console.error("Error updating goal: ", error);
        }
      };
      
      const handleDownloadGoalsExcel = () => {
        const dataToExport = inspectionGoals.map(goal => ({
          'Ano': goal.year,
          'Nome': goal.userName,
          'Perfil': goal.profile,
          'Tipo de Inspeção': goal.type,
          'Período': goal.period,
          'Quantidade': goal.quantity,
          'Meta Anual': calculateAnnualGoal(goal),
        }));
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Metas de Inspeção');
        XLSX.writeFile(workbook, 'metas_de_inspecao.xlsx');
      };

    return (
        <div className="flex flex-col gap-8">
             <header>
                <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Metas de Inspeção</h1>
                <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Defina o número de inspeções a serem realizadas por perfil em cada período.</p>
            </header>
            
            <Card>
                <CardHeader>
                    <CardTitle>Gerenciar Metas de Inspeção</CardTitle>
                </CardHeader>
                <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-4 p-4 border rounded-lg">
                        <h3 className="font-semibold text-lg">Adicionar Nova Meta</h3>
                        <div className="space-y-2">
                            <Label htmlFor="goal-year">Ano</Label>
                            <Select value={newGoalData.year.toString()} onValueChange={(v) => setNewGoalData({...newGoalData, year: parseInt(v)})}>
                                <SelectTrigger id="goal-year"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {Array.from({length: 5}, (_, i) => new Date().getFullYear() - i).map(year => 
                                        <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="goal-type">Tipo de Inspeção</Label>
                            <Select value={newGoalData.type} onValueChange={(v) => setNewGoalData({...newGoalData, type: v as InspectionType})}>
                                <SelectTrigger id="goal-type"><SelectValue placeholder="Selecione um tipo" /></SelectTrigger>
                                <SelectContent>
                                    {inspectionTypes.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="goal-period">Período</Label>
                            <Select value={newGoalData.period} onValueChange={(v) => setNewGoalData({...newGoalData, period: v as InspectionPeriod})}>
                                <SelectTrigger id="goal-period"><SelectValue placeholder="Selecione um período" /></SelectTrigger>
                                <SelectContent>
                                    {inspectionPeriods.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="goal-quantity">Quantidade</Label>
                            <Input id="goal-quantity" type="number" placeholder="Ex: 5" value={newGoalData.quantity} onChange={e => setNewGoalData({...newGoalData, quantity: e.target.value})} />
                        </div>
                        <Button onClick={handleSaveGoal} className="w-full">
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Adicionar Meta
                        </Button>
                    </div>

                     <div className="space-y-4 p-4 border rounded-lg">
                        <h3 className="font-semibold text-lg">Selecionar Funcionários</h3>
                        <Input 
                            placeholder="Buscar por nome..."
                            value={userSearchTerm}
                            onChange={(e) => setUserSearchTerm(e.target.value)}
                            className="mb-2"
                        />
                        <ScrollArea className="h-72">
                            <div className="space-y-2">
                            {filteredEmployeesForSelection.map(user => (
                                <div key={user.id} className="flex items-center space-x-2">
                                    <Checkbox
                                        id={`user-select-${user.id}`}
                                        checked={newGoalData.userIds.has(user.id)}
                                        onCheckedChange={() => handleEmployeeSelection(user.id)}
                                    />
                                    <label
                                        htmlFor={`user-select-${user.id}`}
                                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                    >
                                        {user.name} <span className="text-xs text-muted-foreground">({user.profile})</span>
                                    </label>
                                </div>
                            ))}
                            </div>
                        </ScrollArea>
                    </div>
                </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Planejamento Mensal ({newGoalData.year})</CardTitle>
                    <CardDescription>
                        Projeção mensal de inspeções com base nos dados do formulário acima.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                {Array.from({ length: 12 }).map((_, i) => (
                                    <TableHead key={i} className="text-center">{ptBR.localize?.month(i, { width: 'short' })}</TableHead>
                                ))}
                                <TableHead className="text-center font-bold">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <TableRow>
                                {monthlyProjection.map((total, i) => (
                                    <TableCell key={i} className="text-center">{total}</TableCell>
                                ))}
                                <TableCell className="text-center font-bold">{monthlyProjection.reduce((a, b) => a + b, 0)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <div className="flex justify-between items-center">
                        <div>
                            <CardTitle>Metas Registradas</CardTitle>
                            <CardDescription>Lista de todas as metas definidas para os usuários.</CardDescription>
                        </div>
                        <Button variant="outline" onClick={handleDownloadGoalsExcel}>
                            <Download className="mr-2 h-4 w-4" />
                            Baixar Excel
                        </Button>
                    </div>
                </CardHeader>
                 <CardContent>
                     <div className="p-4 border rounded-lg bg-muted/50 mb-6">
                        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 items-end">
                          <Input 
                            placeholder="Filtrar por nome..." 
                            value={goalFilters.userName} 
                            onChange={(e) => handleGoalFilterChange('userName', e.target.value)}
                          />
                          <Select value={goalFilters.profile} onValueChange={(v) => handleGoalFilterChange('profile', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Perfil" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Todos os Perfis</SelectItem>
                              {[...new Set(users.map(u => u.profile))].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Select value={goalFilters.type} onValueChange={(v) => handleGoalFilterChange('type', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Tipo" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Todos os Tipos</SelectItem>
                              {inspectionTypes.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                            </SelectContent>
                          </Select>
                           <Select value={goalFilters.period} onValueChange={(v) => handleGoalFilterChange('period', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Período" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Todos Períodos</SelectItem>
                              {inspectionPeriods.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Select value={goalFilters.year} onValueChange={(v) => handleGoalFilterChange('year', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Ano" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Todos os Anos</SelectItem>
                              {goalYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Button variant="ghost" onClick={clearGoalFilters}>
                            <XIcon className="mr-2 h-4 w-4" />
                            Limpar
                          </Button>
                        </div>
                      </div>
                      <Table>
                          <TableHeader>
                              <TableRow>
                                  <TableHead>Ano</TableHead>
                                  <TableHead>Nome</TableHead>
                                  <TableHead>Perfil</TableHead>
                                  <TableHead>Tipo</TableHead>
                                  <TableHead>Período</TableHead>
                                  <TableHead>Qtd.</TableHead>
                                  <TableHead>Meta Anual</TableHead>
                                  <TableHead className="text-right">Ação</TableHead>
                              </TableRow>
                          </TableHeader>
                          <TableBody>
                              {loading ? (
                                  <TableRow><TableCell colSpan={8} className="text-center">Carregando metas...</TableCell></TableRow>
                              ) : paginatedGoals.length > 0 ? paginatedGoals.map(goal => (
                                  <TableRow key={goal.id}>
                                      <TableCell>{goal.year}</TableCell>
                                      <TableCell className="font-medium">{goal.userName}</TableCell>
                                      <TableCell>{goal.profile}</TableCell>
                                      <TableCell>{goal.type}</TableCell>
                                      <TableCell>{goal.period}</TableCell>
                                      <TableCell>{goal.quantity}</TableCell>
                                      <TableCell>{calculateAnnualGoal(goal)}</TableCell>
                                      <TableCell className="text-right">
                                          <Button variant="ghost" size="icon" onClick={() => openGoalEditDialog(goal)}>
                                              <Edit className="h-4 w-4" />
                                          </Button>
                                          {userProfile === 'Administrador' && (
                                            <Button variant="ghost" size="icon" onClick={() => handleDeleteGoal(goal.id)}>
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                          )}
                                      </TableCell>
                                  </TableRow>
                              )) : (
                                  <TableRow>
                                      <TableCell colSpan={8} className="h-24 text-center">Nenhuma meta definida.</TableCell>
                                  </TableRow>
                              )}
                          </TableBody>
                      </Table>
                </CardContent>
                {totalGoalPages > 1 && (
                    <CardFooter className="flex justify-end items-center gap-4">
                        <span className="text-sm text-muted-foreground">
                        Página {goalsCurrentPage} de {totalGoalPages}
                        </span>
                        <Button
                        variant="outline"
                        onClick={() => setGoalsCurrentPage(prev => Math.max(prev - 1, 1))}
                        disabled={goalsCurrentPage === 1}
                        >
                        Anterior
                        </Button>
                        <Button
                        variant="outline"
                        onClick={() => setGoalsCurrentPage(prev => Math.min(prev + 1, totalGoalPages))}
                        disabled={goalsCurrentPage === totalGoalPages}
                        >
                        Próximo
                        </Button>
                    </CardFooter>
                )}
            </Card>
        
        <Dialog open={isGoalEditDialogOpen} onOpenChange={setIsGoalEditDialogOpen}>
          <DialogContent className="sm:max-w-md">
              <DialogHeader>
                  <DialogTitle>Editar Meta de Inspeção</DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                  <div className="space-y-2">
                      <Label htmlFor="edit-goal-year">Ano</Label>
                      <Select value={currentGoalData.year?.toString()} onValueChange={(v) => setCurrentGoalData({ ...currentGoalData, year: parseInt(v) })}>
                          <SelectTrigger id="edit-goal-year"><SelectValue /></SelectTrigger>
                          <SelectContent>
                              {Array.from({length: 5}, (_, i) => new Date().getFullYear() - i).map(year => 
                                  <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                              )}
                          </SelectContent>
                      </Select>
                  </div>
                  <div className="space-y-2">
                      <Label htmlFor="edit-goal-user">Nome</Label>
                      <Input id="edit-goal-user" value={currentGoalData.userName} readOnly disabled />
                  </div>
                  <div className="space-y-2">
                      <Label htmlFor="edit-goal-type">Tipo de Inspeção</Label>
                      <Select value={currentGoalData.type} onValueChange={(v) => setCurrentGoalData({ ...currentGoalData, type: v as InspectionType })}>
                          <SelectTrigger id="edit-goal-type"><SelectValue /></SelectTrigger>
                          <SelectContent>
                              {inspectionTypes.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                          </SelectContent>
                      </Select>
                  </div>
                  <div className="space-y-2">
                      <Label htmlFor="edit-goal-period">Período</Label>
                      <Select value={currentGoalData.period} onValueChange={(v) => setCurrentGoalData({ ...currentGoalData, period: v as InspectionPeriod })}>
                          <SelectTrigger id="edit-goal-period"><SelectValue /></SelectTrigger>
                          <SelectContent>
                              {inspectionPeriods.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                          </SelectContent>
                      </Select>
                  </div>
                  <div className="space-y-2">
                      <Label htmlFor="edit-goal-quantity">Quantidade</Label>
                      <Input id="edit-goal-quantity" type="number" value={currentGoalData.quantity} onChange={e => setCurrentGoalData({ ...currentGoalData, quantity: Number(e.target.value) })} />
                  </div>
              </div>
              <DialogFooter>
                  <Button type="button" variant="secondary" onClick={() => setIsGoalEditDialogOpen(false)}>Cancelar</Button>
                  <Button type="submit" onClick={handleUpdateGoal}>Salvar Alterações</Button>
              </DialogFooter>
          </DialogContent>
        </Dialog>
        </div>
    )
}
