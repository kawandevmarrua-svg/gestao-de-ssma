

'use client';

import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import dynamic from 'next/dynamic';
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
import { MoreHorizontal, ShieldAlert, CheckCircle, Clock, Download, PlusCircle, X as XIcon, Dot, Calendar as CalendarIcon, Upload, AlertTriangle, Trash2, Ban, History, Edit, Eye, ArrowUpDown, ArrowRight, CalendarPlus, HelpCircle } from 'lucide-react';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { format, parseISO, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, getYear, startOfToday, isBefore, getMonth, isValid, differenceInDays, isToday, startOfDay, addDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { collection, getDocs, doc, setDoc, query, where, getDoc, deleteDoc } from 'firebase/firestore';
import { db, auth, storage } from '@/lib/firebase';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { onAuthStateChanged } from 'firebase/auth';
import { TooltipProvider, Tooltip as UITooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-mobile';
import { deleteObject, ref } from 'firebase/storage';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription } from '@/components/ui/alert-dialog';

const ActionCalendar = dynamic(() => import('./ActionCalendar'), { ssr: false, loading: () => <div className="h-[400px] w-full animate-pulse bg-muted rounded-lg" /> });
const ActionCharts = dynamic(() => import('./ActionCharts'), { ssr: false, loading: () => <div className="h-[400px] w-full animate-pulse bg-muted rounded-lg" /> });


type ActionStatus = 'Aberta' | 'Em Andamento' | 'Concluída' | 'Cancelada' | 'Vencida';
type DetailedStatus = ActionStatus | 'Concluída no prazo' | 'Concluída fora do prazo';

interface HistoryLog {
  timestamp: string;
  user: string;
  action: string;
  details?: string;
}

export interface ActionPlan {
  id: string;
  inspectionId: string;
  deviation: string;
  action: string;
  deadline: string;
  responsavel: string;
  status: ActionStatus;
  location: string;
  inspectionDate: string;
  createdBy: string;
  plantId: string;
  completionDate?: string;
  implementedAction?: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentPath?: string | null;
  justification?: string;
  history?: HistoryLog[];
  plantName?: string;
}

interface AppUser {
    name: string;
    profile: string;
}

const statusConfig: { [key in ActionStatus]: { color: string; icon: React.ElementType, badge: string } } = {
  'Aberta': { color: 'bg-gray-500 hover:bg-gray-600', icon: ShieldAlert, badge: 'bg-gray-500' },
  'Em Andamento': { color: 'bg-yellow-500 hover:bg-yellow-600', icon: Clock, badge: 'bg-yellow-500' },
  'Concluída': { color: 'bg-green-500 hover:bg-green-600', icon: CheckCircle, badge: 'bg-green-500' },
  'Cancelada': { color: 'bg-red-500 hover:bg-red-600', icon: Ban, badge: 'bg-red-500' },
  'Vencida': { color: 'bg-red-500 hover:bg-red-600', icon: AlertTriangle, badge: 'bg-destructive' },
};

const getDetailedStatus = (plan: ActionPlan): { text: DetailedStatus; badgeClass: string } => {
    if (plan.status === 'Concluída') {
        if (plan.completionDate && plan.deadline) {
            const completion = parseISO(plan.completionDate);
            // Add 1 day to deadline to include the full day in comparisons
            const deadline = addDays(parseISO(plan.deadline), 1);
            
            if (isValid(completion) && isValid(deadline)) {
                return completion < deadline
                    ? { text: 'Concluída no prazo', badgeClass: 'bg-green-500' }
                    : { text: 'Concluída fora do prazo', badgeClass: 'bg-yellow-500' };
            }
        }
        return { text: 'Concluída', badgeClass: statusConfig.Concluída.badge };
    }
    return { text: plan.status, badgeClass: statusConfig[plan.status]?.badge || 'bg-gray-400' };
};


export default function ActionPlansPage() {
  const searchParams = useSearchParams();
  const statusParam = searchParams.get('status');
  const isMobile = useIsMobile();

  const [actionPlans, setActionPlans] = useState<ActionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
  const [isHistoryDialogOpen, setIsHistoryDialogOpen] = useState(false);
  const [isExtendDeadlineDialogOpen, setIsExtendDeadlineDialogOpen] = useState(false);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState<ActionPlan | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<ActionPlan | null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [today, setToday] = useState<Date | null>(null);
  const [monthlyChartFilters, setMonthlyChartFilters] = useState({
    year: 'all',
    month: 'all'
  });
  const [userChartFilters, setUserChartFilters] = useState({
    year: new Date().getFullYear().toString(),
    month: (new Date().getMonth() + 1).toString(),
  });
  const [appUser, setAppUser] = useState<AppUser | null>(null);

  const [cancelJustification, setCancelJustification] = useState('');
  const [newDeadline, setNewDeadline] = useState<Date | undefined>(undefined);
  const [extensionJustification, setExtensionJustification] = useState('');

  const [filters, setFilters] = useState({
    id: '',
    inspectionId: '',
    responsavel: '',
    status: statusParam || 'all',
    deviation: '',
    deadline: undefined as Date | undefined,
  });

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;
  const [sortConfig, setSortConfig] = useState<{ key: keyof ActionPlan | null; direction: 'ascending' | 'descending' }>({
    key: 'deadline',
    direction: 'ascending',
  });

  const addHistoryEntry = (plan: ActionPlan, action: string, details?: string): HistoryLog[] => {
    const newEntry: HistoryLog = {
      timestamp: new Date().toISOString(),
      user: appUser?.name || 'Usuário do Sistema',
      action,
      details,
    };
    return [...(plan.history || []), newEntry];
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
          const userQuery = query(collection(db, "users"), where("email", "==", currentUser.email));
          const querySnapshot = await getDocs(userQuery);
          if (!querySnapshot.empty) {
              setAppUser(querySnapshot.docs[0].data() as AppUser);
          }
      }
    });

    // Set today's date on client side to avoid hydration errors
    const now = new Date();
    setToday(now);
    setUserChartFilters({
        year: now.getFullYear().toString(),
        month: (now.getMonth() + 1).toString(),
    });

    const fetchActionPlans = async () => {
      try {
        const plantId = localStorage.getItem('selectedPlantId');
        if (!plantId && appUser?.profile !== 'Administrador') {
            setLoading(false);
            return;
        }

        let q;
        if (appUser?.profile === 'Administrador') {
            q = query(collection(db, 'action-plans'));
        } else {
            q = query(collection(db, 'action-plans'), where('plantId', '==', plantId));
        }
        
        const querySnapshot = await getDocs(q);
        const fetchedPlans: ActionPlan[] = [];
        querySnapshot.forEach((doc) => {
          fetchedPlans.push({ id: doc.id, ...doc.data() } as ActionPlan);
        });
        
        const updatedPlans = fetchedPlans.map(plan => {
          if (!plan.deadline) return plan;
          const deadlineDate = parseISO(plan.deadline);
          if ((plan.status === 'Aberta' || plan.status === 'Em Andamento') && isValid(deadlineDate) && isBefore(deadlineDate, startOfToday())) {
            return { ...plan, status: 'Vencida' as ActionStatus };
          }
          return plan;
        });

        setActionPlans(updatedPlans.sort((a,b) => new Date(b.inspectionDate).getTime() - new Date(a.inspectionDate).getTime()));
      } catch (error) {
        console.error("Error fetching action plans: ", error);
      } finally {
        setLoading(false);
      }
    };

    if(appUser) {
        fetchActionPlans();
    }
    
    return () => unsubscribe();
  }, [appUser]);

  const timelineData = useMemo(() => {
    const todayDate = startOfToday();
    const activePlans = actionPlans.filter(p => p.status === 'Aberta' || p.status === 'Em Andamento');

    const categorized = {
      today: [] as ActionPlan[],
      next3Days: [] as ActionPlan[],
      next7Days: [] as ActionPlan[],
      next15Days: [] as ActionPlan[],
      next30Days: [] as ActionPlan[],
    };

    activePlans.forEach(plan => {
      if(!plan.deadline) return;
      const deadline = parseISO(plan.deadline);
      if (!isValid(deadline) || isBefore(deadline, todayDate)) return;

      const diff = differenceInDays(deadline, todayDate);

      if (isToday(deadline)) {
        categorized.today.push(plan);
      } else if (diff <= 3) {
        categorized.next3Days.push(plan);
      } else if (diff <= 7) {
        categorized.next7Days.push(plan);
      } else if (diff <= 15) {
        categorized.next15Days.push(plan);
      } else if (diff <= 30) {
        categorized.next30Days.push(plan);
      }
    });

    return categorized;
  }, [actionPlans]);

  const handleFilterChange = (filterName: keyof typeof filters, value: string | Date | undefined) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };

  const handleMonthlyChartFilterChange = (filterName: keyof typeof monthlyChartFilters, value: string) => {
    setMonthlyChartFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const handleUserChartFilterChange = (filterName: keyof typeof userChartFilters, value: string) => {
    setUserChartFilters(prev => ({ ...prev, [filterName]: value }));
  };

  const clearFilters = () => {
    setFilters({ id: '', inspectionId: '', responsavel: '', status: 'all', deviation: '', deadline: undefined });
    setCurrentPage(1);
  };
  
  const filteredActionPlans = useMemo(() => {
    let sortableItems = [...actionPlans];

    if (sortConfig.key) {
      sortableItems.sort((a, b) => {
        if (!a[sortConfig.key!] || !b[sortConfig.key!]) return 0;
        if (a[sortConfig.key!] < b[sortConfig.key!]) {
          return sortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (a[sortConfig.key!] > b[sortConfig.key!]) {
          return sortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
      });
    }

    return sortableItems.filter(plan => {
        const idMatch = filters.id === '' || plan.id.toLowerCase().includes(filters.id.toLowerCase());
        const inspectionIdMatch = filters.inspectionId === '' || plan.inspectionId.toLowerCase().includes(filters.inspectionId.toLowerCase());
        const responsavelMatch = filters.responsavel === '' || plan.responsavel.toLowerCase().includes(filters.responsavel.toLowerCase());
        const statusMatch = filters.status === 'all' || plan.status === filters.status;
        const deviationMatch = filters.deviation === '' || plan.deviation.toLowerCase().includes(filters.deviation.toLowerCase());
        
        let deadlineMatch = true;
        if (filters.deadline) {
            deadlineMatch = plan.deadline ? isSameDay(parseISO(plan.deadline), filters.deadline) : false;
        }

        return idMatch && inspectionIdMatch && responsavelMatch && statusMatch && deviationMatch && deadlineMatch;
    });
  }, [actionPlans, filters, sortConfig]);
  
  const requestSort = (key: keyof ActionPlan) => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (sortConfig.key === key && sortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setSortConfig({ key, direction });
  };

  const paginatedActionPlans = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredActionPlans.slice(startIndex, endIndex);
  }, [filteredActionPlans, currentPage]);

  const totalPages = Math.ceil(filteredActionPlans.length / ITEMS_PER_PAGE);

  const isOverdue = (plan: ActionPlan) => {
    return plan.status === 'Vencida';
  };


  const { statusCounts, overdueCount } = useMemo(() => {
    const counts = actionPlans.reduce((acc, plan) => {
        acc.statusCounts[plan.status] = (acc.statusCounts[plan.status] || 0) + 1;
        return acc;
    }, { statusCounts: {} as Record<ActionStatus, number> });

    return { statusCounts: counts.statusCounts, overdueCount: counts.statusCounts['Vencida'] || 0 };
  }, [actionPlans, today]);

  const chartYears = useMemo(() => {
    const years = new Set(actionPlans.map(p => getYear(parseISO(p.inspectionDate))));
    return Array.from(years).sort((a,b) => b - a);
  }, [actionPlans]);
  
  const monthlyData = useMemo(() => {
    const months: { [key: string]: { month: string, Abertas: number; 'Em Andamento': number; Concluídas: number, Canceladas: number, Vencidas: number } } = {};

    const filteredPlans = actionPlans.filter(plan => {
        if (!plan.inspectionDate) return false;
        const recordDate = parseISO(plan.inspectionDate);
        if (!isValid(recordDate)) return false;
        const yearMatch = monthlyChartFilters.year === 'all' || getYear(recordDate).toString() === monthlyChartFilters.year;
        const monthMatch = monthlyChartFilters.month === 'all' || (recordDate.getMonth() + 1).toString() === monthlyChartFilters.month;
        return yearMatch && monthMatch;
    });

    filteredPlans.forEach(plan => {
        const monthKey = format(parseISO(plan.inspectionDate), 'yyyy-MM');
        if (!months[monthKey]) {
            months[monthKey] = {
                month: format(parseISO(plan.inspectionDate), 'MMM/yy', { locale: ptBR }),
                Abertas: 0,
                'Em Andamento': 0,
                Concluídas: 0,
                Canceladas: 0,
                Vencidas: 0,
            };
        }
        if (plan.status === 'Aberta') {
            months[monthKey].Abertas += 1;
        } else if (plan.status === 'Em Andamento') {
            months[monthKey]['Em Andamento'] += 1;
        } else if (plan.status === 'Concluída') {
            months[monthKey].Concluídas += 1;
        } else if (plan.status === 'Cancelada') {
            months[monthKey].Canceladas += 1;
        } else if (plan.status === 'Vencida') {
            months[monthKey].Vencidas += 1;
        }
    });

    return Object.values(months).sort((a, b) => a.month.localeCompare(b.month));
  }, [actionPlans, monthlyChartFilters]);
  
  const { registeredByUserMonthlyData, usersInChart } = useMemo(() => {
    const { year, month } = userChartFilters;
    const yearNumber = parseInt(year);
  
    const plansInYear = actionPlans.filter(p => {
      if (!p.inspectionDate) return false;
      const recordDate = parseISO(p.inspectionDate);
      if (!isValid(recordDate)) return false;
      const yearMatch = getYear(recordDate) === yearNumber;
      const monthMatch = month === 'all' || (getMonth(recordDate) + 1).toString() === month;
      return yearMatch && monthMatch;
    });
  
    const usersInChart = Array.from(new Set(plansInYear.map(p => p.responsavel)));
    
    if (month !== 'all') {
      const monthIndex = parseInt(month) - 1;
      const data: { responsavel: string, count: number }[] = [];
      usersInChart.forEach(user => {
        const userPlans = plansInYear.filter(p => p.responsavel === user && getMonth(parseISO(p.inspectionDate)) === monthIndex);
        data.push({ responsavel: user, count: userPlans.length });
      });
      return { registeredByUserMonthlyData: data, usersInChart };

    } else {
      const months = Array.from({ length: 12 }, (_, i) => {
        const monthData: { month: string; [key: string]: any } = {
          month: ptBR.localize?.month(i, { width: 'short' }),
        };
        usersInChart.forEach(user => {
          monthData[user] = 0;
        });
        return monthData;
      });
  
      plansInYear.forEach(plan => {
        const monthIndex = parseISO(plan.inspectionDate).getMonth();
        const userName = plan.responsavel;
        if (months[monthIndex] && typeof months[monthIndex][userName] !== 'undefined') {
          months[monthIndex][userName] += 1;
        }
      });
      return { registeredByUserMonthlyData: months, usersInChart };
    }
  }, [actionPlans, userChartFilters]);
  
  const userColors = useMemo(() => {
    return usersInChart.reduce((acc, user, index) => {
      acc[user] = `hsl(var(--chart-${(index % 5) + 1}))`;
      return acc;
    }, {} as { [key: string]: string });
  }, [usersInChart]);

  const openCancelDialog = (plan: ActionPlan) => {
    setSelectedPlan(plan);
    setCancelJustification('');
    setIsCancelDialogOpen(true);
  };
  
  const openHistoryDialog = (plan: ActionPlan) => {
    setSelectedPlan(plan);
    setIsHistoryDialogOpen(true);
  };
  
  const openExtendDeadlineDialog = (plan: ActionPlan) => {
    setSelectedPlan(plan);
    setNewDeadline(plan.deadline ? new Date(plan.deadline) : undefined);
    setExtensionJustification('');
    setIsExtendDeadlineDialogOpen(true);
  };

  const openDeleteDialog = (plan: ActionPlan) => {
    setDeletingPlan(plan);
    setIsDeleteAlertOpen(true);
  };

  const handleCancelPlan = async () => {
    if (!selectedPlan || !cancelJustification) {
      alert("A justificativa é obrigatória para cancelar a ação.");
      return;
    }

    try {
      const updatedPlanData = {
        ...selectedPlan,
        status: 'Cancelada' as ActionStatus,
        justification: cancelJustification,
        history: addHistoryEntry(selectedPlan, 'Ação Cancelada', `Justificativa: ${cancelJustification}`),
      };
  
      const planDocRef = doc(db, 'action-plans', selectedPlan.id);
      await setDoc(planDocRef, updatedPlanData, { merge: true });
      setActionPlans(plans => plans.map(p => p.id === selectedPlan.id ? updatedPlanData : p));
  
      setIsCancelDialogOpen(false);
    } catch (error) {
      console.error("Error cancelling action plan: ", error);
      alert("Ocorreu um erro ao cancelar a ação.");
    }
  };
  
  const handleExtendDeadline = async () => {
    if (!selectedPlan || !newDeadline || !extensionJustification) {
      alert("A nova data e a justificativa são obrigatórias.");
      return;
    }

    try {
      const updatedPlanData = {
        ...selectedPlan,
        deadline: newDeadline.toISOString(),
        status: 'Aberta' as ActionStatus, // Reset status if it was 'Vencida'
        history: addHistoryEntry(selectedPlan, 'Prazo Prorrogado', `Novo prazo: ${format(newDeadline, 'dd/MM/yyyy')}. Justificativa: ${extensionJustification}`),
      };

      const planDocRef = doc(db, 'action-plans', selectedPlan.id);
      await setDoc(planDocRef, updatedPlanData, { merge: true });
      setActionPlans(plans => plans.map(p => p.id === selectedPlan.id ? updatedPlanData : p));

      setIsExtendDeadlineDialogOpen(false);
    } catch (error) {
      console.error("Error extending deadline: ", error);
      alert("Ocorreu um erro ao prorrogar o prazo.");
    }
  };

  const handleDeletePlan = async () => {
    if (!deletingPlan) return;

    try {
      if (deletingPlan.attachmentPath) {
        const storageRef = ref(storage, deletingPlan.attachmentPath);
        await deleteObject(storageRef);
      }

      await deleteDoc(doc(db, 'action-plans', deletingPlan.id));
      
      setActionPlans(plans => plans.filter(p => p.id !== deletingPlan.id));

    } catch (error) {
      console.error("Error deleting action plan: ", error);
      alert("Ocorreu um erro ao excluir o plano de ação.");
    } finally {
        setIsDeleteAlertOpen(false);
        setDeletingPlan(null);
    }
  };

  const formatUTCDate = (dateString: string | undefined) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (!isValid(date)) return '-';
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };
  
  const formatFullDateTime = (dateString: string) => {
    const date = new Date(dateString);
    return format(date, "dd/MM/yyyy HH:mm:ss", { locale: ptBR });
  };


  const handleDownloadExcel = () => {
    const dataToExport = actionPlans.map(plan => ({
      'ID da Ação': plan.id,
      'ID Inspeção': plan.inspectionId,
      'Data Inspeção': formatUTCDate(plan.inspectionDate),
      'Local': plan.location,
      'Desvio': plan.deviation,
      'Ação Corretiva': plan.action,
      'Responsável': plan.responsavel,
      'Status': plan.status,
      'Prazo': formatUTCDate(plan.deadline),
      'Criado Por': plan.createdBy,
      'Data de Conclusão': formatUTCDate(plan.completionDate),
      'Ação Implementada': plan.implementedAction || '',
      'Justificativa de Cancelamento': plan.justification || '',
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Planos de Ação');
    XLSX.writeFile(workbook, 'planos_de_acao.xlsx');
  };

  const plansByDay = useMemo(() => {
    const byDay: { [key: string]: ActionPlan[] } = {};
    actionPlans.forEach(plan => {
      if (plan.deadline && isValid(parseISO(plan.deadline))) {
        const dayKey = format(parseISO(plan.deadline), 'yyyy-MM-dd');
        if (!byDay[dayKey]) byDay[dayKey] = [];
        byDay[dayKey].push(plan);
      }
    });
    return byDay;
  }, [actionPlans]);


  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Planos de Ação</h1>
            <TooltipProvider>
                <UITooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                    <HelpCircle className="h-4 w-4 text-muted-foreground" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>
                    <p>Acompanhe e gerencie todas as ações corretivas.</p>
                </TooltipContent>
                </UITooltip>
            </TooltipProvider>
        </div>
        <Button asChild className="w-full md:w-auto">
          <Link href="/dashboard/action-plans/new">
            <PlusCircle className="mr-2 h-4 w-4" />
            Nova Ação
          </Link>
        </Button>
      </header>
      
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {(Object.keys(statusConfig) as ActionStatus[]).map(status => {
            if (status === 'Cancelada' || status === 'Vencida') return null; 
            const Icon = statusConfig[status].icon;
            return (
              <Card key={status}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{status}</CardTitle>
                  <Icon className={`h-4 w-4 text-muted-foreground ${statusConfig[status].color.replace('bg-', 'text-').replace('-500', '-600')}`} />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{statusCounts[status] || 0}</div>
                  <p className="text-xs text-muted-foreground">Total de ações com este status</p>
                </CardContent>
              </Card>
            )
        })}
         <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Ações Vencidas</CardTitle>
              <AlertTriangle className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-destructive">{overdueCount}</div>
              <p className="text-xs text-muted-foreground">Ações com prazo vencido</p>
            </CardContent>
        </Card>
      </div>

       <Card>
        <CardHeader>
          <CardTitle>Próximos do Vencimento</CardTitle>
          <CardDescription>Ações com vencimento próximo.</CardDescription>
        </CardHeader>
        <CardContent>
          <Accordion type="single" collapsible className="w-full" defaultValue="item-0">
            {[
              { title: 'Vencendo Hoje', data: timelineData.today },
              { title: 'Próximos 3 dias', data: timelineData.next3Days },
              { title: 'Próximos 7 dias', data: timelineData.next7Days },
              { title: 'Próximos 15 dias', data: timelineData.next15Days },
              { title: 'Próximos 30 dias', data: timelineData.next30Days },
            ].map((category, index) => (
              category.data.length > 0 && (
                <AccordionItem value={`item-${index}`} key={index}>
                  <AccordionTrigger>
                    <div className="flex items-center gap-2">
                      <span>{category.title}</span>
                      <Badge variant="secondary">{category.data.length}</Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3">
                      {category.data.map(plan => (
                        <div key={plan.id} className="flex items-center justify-between p-2 rounded-md hover:bg-muted/50">
                          <div>
                            <p className="text-sm font-medium">{plan.deviation}</p>
                            <p className="text-xs text-muted-foreground">Responsável: {plan.responsavel}</p>
                          </div>
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/dashboard/action-plans/${plan.id}`}>
                              Ver Detalhes <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                          </Button>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )
            ))}
          </Accordion>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Lista de Ações</CardTitle>
          <Button variant="outline" onClick={handleDownloadExcel}>
            <Download className="mr-2 h-4 w-4" />
            Baixar Excel
          </Button>
        </CardHeader>
        <CardContent>
           <Accordion type="single" collapsible className="w-full mb-6">
              <AccordionItem value="filters">
                <AccordionTrigger>Filtros</AccordionTrigger>
                <AccordionContent>
                  <div className="p-4 border rounded-lg bg-muted/50">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-4">
                        <Input 
                            placeholder="Filtrar por ID da Ação..." 
                            value={filters.id} 
                            onChange={(e) => handleFilterChange('id', e.target.value)}
                        />
                         <Input 
                            placeholder="Filtrar por ID Inspeção..." 
                            value={filters.inspectionId} 
                            onChange={(e) => handleFilterChange('inspectionId', e.target.value)}
                        />
                        <Input 
                            placeholder="Filtrar por Desvio..." 
                            value={filters.deviation} 
                            onChange={(e) => handleFilterChange('deviation', e.target.value)}
                        />
                        <Input 
                            placeholder="Filtrar por Responsável..." 
                            value={filters.responsavel} 
                            onChange={(e) => handleFilterChange('responsavel', e.target.value)}
                        />
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !filters.deadline && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {filters.deadline ? format(filters.deadline, "PPP", { locale: ptBR }) : <span>Filtrar por prazo...</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={filters.deadline} onSelect={d => handleFilterChange('deadline', d)} initialFocus locale={ptBR} />
                            </PopoverContent>
                        </Popover>
                        <Select value={filters.status} onValueChange={(v) => handleFilterChange('status', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Status" /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos os Status</SelectItem>
                                <SelectItem value="Aberta">Aberta</SelectItem>
                                <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                                <SelectItem value="Concluída">Concluída</SelectItem>
                                <SelectItem value="Cancelada">Cancelada</SelectItem>
                                <SelectItem value="Vencida">Vencida</SelectItem>
                            </SelectContent>
                        </Select>
                         <Button variant="ghost" onClick={clearFilters}>
                            <XIcon className="mr-2 h-4 w-4" />
                            Limpar Filtros
                        </Button>
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            {loading ? (
                <div className="text-center p-8">Carregando planos de ação...</div>
            ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID da Ação</TableHead>
                <TableHead>Desvio</TableHead>
                <TableHead>
                  <Button variant="ghost" onClick={() => requestSort('deadline')}>
                    Prazo <ArrowUpDown className="ml-2 h-4 w-4" />
                  </Button>
                </TableHead>
                <TableHead>
                  <Button variant="ghost" onClick={() => requestSort('responsavel')}>
                    Responsável <ArrowUpDown className="ml-2 h-4 w-4" />
                  </Button>
                </TableHead>
                <TableHead>
                  <Button variant="ghost" onClick={() => requestSort('status')}>
                    Status <ArrowUpDown className="ml-2 h-4 w-4" />
                  </Button>
                </TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedActionPlans.map((plan, index) => {
                 const detailedStatus = getDetailedStatus(plan);
                 return (
                    <TableRow key={plan.id} className={cn(isOverdue(plan) && 'bg-destructive/10')}>
                    <TableCell className="font-medium">{actionPlans.indexOf(plan) + 1}</TableCell>
                    <TableCell className="font-medium max-w-xs truncate">{plan.deviation}</TableCell>
                    <TableCell>
                        <div className="flex items-center gap-2">
                            <span>{formatUTCDate(plan.deadline)}</span>
                            {isOverdue(plan) && <AlertTriangle className="h-4 w-4 text-destructive" />}
                        </div>
                    </TableCell>
                    <TableCell>{plan.responsavel}</TableCell>
                    <TableCell>
                        <Badge className={detailedStatus.badgeClass}>
                            {detailedStatus.text}
                        </Badge>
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
                            <Link href={`/dashboard/action-plans/${plan.id}`}>
                                <Eye className="mr-2 h-4 w-4" /> Ver Detalhes
                            </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild disabled={plan.status === 'Concluída'}>
                            <Link href={`/dashboard/action-plans/${plan.id}/edit`}>
                                <Edit className="mr-2 h-4 w-4" /> Tratar Ação
                            </Link>
                            </DropdownMenuItem>
                             <DropdownMenuItem onClick={() => openExtendDeadlineDialog(plan)} disabled={plan.status === 'Concluída' || plan.status === 'Cancelada'}>
                                <CalendarPlus className="mr-2 h-4 w-4" /> Prorrogar Prazo
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openHistoryDialog(plan)}>
                            <History className="mr-2 h-4 w-4" /> Ver Histórico
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openCancelDialog(plan)} className="text-destructive">
                            <Ban className="mr-2 h-4 w-4" /> Cancelar Ação
                            </DropdownMenuItem>
                            {appUser?.profile === 'Administrador' && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => openDeleteDialog(plan)} className="text-destructive">
                                  <Trash2 className="mr-2 h-4 w-4" /> Excluir
                                </DropdownMenuItem>
                              </>
                            )}
                        </DropdownMenuContent>
                        </DropdownMenu>
                    </TableCell>
                    </TableRow>
                )})}
            </TableBody>
          </Table>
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
      
      {!isMobile && (
        <div className="grid grid-cols-1 gap-8">
            <ActionCalendar 
                currentMonth={currentMonth}
                changeMonth={(amount) => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + amount, 1))}
                plansByDay={plansByDay}
                today={today}
                formatUTCDate={formatUTCDate}
                isOverdue={isOverdue}
            />
            <ActionCharts 
                monthlyData={monthlyData}
                registeredByUserMonthlyData={registeredByUserMonthlyData}
                chartYears={chartYears}
                monthlyChartFilters={monthlyChartFilters}
                handleMonthlyChartFilterChange={handleMonthlyChartFilterChange}
                userChartFilters={userChartFilters}
                handleUserChartFilterChange={handleUserChartFilterChange}
                usersInChart={usersInChart}
                userColors={userColors}
            />
        </div>
      )}
      
      <Dialog open={isCancelDialogOpen} onOpenChange={setIsCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar Plano de Ação</DialogTitle>
            <DialogDescription>
              Forneça uma justificativa para o cancelamento desta ação.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label htmlFor="justification">Justificativa</Label>
            <Textarea 
              id="justification" 
              value={cancelJustification}
              onChange={(e) => setCancelJustification(e.target.value)}
              placeholder="Descreva por que esta ação está sendo cancelada..."
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setIsCancelDialogOpen(false)}>Voltar</Button>
            <Button variant="destructive" onClick={handleCancelPlan}>Confirmar Cancelamento</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isHistoryDialogOpen} onOpenChange={setIsHistoryDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Histórico de Alterações</DialogTitle>
            <DialogDescription>
              Acompanhe as mudanças realizadas no plano de ação.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 max-h-96 overflow-y-auto">
            {selectedPlan?.history && selectedPlan.history.length > 0 ? (
              <div className="space-y-4">
                {selectedPlan.history.slice().reverse().map((log, index) => (
                  <div key={index} className="flex gap-4 text-sm">
                    <div className="flex flex-col items-center">
                      <History className="h-5 w-5 text-primary" />
                      <div className="flex-1 w-px bg-border my-1"></div>
                    </div>
                    <div>
                      <p className="font-semibold">{log.action}</p>
                      <p className="text-xs text-muted-foreground">{log.user} em {formatFullDateTime(log.timestamp)}</p>
                      {log.details && <p className="mt-1 text-muted-foreground text-xs p-2 bg-muted/50 rounded-md">{log.details}</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-muted-foreground">Nenhum histórico disponível.</p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setIsHistoryDialogOpen(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Dialog open={isExtendDeadlineDialogOpen} onOpenChange={setIsExtendDeadlineDialogOpen}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Prorrogar Prazo do Plano de Ação</DialogTitle>
                <DialogDescription>
                    Selecione um novo prazo e forneça uma justificativa. O prazo atual é {selectedPlan && formatUTCDate(selectedPlan.deadline)}.
                </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
                <div className="space-y-2">
                    <Label>Novo Prazo</Label>
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !newDeadline && "text-muted-foreground")}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {newDeadline ? format(newDeadline, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0">
                            <Calendar mode="single" selected={newDeadline} onSelect={setNewDeadline} initialFocus locale={ptBR} />
                        </PopoverContent>
                    </Popover>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="extension-justification">Justificativa</Label>
                    <Textarea
                        id="extension-justification"
                        value={extensionJustification}
                        onChange={(e) => setExtensionJustification(e.target.value)}
                        placeholder="Descreva o motivo da prorrogação..."
                    />
                </div>
            </div>
            <DialogFooter>
                <Button variant="secondary" onClick={() => setIsExtendDeadlineDialogOpen(false)}>Cancelar</Button>
                <Button onClick={handleExtendDeadline}>Salvar Novo Prazo</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>
        <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Esta ação não pode ser desfeita. Isso excluirá permanentemente o plano de ação e seu anexo, se houver.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel onClick={() => setIsDeleteAlertOpen(false)}>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeletePlan} className="bg-destructive hover:bg-destructive/90">Excluir</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    </div>
  );
}

    
