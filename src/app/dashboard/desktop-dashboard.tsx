
'use client';

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Activity, AlertTriangle, Users, ArrowRight, BookUser, ShieldAlert, CheckCircle, Clock, Ban, HelpCircle, UsersRound, Megaphone, Target, LineChart, UserCog } from 'lucide-react';
import type { ActionPlan } from './action-plans/page';
import { useMemo, useState, useEffect } from "react";
import { format, parseISO, differenceInDays, startOfToday, isSameMonth, getYear, setMonth, getDaysInMonth, startOfMonth, endOfMonth, eachWeekOfInterval, getMonth, getDay, eachDayOfInterval, isWithinInterval, isBefore } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { TooltipProvider, Tooltip as UITooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from 'firebase/auth';
import { useNotifications } from './layout';
import NotificationDialog from '@/components/notification-dialog';
import { Progress } from "@/components/ui/progress";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";


const categoryColors: Record<string, string> = {
    PGR: 'border-blue-500',
    PCMSO: 'border-green-500',
    Cliente: 'border-purple-500',
    Interno: 'border-gray-500',
};

type EventCategory = 'PGR' | 'PCMSO' | 'Cliente' | 'Interno';

const chartCategoryColors: Record<EventCategory, string> = {
    PGR: 'hsl(var(--chart-1))',
    PCMSO: 'hsl(var(--chart-2))',
    Cliente: 'hsl(var(--chart-3))',
    Interno: 'hsl(var(--chart-4))',
};

interface SSMAEvent {
  id: string;
  plantId: string;
  date: string;
  description: string;
  category: 'PGR' | 'PCMSO' | 'Cliente' | 'Interno';
}

interface TrainingRecord {
  id: string;
  plantId: string;
  employeeId: string;
  trainingId: string;
  expirationDate: string;
  status: 'Apto' | 'Inapto';
}

interface Employee {
  id: string;
  plantId: string;
  name: string;
  status: 'Ativo' | 'Inativo';
  hiringDate?: string;
  terminationDate?: string;
}

interface Training {
  id: string;
  name: string;
}

interface EventLog {
  id: string;
  plantId: string;
  dateTime: string;
}

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';

interface User {
  id: string;
  name: string;
  profile: string;
  plantId?: string;
}

interface InspectionGoal {
    id: string;
    plantId: string;
    userId: string;
    userName: string;
    profile: string;
    year: number;
    type: InspectionArea;
    period: InspectionPeriod;
    quantity: number;
}
interface InspectionRecord {
    id: string;
    plantId: string;
    date: string;
    author: string;
    authorId: string;
    authorProfile: string;
    inspectionArea: InspectionArea;
}

const statusConfig: { [key: string]: { icon: React.ElementType, color: string } } = {
  'Aberta': { icon: ShieldAlert, color: 'text-gray-600' },
  'Em Andamento': { icon: Clock, color: 'text-yellow-600' },
  'Concluída': { icon: CheckCircle, color: 'text-green-600' },
  'Cancelada': { icon: Ban, color: 'text-red-600' },
};

const formatXAxisTick = (tick: string) => {
  return tick;
};

export default function DesktopDashboard() {
  const { setNotificationCount } = useNotifications();
  const router = useRouter();
  const [today, setToday] = useState<Date | null>(null);
  const [currentMonth, setCurrentMonth] = useState<Date | null>(null);
  const [actionPlans, setActionPlans] = useState<ActionPlan[]>([]);
  const [ssmaEvents, setSsmaEvents] = useState<SSMAEvent[]>([]);
  const [trainingRecords, setTrainingRecords] = useState<TrainingRecord[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [eventLogs, setEventLogs] = useState<EventLog[]>([]);
  const [inspectionHistory, setInspectionHistory] = useState<InspectionRecord[]>([]);
  const [inspectionGoals, setInspectionGoals] = useState<InspectionGoal[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<string | null>(null);

  const [inspectionChartView, setInspectionChartView] = useState<'profile' | 'user'>('profile');
  
  const [inspectionsByProfileChartFilters, setInspectionsByProfileChartFilters] = useState({
    year: new Date().getFullYear().toString(),
    month: (new Date().getMonth() + 1).toString(),
    type: 'all' as InspectionArea | 'all',
    period: 'all' as InspectionPeriod | 'all',
  });
  
  const [inspectionsByUserChartFilters, setInspectionsByUserChartFilters] = useState({
    year: new Date().getFullYear().toString(),
    month: (new Date().getMonth() + 1).toString(),
    type: 'all' as InspectionArea | 'all',
    period: 'all' as InspectionPeriod | 'all',
  });

  useEffect(() => {
    const now = new Date();
    setToday(startOfToday());
    setCurrentMonth(now);

     const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            const userQuery = query(collection(db, "users"), where("email", "==", currentUser.email));
            const querySnapshot = await getDocs(userQuery);
            if (!querySnapshot.empty) {
                const userDoc = querySnapshot.docs[0];
                setUser({ id: userDoc.id, ...userDoc.data() } as User);
                setUserProfile(userDoc.data().profile);
            }
        }
    });

    const fetchDashboardData = async () => {
      try {
        const plantId = localStorage.getItem('selectedPlantId');
        const isAdmin = userProfile === 'Administrador';

        const getQuery = (collectionName: string) => {
            if (isAdmin || !plantId) {
                return query(collection(db, collectionName));
            }
            return query(collection(db, collectionName), where("plantId", "==", plantId));
        };
        
        let usersQuery;
        if (isAdmin) {
            usersQuery = query(collection(db, 'users'), where('profile', '!=', 'Convidado'));
        } else if (plantId) {
            usersQuery = query(
                collection(db, 'users'),
                where('profile', '!=', 'Convidado'),
                where('plantId', '==', plantId)
            );
        } else {
            usersQuery = null;
        }

        const [
          employeesSnapshot,
          actionPlansSnapshot,
          ssmaEventsSnapshot,
          trainingRecordsSnapshot,
          trainingsSnapshot,
          eventLogsSnapshot,
          inspectionsSnapshot,
          goalsSnapshot,
          usersSnapshot
        ] = await Promise.all([
          getDocs(getQuery("employees")),
          getDocs(getQuery("action-plans")),
          getDocs(getQuery("ssma-events")),
          getDocs(getQuery("training-records")),
          getDocs(collection(db, "trainings")),
          getDocs(getQuery("event-log")),
          getDocs(getQuery('inspections')),
          getDocs(getQuery('inspection-goals')),
          usersQuery ? getDocs(usersQuery) : Promise.resolve({ docs: [] }),
        ]);
        
        const fetchedEmployees: Employee[] = [];
        employeesSnapshot.forEach(doc => fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee));
        setEmployees(fetchedEmployees);

        const fetchedPlans: ActionPlan[] = [];
        actionPlansSnapshot.forEach((doc) => {
          fetchedPlans.push({ id: doc.id, ...doc.data() } as ActionPlan);
        });
        setActionPlans(fetchedPlans);

        const fetchedSsmaEvents: SSMAEvent[] = [];
        ssmaEventsSnapshot.forEach((doc) => {
          fetchedSsmaEvents.push({ id: doc.id, ...doc.data() } as SSMAEvent);
        });
        setSsmaEvents(fetchedSsmaEvents);

        const fetchedTrainingRecords: TrainingRecord[] = [];
        trainingRecordsSnapshot.forEach(doc => fetchedTrainingRecords.push({ id: doc.id, ...doc.data() } as TrainingRecord));
        setTrainingRecords(fetchedTrainingRecords);
        
        const fetchedTrainings: Training[] = [];
        trainingsSnapshot.forEach(doc => fetchedTrainings.push({ id: doc.id, ...doc.data() } as Training));
        setTrainings(fetchedTrainings);

        const fetchedEventLogs: EventLog[] = [];
        eventLogsSnapshot.forEach(doc => fetchedEventLogs.push({ id: doc.id, ...doc.data() } as EventLog));
        setEventLogs(fetchedEventLogs);

        const fetchedInspections: InspectionRecord[] = [];
        inspectionsSnapshot.forEach((doc) => fetchedInspections.push({ id: doc.id, ...doc.data() } as InspectionRecord));
        setInspectionHistory(fetchedInspections);
            
        const fetchedGoals: InspectionGoal[] = [];
        goalsSnapshot.forEach(doc => fetchedGoals.push({ id: doc.id, ...doc.data() } as InspectionGoal));
        setInspectionGoals(fetchedGoals);

        const allUsers: User[] = [];
        usersSnapshot.forEach(doc => allUsers.push({ id: doc.id, ...doc.data()} as User));
        setUsers(allUsers);

      } catch (error) {
        console.error("Error fetching dashboard data: ", error);
      }
    };

    if (userProfile) {
        fetchDashboardData();
    }

    return () => unsubscribe();
  }, [userProfile]);

  const upcomingDeadlines = useMemo(() => {
    if (!today) return [];
    return actionPlans
      .filter(plan => plan.status !== 'Concluída' && plan.status !== 'Cancelada')
      .map(plan => ({
        ...plan,
        daysRemaining: differenceInDays(parseISO(plan.deadline), today)
      }))
      .filter(plan => plan.daysRemaining <= 7)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [today, actionPlans]);

  const upcomingTrainingExpirations = useMemo(() => {
    if (!today) return [];
    const activeEmployeeIds = new Set(employees.filter(e => e.status === 'Ativo').map(e => e.id));

    return trainingRecords
      .filter(record => record.status !== 'Inapto' && activeEmployeeIds.has(record.employeeId))
      .map(record => ({
        ...record,
        daysRemaining: differenceInDays(parseISO(record.expirationDate), today)
      }))
      .filter(record => record.daysRemaining <= 30)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [today, trainingRecords, employees]);

  const calculatePlannedForMonth = (goals: InspectionGoal[], year: number, monthIndex: number) => {
    return goals.reduce((sum, goal) => {
        if(goal.year !== year) return sum;

        const dateForMonth = new Date(year, monthIndex, 1);
        
        switch (goal.period) {
            case 'Mensal':
                return sum + goal.quantity;
            case 'Quinzenal':
                return sum + goal.quantity * 2;
            case 'Semanal': {
                const weeksInMonth = eachWeekOfInterval({ start: startOfMonth(dateForMonth), end: endOfMonth(dateForMonth) });
                return sum + goal.quantity * weeksInMonth.length;
            }
            case 'Diário': {
                const totalDays = getDaysInMonth(dateForMonth);
                let businessDays = 0;
                for (let day = 1; day <= totalDays; day++) {
                    const currentDate = new Date(year, monthIndex, day);
                    const dayOfWeek = getDay(currentDate);
                    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
                        businessDays++;
                    }
                }
                return sum + (goal.quantity * businessDays);
            }
            default:
                return sum;
        }
    }, 0);
};

const userInspectionProgress = useMemo(() => {
    if (!user || !currentMonth) return { planned: 0, actual: 0, percentage: 0 };
    
    const userGoals = inspectionGoals.filter(goal => goal.userId === user.id && goal.year === getYear(currentMonth));
    
    const totalPlanned = calculatePlannedForMonth(userGoals, getYear(currentMonth), getMonth(currentMonth));

    const actual = inspectionHistory.filter(insp => insp.authorId === user.id && isSameMonth(parseISO(insp.date), currentMonth)).length;
    const percentage = totalPlanned > 0 ? Math.round((actual / totalPlanned) * 100) : 0;
    
    return { planned: totalPlanned, actual, percentage };
  }, [user, inspectionGoals, inspectionHistory, currentMonth]);

  useEffect(() => {
    const count = upcomingDeadlines.length + upcomingTrainingExpirations.length;
    setNotificationCount(count);
  }, [upcomingDeadlines, upcomingTrainingExpirations, setNotificationCount]);
  
  const { statusCounts, activeEmployeesCount, eventsThisMonthCount, eventLogsTotal, hiresThisMonth, terminationsThisMonth, openActionsCurrentMonth, openActionsPreviousMonths, overdueActionsCurrentMonth, overdueActionsPreviousMonths } = useMemo(() => {
    const now = new Date();
    const today = startOfToday();

    const updatedPlans = actionPlans.map(plan => {
        if ((plan.status === 'Aberta' || plan.status === 'Em Andamento') && isBefore(parseISO(plan.deadline), today)) {
            return { ...plan, status: 'Vencida' as const };
        }
        return plan;
    });

    const openPlans = updatedPlans.filter(plan => plan.status === 'Aberta');
    const overduePlans = updatedPlans.filter(p => p.status === 'Vencida');

    return {
      statusCounts: updatedPlans.reduce((acc, plan) => {
        acc[plan.status] = (acc[plan.status] || 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      activeEmployeesCount: employees.filter(emp => emp.status === 'Ativo').length,
      hiresThisMonth: employees.filter(emp => emp.hiringDate && isSameMonth(parseISO(emp.hiringDate), now)).length,
      terminationsThisMonth: employees.filter(emp => emp.terminationDate && isSameMonth(parseISO(emp.terminationDate), now)).length,
      eventsThisMonthCount: currentMonth ? eventLogs.filter(event => isSameMonth(parseISO(event.dateTime), currentMonth)).length : 0,
      eventLogsTotal: eventLogs.length,
      openActionsCurrentMonth: openPlans.filter(plan => isSameMonth(parseISO(plan.inspectionDate), now)).length,
      openActionsPreviousMonths: openPlans.filter(plan => !isSameMonth(parseISO(plan.inspectionDate), now)).length,
      overdueActionsCurrentMonth: overduePlans.filter(plan => isSameMonth(parseISO(plan.deadline), now)).length,
      overdueActionsPreviousMonths: overduePlans.filter(plan => !isSameMonth(parseISO(plan.deadline), now)).length,
    };
  }, [actionPlans, employees, eventLogs, currentMonth]);
  
  const eventsThisMonth = useMemo(() => {
    if (!currentMonth) return [];
    return ssmaEvents
      .filter((event) => isSameMonth(parseISO(event.date), currentMonth))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [currentMonth, ssmaEvents]);
  
  const handleInspectionsByProfileChartFilterChange = (filterName: keyof typeof inspectionsByProfileChartFilters, value: string) => {
    setInspectionsByProfileChartFilters(prev => ({ ...prev, [filterName]: value }));
  };

  const handleInspectionsByUserChartFilterChange = (filterName: keyof typeof inspectionsByUserChartFilters, value: string) => {
    setInspectionsByUserChartFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const chartYears = useMemo(() => {
    const years = new Set([
      ...inspectionHistory.map(r => getYear(parseISO(r.date))), 
      ...eventLogs.map(r => getYear(parseISO(r.dateTime))),
      ...ssmaEvents.map(e => getYear(parseISO(e.date)))
    ]);
    return Array.from(years).filter((year): year is number => typeof year === 'number' && !isNaN(year)).sort((a,b) => b - a);
  }, [inspectionHistory, eventLogs, ssmaEvents]);

  const inspectionsByMonthAndProfile = useMemo(() => {
    const { year, month, type, period } = inspectionsByProfileChartFilters;
    if (year === 'all') return [];
  
    const yearNumber = parseInt(year);
    const monthsToProcess = month === 'all' ? Array.from({ length: 12 }, (_, i) => i) : [parseInt(month) - 1];
    
    const dataMap: { [key: string]: { label: string, Previsto: number, Realizado: number } } = {};
  
    const profiles = Array.from(new Set(users.map(u => u.profile)));
  
    monthsToProcess.forEach(monthIndex => {
        const monthKey = format(setMonth(new Date(yearNumber, 0, 1), monthIndex), 'MMM', { locale: ptBR });
  
        profiles.forEach(profile => {
            const label = month === 'all' ? `${monthKey} - ${profile}` : profile;
            if (!dataMap[label]) {
                dataMap[label] = { label, Previsto: 0, Realizado: 0 };
            }
  
            const profileUsers = users.filter(u => u.profile === profile);
            const userGoals = inspectionGoals.filter(goal => 
                profileUsers.some(u => u.id === goal.userId) &&
                (type === 'all' || goal.type === type) &&
                (period === 'all' || goal.period === period) &&
                goal.year === yearNumber
            );
            
            const totalPrevisto = calculatePlannedForMonth(userGoals, yearNumber, monthIndex);
            dataMap[label].Previsto += totalPrevisto;
        });
    });
    
    const filteredInspections = inspectionHistory.filter(record => {
        const recordDate = parseISO(record.date);
        const goalForRecord = inspectionGoals.find(g => g.userId === record.authorId && g.type === record.inspectionArea);
        const periodMatch = period === 'all' || (goalForRecord?.period === period);
        
        return getYear(recordDate) === yearNumber &&
            (month === 'all' || getMonth(recordDate) === parseInt(month) - 1) &&
            (type === 'all' || record.inspectionArea === type) &&
            periodMatch;
    });
  
    filteredInspections.forEach(record => {
        const recordDate = parseISO(record.date);
        const monthKey = format(recordDate, 'MMM', { locale: ptBR });
        const label = month === 'all' ? `${monthKey} - ${record.authorProfile}` : record.authorProfile;
        if (dataMap[label]) {
            dataMap[label].Realizado += 1;
        } else {
            dataMap[label] = { label, Previsto: 0, Realizado: 1 };
        }
    });
  
    return Object.values(dataMap).filter(d => d.Previsto > 0 || d.Realizado > 0);
  }, [inspectionHistory, inspectionGoals, users, inspectionsByProfileChartFilters]);
  
  const inspectionsByMonthAndName = useMemo(() => {
    const { year, month, type, period } = inspectionsByUserChartFilters;
    if (year === 'all') return [];
  
    const yearNumber = parseInt(year);
    const monthsToProcess = month === 'all' ? Array.from({ length: 12 }, (_, i) => i) : [parseInt(month) - 1];
    
    const dataMap: { [key: string]: { label: string, Previsto: number, Realizado: number } } = {};
  
    monthsToProcess.forEach(monthIndex => {
        const monthKey = format(setMonth(new Date(yearNumber, 0, 1), monthIndex), 'MMM', { locale: ptBR });
  
        users.forEach(user => {
            const label = month === 'all' ? `${monthKey} - ${user.name}` : user.name;
            if (!dataMap[label]) {
                dataMap[label] = { label, Previsto: 0, Realizado: 0 };
            }
  
            const userGoals = inspectionGoals.filter(goal => 
                goal.userId === user.id &&
                (type === 'all' || goal.type === type) &&
                (period === 'all' || goal.period === period) &&
                goal.year === yearNumber
            );
            
            const totalPrevisto = calculatePlannedForMonth(userGoals, yearNumber, monthIndex);

            dataMap[label].Previsto += totalPrevisto;
        });
    });
    
    const filteredInspections = inspectionHistory.filter(record => {
        const recordDate = parseISO(record.date);
        const goalForRecord = inspectionGoals.find(g => g.userId === record.authorId && g.type === record.inspectionArea);
        const periodMatch = period === 'all' || (goalForRecord?.period === period);
        
        return getYear(recordDate) === yearNumber &&
            (month === 'all' || getMonth(recordDate) === parseInt(month) - 1) &&
            (type === 'all' || record.inspectionArea === type) &&
            periodMatch;
    });
  
    filteredInspections.forEach(record => {
        const recordDate = parseISO(record.date);
        const monthKey = format(recordDate, 'MMM', { locale: ptBR });
        const label = month === 'all' ? `${monthKey} - ${record.author}` : record.author;
        if (dataMap[label]) {
            dataMap[label].Realizado += 1;
        } else {
             dataMap[label] = { label, Previsto: 0, Realizado: 1 };
        }
    });
  
    return Object.values(dataMap).filter(d => d.Previsto > 0 || d.Realizado > 0);
  }, [inspectionHistory, inspectionGoals, users, inspectionsByUserChartFilters]);

  const teamGoals = useMemo(() => {
    const now = new Date();
    return users
      .map(user => {
        const userGoals = inspectionGoals.filter(goal => goal.userId === user.id && goal.year === getYear(now));
        if (userGoals.length === 0) return null;
        
        const totalPlanned = calculatePlannedForMonth(userGoals, getYear(now), getMonth(now));
        const actual = inspectionHistory.filter(insp => insp.authorId === user.id && isSameMonth(parseISO(insp.date), now)).length;
        const percentage = totalPlanned > 0 ? Math.round((actual / totalPlanned) * 100) : 0;

        return {
          userId: user.id,
          userName: user.name,
          planned: totalPlanned,
          actual,
          percentage
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [users, inspectionGoals, inspectionHistory]);
  
  const teamGoalsByType = useMemo(() => {
    const now = new Date();
    const inspectionTypes: InspectionArea[] = ['Segurança', 'Meio Ambiente', 'Programa 5S'];
  
    return users.map(user => {
      const userGoals = inspectionGoals.filter(goal => goal.userId === user.id && goal.year === getYear(now));
      if (userGoals.length === 0) return null;
  
      const goalsByType = inspectionTypes.map(type => {
        const typeGoals = userGoals.filter(goal => goal.type === type);
        if (typeGoals.length === 0) return null;
  
        const totalPlanned = calculatePlannedForMonth(typeGoals, getYear(now), getMonth(now));
  
        const actual = inspectionHistory.filter(insp => 
            insp.authorId === user.id && 
            isSameMonth(parseISO(insp.date), now) && 
            insp.inspectionArea === type
        ).length;
  
        const percentage = totalPlanned > 0 ? Math.round((actual / totalPlanned) * 100) : 0;
  
        return { type, planned: totalPlanned, actual, percentage };
      }).filter((item): item is NonNullable<typeof item> => item !== null);
  
      return {
        userId: user.id,
        userName: user.name,
        goalsByType,
      };
    }).filter((item): item is NonNullable<typeof item> => item !== null);
  }, [users, inspectionGoals, inspectionHistory]);

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
         <div className="md:col-span-3">
            <header>
              <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Dashboard</h1>
              <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Bem-vindo de volta! Aqui está um resumo de suas atividades.</p>
            </header>
         </div>
         <div className="md:col-span-1">
           <Card className="cursor-pointer hover:bg-muted/50" onClick={() => router.push('/dashboard/inspections?status=Ativo')}>
             <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
               <CardTitle className="text-sm font-medium">Minha Meta de Inspeção (Mês)</CardTitle>
               <LineChart className="h-4 w-4 text-muted-foreground" />
             </CardHeader>
             <CardContent>
               <div className="text-2xl font-bold">{userInspectionProgress.actual}/{userInspectionProgress.planned}</div>
               <p className="text-xs text-muted-foreground">
                 {userInspectionProgress.percentage}% da meta alcançada
               </p>
               <Progress value={userInspectionProgress.percentage} className="mt-2 h-2" />
             </CardContent>
           </Card>
         </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="cursor-pointer hover:bg-muted/50" onClick={() => router.push('/dashboard/employees?status=Ativo')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Funcionários Ativos</CardTitle>
            <UsersRound className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
             <div className="text-2xl font-bold">{activeEmployeesCount}</div>
            <p className="text-xs text-muted-foreground">
                <span className="text-green-600">+{hiresThisMonth} contratações</span> | <span className="text-red-600">-{terminationsThisMonth} demissões</span> no mês
            </p>
          </CardContent>
        </Card>
        <Card className="cursor-pointer hover:bg-muted/50" onClick={() => router.push('/dashboard/action-plans?status=Aberta')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ações abertas</CardTitle>
            <ShieldAlert className={`h-4 w-4 text-muted-foreground ${statusConfig['Aberta'].color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statusCounts['Aberta'] || 0}</div>
            <p className="text-xs text-muted-foreground">
                {openActionsCurrentMonth} este mês, {openActionsPreviousMonths} anteriores
            </p>
          </CardContent>
        </Card>
        <Card className="cursor-pointer hover:bg-muted/50" onClick={() => router.push('/dashboard/action-plans?status=Vencida')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ações vencidas</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{statusCounts['Vencida'] || 0}</div>
            <p className="text-xs text-muted-foreground">
                {overdueActionsCurrentMonth} venceram este mês, {overdueActionsPreviousMonths} são de meses anteriores
            </p>
          </CardContent>
        </Card>
        <Card className="col-span-1 cursor-pointer hover:bg-muted/50" onClick={() => router.push('/dashboard/event-log')}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Registro de Eventos</CardTitle>
                <Megaphone className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{eventLogsTotal}</div>
                <p className="text-xs text-muted-foreground">{eventsThisMonthCount} no mês atual</p>
            </CardContent>
        </Card>
      </div>
      
      <div className="grid gap-4 lg:grid-cols-3">
         <Card>
            <CardHeader>
                <CardTitle>Eventos do Mês Atual</CardTitle>
                <CardDescription>Eventos do Planejamento SSMA para o mês corrente.</CardDescription>
            </CardHeader>
            <CardContent>
                {eventsThisMonth.length > 0 ? (
                    <div className="space-y-3">
                        {eventsThisMonth.map(event => (
                            <div key={event.id} className="flex items-start gap-3">
                                <div className="flex flex-col items-center">
                                   <span className="font-bold text-lg">{format(parseISO(event.date), 'dd')}</span>
                                   <span className="text-xs text-muted-foreground -mt-1">{format(parseISO(event.date), 'MMM', { locale: ptBR })}</span>
                                </div>
                                <div className={cn("flex-1 border-l-2 pl-3", categoryColors[event.category])}>
                                    <p className="text-sm font-medium">{event.description}</p>
                                    <p className="text-xs text-muted-foreground">{event.category}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground text-center py-4">Nenhum evento de SSMA planejado para este mês.</p>
                )}
            </CardContent>
             <CardFooter>
                <Button asChild variant="ghost" className="w-full">
                    <Link href="/dashboard/ssma-planning">
                        Ver todo o planejamento
                        <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                </Button>
            </CardFooter>
         </Card>
        
         <NotificationDialog 
            triggerElement={
                <Card className="flex flex-col cursor-pointer hover:bg-muted/50">
                    <CardHeader>
                        <CardTitle className="flex items-center justify-between gap-2 text-lg">
                            <div className="flex items-center gap-2">
                                <BookUser className="h-5 w-5 text-blue-500" />
                                Prazos Doc Legais
                            </div>
                            <Badge variant={upcomingTrainingExpirations.length > 0 ? "destructive" : "secondary"}>
                                {upcomingTrainingExpirations.length}
                            </Badge>
                        </CardTitle>
                        <CardDescription>Treinamentos vencidos ou a vencer em 30 dias.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex-grow flex flex-col items-center justify-center gap-2">
                        <p className={cn(
                            "text-sm text-center",
                            upcomingTrainingExpirations.length > 0 ? "text-destructive font-bold" : "text-muted-foreground"
                        )}>
                            {upcomingTrainingExpirations.length > 0 
                                ? "Existem treinamentos que requerem atenção." 
                                : "Nenhum treinamento próximo do vencimento."}
                        </p>
                        {upcomingTrainingExpirations.length > 0 && (
                            <div className="text-4xl font-extrabold text-destructive mt-2">
                                {upcomingTrainingExpirations.length}
                            </div>
                        )}
                    </CardContent>
                    <CardFooter>
                        <Button asChild variant="ghost" className="w-full">
                            <Link href="/dashboard/training">
                                Ver todos os treinamentos
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                    </CardFooter>
                </Card>
            }
            trainings={trainings}
            employees={employees}
            actionPlans={actionPlans}
         />

         <NotificationDialog 
            triggerElement={
                <Card className="flex flex-col cursor-pointer hover:bg-muted/50">
                    <CardHeader>
                         <CardTitle className="flex justify-between items-center text-lg">
                            <div className="flex items-center gap-2">
                                <ShieldAlert className="h-5 w-5 text-red-500" />
                                <span>Prazos de Ações</span>
                            </div>
                            <Badge variant={upcomingDeadlines.length > 0 ? "destructive" : "secondary"}>
                                {upcomingDeadlines.length}
                            </Badge>
                        </CardTitle>
                        <CardDescription>Ações vencidas ou que vencem nos próximos 7 dias.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex-grow flex flex-col items-center justify-center gap-2">
                         <p className={cn(
                            "text-sm text-center",
                            upcomingDeadlines.length > 0 ? "text-destructive font-bold" : "text-muted-foreground"
                         )}>
                            {upcomingDeadlines.length > 0 
                                ? "Existem ações corretivas pendentes ou próximas do prazo." 
                                : "Nenhum prazo de ação urgente."}
                         </p>
                         {upcomingDeadlines.length > 0 && (
                            <div className="text-4xl font-extrabold text-destructive mt-2">
                                {upcomingDeadlines.length}
                            </div>
                         )}
                    </CardContent>
                    <CardFooter>
                        <Button asChild variant="ghost" className="w-full">
                            <Link href="/dashboard/action-plans">
                                Ver todos os planos de ação
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                    </CardFooter>
                </Card>
            }
            trainings={trainings}
            employees={employees}
            actionPlans={actionPlans}
         />
      </div>
       
       <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card>
            <CardHeader>
                <CardTitle>Metas da Equipe (Mês Atual)</CardTitle>
                <CardDescription>Acompanhamento do progresso das metas de inspeção da equipe.</CardDescription>
            </CardHeader>
            <CardContent>
                <div className="space-y-4">
                    {teamGoals.length > 0 ? teamGoals.map(goal => (
                        <div key={goal.userId}>
                            <div className="flex justify-between items-center mb-1">
                                <span className="text-sm font-medium">{goal.userName}</span>
                                <span className="text-sm text-muted-foreground">{goal.actual}/{goal.planned} ({goal.percentage}%)</span>
                            </div>
                            <Progress value={goal.percentage} />
                        </div>
                    )) : (
                        <p className="text-sm text-center text-muted-foreground">Nenhuma meta de inspeção definida para a equipe este mês.</p>
                    )}
                </div>
            </CardContent>
        </Card>
        <Card>
          <CardHeader>
              <CardTitle>Progresso por Tipo de Inspeção (Mês Atual)</CardTitle>
              <CardDescription>Acompanhamento detalhado do progresso das metas por tipo de inspeção.</CardDescription>
          </CardHeader>
          <CardContent>
            {teamGoalsByType.length > 0 ? (
                <Accordion type="single" collapsible className="w-full">
                {teamGoalsByType.map(userProgress => (
                    <AccordionItem value={userProgress.userId} key={userProgress.userId}>
                        <AccordionTrigger>
                           <span className="font-semibold">{userProgress.userName}</span>
                        </AccordionTrigger>
                        <AccordionContent>
                           <div className="space-y-3 pt-2">
                                {userProgress.goalsByType.map(goal => (
                                    <div key={goal.type}>
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="text-sm font-medium text-muted-foreground">{goal.type}</span>
                                            <span className="text-sm text-muted-foreground">{goal.actual}/{goal.planned} ({goal.percentage}%)</span>
                                        </div>
                                        <Progress value={goal.percentage} />
                                    </div>
                                ))}
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                ))}
                </Accordion>
            ) : (
                <p className="text-sm text-center text-muted-foreground">Nenhuma meta de inspeção definida para a equipe este mês.</p>
            )}
          </CardContent>
      </Card>
      </div>

       <div className="grid grid-cols-1 gap-8">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap gap-2 justify-between items-start">
              <div className="flex-1 flex items-center gap-2">
                <div>
                  <CardTitle>
                    {inspectionChartView === 'profile'
                      ? 'Insp. Mensal por Funções'
                      : 'Insp. Mensal por Autor'}
                  </CardTitle>
                  <CardDescription>
                    {inspectionChartView === 'profile'
                      ? 'Compare o número de inspeções planejadas com as realizadas por função.'
                      : 'Compare o número de inspeções planejadas com as realizadas por cada usuário.'}
                  </CardDescription>
                </div>
                <TooltipProvider>
                  <UITooltip>
                    <TooltipTrigger asChild>
                       <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setInspectionChartView(prev => prev === 'profile' ? 'user' : 'profile')}>
                          {inspectionChartView === 'profile' ? <UserCog className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Alternar visualização</p>
                    </TooltipContent>
                  </UITooltip>
                </TooltipProvider>
                <TooltipProvider>
                  <UITooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <HelpCircle className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      <p>
                        Este gráfico considera as metas de inspeção previstas no Planejamento de SSMA. Para o número previsto semanal, consideramos como semana válida, aquela que apresentar mais de 02 (dois) dias úteis.
                      </p>
                    </TooltipContent>
                  </UITooltip>
                </TooltipProvider>
              </div>
              <div className="flex flex-wrap gap-2 justify-end">
                {inspectionChartView === 'profile' ? (
                  <>
                    <Select value={inspectionsByProfileChartFilters.year} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('year', v)}>
                      <SelectTrigger className="w-full sm:w-28"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todo Ano</SelectItem>
                        {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={inspectionsByProfileChartFilters.month} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('month', v)}>
                      <SelectTrigger className="w-full sm:w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todo Ano</SelectItem>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={inspectionsByProfileChartFilters.type} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('type', v)}>
                      <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Tipo" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Ambos Tipos</SelectItem>
                        <SelectItem value="Segurança">Segurança</SelectItem>
                        <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={inspectionsByProfileChartFilters.period} onValueChange={(v) => handleInspectionsByProfileChartFilterChange('period', v)}>
                      <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Período" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos Períodos</SelectItem>
                        <SelectItem value="Diário">Diário</SelectItem>
                        <SelectItem value="Semanal">Semanal</SelectItem>
                        <SelectItem value="Quinzenal">Quinzenal</SelectItem>
                        <SelectItem value="Mensal">Mensal</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                ) : (
                  <>
                     <Select value={inspectionsByUserChartFilters.year} onValueChange={(v) => handleInspectionsByUserChartFilterChange('year', v)}>
                      <SelectTrigger className="w-full sm:w-28"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todo Ano</SelectItem>
                        {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={inspectionsByUserChartFilters.month} onValueChange={(v) => handleInspectionsByUserChartFilterChange('month', v)}>
                      <SelectTrigger className="w-full sm:w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todo Ano</SelectItem>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={inspectionsByUserChartFilters.type} onValueChange={(v) => handleInspectionsByUserChartFilterChange('type', v)}>
                      <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Tipo" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos os Tipos</SelectItem>
                        <SelectItem value="Segurança">Segurança</SelectItem>
                        <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                        <SelectItem value="Programa 5S">Programa 5S</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={inspectionsByUserChartFilters.period} onValueChange={(v) => handleInspectionsByUserChartFilterChange('period', v)}>
                      <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Período" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos Períodos</SelectItem>
                        <SelectItem value="Diário">Diário</SelectItem>
                        <SelectItem value="Semanal">Semanal</SelectItem>
                        <SelectItem value="Quinzenal">Quinzenal</SelectItem>
                        <SelectItem value="Mensal">Mensal</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="h-[400px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={inspectionChartView === 'profile' ? inspectionsByMonthAndProfile : inspectionsByMonthAndName} margin={{ top: 20, right: 20, left: -20, bottom: 80 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" stroke="#888888" fontSize={10} tickLine={false} axisLine={false} interval={0} angle={-45} textAnchor="end" tickFormatter={formatXAxisTick} />
                <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    borderColor: 'hsl(var(--border))'
                  }}
                  cursor={{ fill: 'hsl(var(--muted))' }}
                />
                <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: "12px", top: 0, right: 0 }} />
                <Bar dataKey="Previsto" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]}>
                  <LabelList position="insideTop" className="fill-white" />
                </Bar>
                <Bar dataKey="Realizado" fill="hsl(var(--chart-1))" radius={[4, 4, 0, 0]}>
                  <LabelList position="insideTop" className="fill-white" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
       <footer className="text-center text-sm text-muted-foreground mt-8">
        <p>Desenvolvimento e Suporte: Ronaldo Trindade Andrade</p>
        <p>E-mail: ronaldotj.trindade@gmail.com</p>
      </footer>
    </div>
  );
}
