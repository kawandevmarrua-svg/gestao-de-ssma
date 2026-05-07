'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Calendar as CalendarIcon, Eye, Info, X as XIcon, Download, ArrowUpDown, MoreHorizontal, FilePen, PlusCircle, FileText, Trash2, HelpCircle, Users, UserCog, WifiOff, Wifi, Ban } from 'lucide-react';
import { format, parseISO, getYear, isWithinInterval, getDaysInMonth, startOfMonth, endOfMonth, eachWeekOfInterval, getMonth, setMonth, getDay, eachDayOfInterval, isSameMonth, startOfWeek, subMonths, addMonths, isSameDay, isValid, endOfWeek } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, calculatePlannedForMonth } from '@/lib/utils';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import type { ActionPlan } from '../action-plans/page';
import { collection, getDocs, doc, deleteDoc, query, where, orderBy, addDoc, writeBatch } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import type { DateRange } from 'react-day-picker';
import { TooltipProvider, Tooltip as UITooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import Image from 'next/image';
import Link from 'next/link';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Calendar } from '@/components/ui/calendar';
import { useIsMobile } from '@/hooks/use-mobile';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import dynamic from 'next/dynamic';

const InspectionsCharts = dynamic(() => import('./InspectionsCharts'), {
  loading: () => <div className="h-[480px] w-full animate-pulse bg-muted rounded-lg" />,
  ssr: false,
});

const AdherenceMatrix = dynamic(() => import('./AdherenceMatrix'), {
  loading: () => <div className="h-[480px] w-full animate-pulse bg-muted rounded-lg" />,
  ssr: false,
});


type Status = 'Conforme' | 'Não Conforme' | 'Não Aplicável';
type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';
const inspectionTypes: InspectionArea[] = ['Segurança', 'Meio Ambiente', 'Programa 5S'];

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

interface ItemState {
  item: string;
  status: Status | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  actionPlan?: {
    deviation: string;
    action: string;
    deadline: string;
    responsavel: string;
  };
}

export interface InspectionRecord {
    id: string;
    plantId: string;
    date: string;
    author: string;
    authorId: string;
    authorProfile: string;
    location: string;
    inspectionArea: InspectionArea;
    formName: string;
    formId: string;
    status: 'Aprovada' | 'Reprovada' | 'Cancelada';
    items: ItemState[];
    isUnsynced?: boolean;
    cancellationReason?: string;
}

export default function InspectionsPage() {
  const isMobile = useIsMobile();
  const { toast } = useToast();
  const [inspectionHistory, setInspectionHistory] = useState<InspectionRecord[]>([]);
  const [unsyncedInspections, setUnsyncedInspections] = useState<InspectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [deletingInspection, setDeletingInspection] = useState<InspectionRecord | null>(null);
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
  const [cancelingInspection, setCancelingInspection] = useState<InspectionRecord | null>(null);
  const [cancelJustification, setCancelJustification] = useState('');
  
  const [users, setUsers] = useState<User[]>([]);
  const [inspectionGoals, setInspectionGoals] = useState<InspectionGoal[]>([]);
  const [appUser, setAppUser] = useState<User | null>(null);
  const [inspectionChartView, setInspectionChartView] = useState<'profile' | 'user'>('profile');
  const [isOnline, setIsOnline] = useState(true);
  
  const [filters, setFilters] = useState({
    id: '',
    author: 'all',
    location: '',
    formName: 'all',
    status: 'all',
    dateRange: undefined as DateRange | undefined,
  });

  const [teamGoalsFilter, setTeamGoalsFilter] = useState({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  });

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

  const [sortConfig, setSortConfig] = useState<{ key: 'id' | 'date'; direction: 'ascending' | 'descending' }>({ key: 'date', direction: 'descending' });
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;
  
  const [timelineCurrentPage, setTimelineCurrentPage] = useState(1);
  const TIMELINE_ITEMS_PER_PAGE = 5;
  const [timelineDateRange, setTimelineDateRange] = useState<DateRange | undefined>(undefined);
  
  const [matrixCurrentMonth, setMatrixCurrentMonth] = useState<Date | null>(null);
  
  useEffect(() => {
    setMatrixCurrentMonth(new Date());
  }, []);

  const parseDateAsLocal = (dateString?: string): Date | null => {
    if (!dateString) return null;
    const date = parseISO(dateString);
    if (!isValid(date)) return null;
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() + userTimezoneOffset);
  };


  useEffect(() => {
     const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const q = query(
            collection(db, 'users'),
            where('email', '==', currentUser.email)
          );
          const querySnapshot = await getDocs(q);
          if (!querySnapshot.empty) {
            const userDoc = querySnapshot.docs[0].data();
            setAppUser({
              id: querySnapshot.docs[0].id,
              name: userDoc.name,
              profile: userDoc.profile,
            } as User);
          }
        } catch (error) {
          console.error('Erro ao buscar perfil do usuário:', error);
        }
      }
    });

    const fetchInitialData = async () => {
        const plantId = localStorage.getItem('selectedPlantId');
        if (!plantId && appUser?.profile !== 'Administrador') {
            setLoading(false);
            return;
        }

        try {
            let inspectionsQuery;
            if (appUser?.profile === 'Administrador') {
                inspectionsQuery = query(collection(db, 'inspections'), orderBy('date', 'desc'));
            } else {
                inspectionsQuery = query(collection(db, 'inspections'), where('plantId', '==', plantId), orderBy('date', 'desc'));
            }

            const [usersSnapshot, inspectionsSnapshot, goalsSnapshot] = await Promise.all([
                getDocs(query(collection(db, 'users'), orderBy('name'))),
                getDocs(inspectionsQuery),
                getDocs(collection(db, 'inspection-goals')),
            ]);

            const fetchedUsers: User[] = [];
            usersSnapshot.forEach((doc) => {
                fetchedUsers.push({ id: doc.id, ...doc.data() } as User);
            });

            const fetchedInspections: InspectionRecord[] = [];
            inspectionsSnapshot.forEach((doc) => {
                fetchedInspections.push({ id: doc.id, ...doc.data() } as InspectionRecord);
            });
            setInspectionHistory(fetchedInspections);
            
            const fetchedGoals: InspectionGoal[] = [];
            goalsSnapshot.forEach(doc => {
                fetchedGoals.push({ id: doc.id, ...doc.data() } as InspectionGoal);
            });
            setInspectionGoals(fetchedGoals);

            const activeAuthorIds = new Set(fetchedInspections.map(i => i.authorId));
            const filteredUsersForView = fetchedUsers.filter(u => 
                u.plantId === plantId || 
                activeAuthorIds.has(u.id) || 
                u.profile === 'Administrador'
            );
            setUsers(filteredUsersForView);

        } catch (error) {
            console.error("Error fetching initial data: ", error);
        } finally {
            setLoading(false);
        }
    };
    
    if (appUser) {
        fetchInitialData();
    }
    
    // Offline handling
    if (isMobile) {
        const saved = localStorage.getItem('unsyncedInspections');
        if (saved && saved.trim() !== '') {
            try {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    setUnsyncedInspections(parsed.map((insp: Omit<InspectionRecord, 'isUnsynced'>) => ({...insp, isUnsynced: true})));
                }
            } catch (e) {
                console.error("Failed to parse unsynced inspections from localStorage", e);
                localStorage.removeItem('unsyncedInspections');
            }
        }
    }


    const handleOnline = async () => {
      setIsOnline(true);
      const unsyncedStr = localStorage.getItem('unsyncedInspections');
      if (!unsyncedStr || unsyncedStr.trim() === '' || unsyncedStr.trim() === '[]') {
        return;
      }
      
      try {
        const unsynced = JSON.parse(unsyncedStr);
        if (unsynced.length > 0) {
          toast({ title: 'Sincronizando inspeções offline...' });
          let successfullySyncedCount = 0;
          const stillUnsynced: any[] = [];
          for (const inspection of unsynced) {
              try {
                  const { id, isUnsynced, ...inspectionData } = inspection;
                  const inspectionDocRef = await addDoc(collection(db, 'inspections'), inspectionData);
                  
                  const actionPlanPromises = (inspectionData.items || [])
                      .filter((s: ItemState) => s.status === 'Não Conforme' && s.actionPlan)
                      .map((s: ItemState) => {
                          const ap = s.actionPlan!;
                          const newActionPlan: Omit<ActionPlan, 'id'> = {
                              inspectionId: inspectionDocRef.id,
                              deviation: ap.deviation,
                              action: ap.action,
                              deadline: new Date(ap.deadline).toISOString(),
                              responsavel: ap.responsavel,
                              status: 'Aberta',
                              location: inspectionData.location,
                              inspectionDate: inspectionData.date,
                              createdBy: inspectionData.author,
                              plantId: inspectionData.plantId,
                              plantName: inspectionData.plantName,
                              history: [],
                          };
                          return addDoc(collection(db, 'action-plans'), newActionPlan);
                      });
                  
                  await Promise.all(actionPlanPromises);
                  successfullySyncedCount++;
              } catch (error) {
                  console.error('Failed to sync inspection:', error);
                  stillUnsynced.push(inspection);
              }
          }
          localStorage.setItem('unsyncedInspections', JSON.stringify(stillUnsynced));
          setUnsyncedInspections(stillUnsynced.map(insp => ({...insp, isUnsynced: true})));
          if (successfullySyncedCount > 0) {
            toast({ title: 'Sincronização completa', description: `${successfullySyncedCount} inspeções foram salvas no servidor.` });
            fetchInitialData(); // Refresh data from server
          }
        }
      } catch (error) {
        if (!(error instanceof SyntaxError)) { // Don't log JSON parse errors
          console.error('Error parsing or syncing unsynced inspections:', error);
        }
      }
    };
    
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    setIsOnline(navigator.onLine);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };

  }, [appUser, isMobile, toast]);

  const handleFilterChange = (filterName: keyof typeof filters, value: string | DateRange | undefined) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };

  const handleInspectionsByProfileChartFilterChange = (filterName: keyof typeof inspectionsByProfileChartFilters, value: string) => {
    setInspectionsByProfileChartFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const handleInspectionsByUserChartFilterChange = (filterName: keyof typeof inspectionsByUserChartFilters, value: string) => {
    setInspectionsByUserChartFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const clearFilters = () => {
    setFilters({ id: '', author: 'all', location: '', formName: 'all', status: 'all', dateRange: undefined });
    setCurrentPage(1);
  };
  
  const chartYears = useMemo(() => {
    const years = new Set(inspectionHistory.map(r => getYear(parseISO(r.date))));
    return Array.from(years).sort((a,b) => b - a);
  }, [inspectionHistory]);

  const filteredHistory = useMemo(() => {
    let sortableItems = [...inspectionHistory, ...unsyncedInspections];

    sortableItems.sort((a, b) => {
      const aId = `INSP-${a.id.substring(0,8)}`;
      const bId = `INSP-${b.id.substring(0,8)}`;
      if (sortConfig.key === 'id') {
         if (aId < bId) {
            return sortConfig.direction === 'ascending' ? -1 : 1;
         }
         if (aId > bId) {
            return sortConfig.direction === 'ascending' ? 1 : -1;
         }
         return 0;
      }
      if (sortConfig.key === 'date') {
        const aDate = new Date(a.date).getTime();
        const bDate = new Date(b.date).getTime();
        if (aDate < bDate) {
          return sortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (aDate > bDate) {
          return sortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
      }
      return 0;
    });

    return sortableItems.filter(inspection => {
        const idMatch = filters.id === '' || inspection.id.toLowerCase().includes(filters.id.toLowerCase());
        const authorMatch = filters.author === 'all' || inspection.author === filters.author;
        const locationMatch = filters.location === '' || inspection.location.toLowerCase().includes(filters.location.toLowerCase());
        const formNameMatch = filters.formName === 'all' || inspection.formName === filters.formName;
        const statusMatch = filters.status === 'all' || inspection.status === filters.status;
        
        let dateMatch = true;
        if (filters.dateRange?.from) {
          const inspectionDate = parseISO(inspection.date);
          const toDate = filters.dateRange.to ? new Date(filters.dateRange.to.getTime() + 86400000 - 1) : filters.dateRange.from;
          dateMatch = isWithinInterval(inspectionDate, { start: filters.dateRange.from, end: toDate });
        }

        return idMatch && authorMatch && locationMatch && formNameMatch && statusMatch && dateMatch;
    });
  }, [inspectionHistory, unsyncedInspections, filters, sortConfig]);

  const paginatedHistory = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredHistory.slice(startIndex, endIndex);
  }, [filteredHistory, currentPage]);

  const totalPages = Math.ceil(filteredHistory.length / ITEMS_PER_PAGE);
  
  const timelineData = useMemo(() => {
    let combinedInspections = [...inspectionHistory, ...unsyncedInspections];

    if (isMobile && appUser) {
        combinedInspections = combinedInspections.filter(insp => insp.authorId === appUser.id);
    }
    
    const filteredByDate = timelineDateRange?.from && timelineDateRange?.to
        ? combinedInspections.filter(insp => isWithinInterval(parseISO(insp.date), { start: timelineDateRange.from!, end: timelineDateRange.to! }))
        : combinedInspections;

    const groupedByDay = filteredByDate.reduce((acc, inspection) => {
      const day = format(parseISO(inspection.date), 'yyyy-MM-dd');
      if (!acc[day]) {
        acc[day] = { date: day, inspections: [] };
      }
      acc[day].inspections.push(inspection);
      return acc;
    }, {} as Record<string, { date: string; inspections: InspectionRecord[] }>);

    return Object.values(groupedByDay).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [inspectionHistory, unsyncedInspections, timelineDateRange, isMobile, appUser]);

  const paginatedTimelineData = useMemo(() => {
    const startIndex = (timelineCurrentPage - 1) * TIMELINE_ITEMS_PER_PAGE;
    const endIndex = startIndex + TIMELINE_ITEMS_PER_PAGE;
    return timelineData.slice(startIndex, endIndex);
  }, [timelineData, timelineCurrentPage]);

  const totalTimelinePages = Math.ceil(timelineData.length / TIMELINE_ITEMS_PER_PAGE);
  
  const inspectionsByMonthAndProfile = useMemo(() => {
    if (isMobile) return [];
    const { year, month, type, period } = inspectionsByProfileChartFilters;
    const yearNumber = parseInt(year);

    const data: { label: string; Previsto: number; Realizado: number }[] = [];
    const profiles = Array.from(new Set(users.map(u => u.profile)));

    if (month === 'all') { // Annual View
      for (let i = 0; i < 12; i++) {
        profiles.forEach(prof => {
          const profileUsers = users.filter(u => u.profile === prof);
          const planned = calculatePlannedForMonth(inspectionGoals, profileUsers, yearNumber, i, type, period);
          if (planned > 0) {
            const label = `${ptBR.localize?.month(i, { width: 'short' })} - ${prof}`;
            const existingEntry = data.find(d => d.label === label);
            if (existingEntry) {
              existingEntry.Previsto += planned;
            } else {
              data.push({ label, Previsto: planned, Realizado: 0 });
            }
          }
        });
      }
      inspectionHistory.forEach(insp => {
        if (insp.status === 'Cancelada') return;
        if (getYear(parseISO(insp.date)) !== yearNumber) return;
        if (type !== 'all' && insp.inspectionArea !== type) return;
        const goal = inspectionGoals.find(g => g.userId === insp.authorId && g.type === insp.inspectionArea);
        if (period !== 'all' && goal?.period !== period) return;

        const monthShort = ptBR.localize?.month(getMonth(parseISO(insp.date)), { width: 'short' });
        const label = `${monthShort} - ${insp.authorProfile}`;
        const entry = data.find(d => d.label === label);
        if (entry) {
          entry.Realizado += 1;
        } else {
           data.push({ label, Previsto: 0, Realizado: 1 });
        }
      });
    } else { // Monthly View
      const monthIndex = parseInt(month) - 1;
      profiles.forEach(prof => {
        const profileUsers = users.filter(u => u.profile === prof);
        const planned = calculatePlannedForMonth(inspectionGoals, profileUsers, yearNumber, monthIndex, type, period);
        
        const realized = inspectionHistory.filter(insp => {
          const inspDate = parseISO(insp.date);
          const goal = inspectionGoals.find(g => g.userId === insp.authorId && g.type === insp.inspectionArea);
          return insp.status !== 'Cancelada' &&
                 getYear(inspDate) === yearNumber &&
                 getMonth(inspDate) === monthIndex &&
                 insp.authorProfile === prof &&
                 (type === 'all' || insp.inspectionArea === type) &&
                 (period === 'all' || goal?.period === period);
        }).length;

        if (planned > 0 || realized > 0) {
          data.push({ label: prof, Previsto: planned, Realizado: realized });
        }
      });
    }
    return data;
  }, [isMobile, inspectionHistory, inspectionGoals, users, inspectionsByProfileChartFilters]);
  
  const inspectionsByMonthAndName = useMemo(() => {
    if (isMobile) return [];
    const { year, month, type, period } = inspectionsByUserChartFilters;
    const yearNumber = parseInt(year);
  
    const data: { label: string; Previsto: number; Realizado: number }[] = [];
  
    if (month === 'all') { // Annual View
        for (let i = 0; i < 12; i++) {
            users.forEach(user => {
                const planned = calculatePlannedForMonth(inspectionGoals, [user], yearNumber, i, type, period);
                if (planned > 0) {
                    const label = `${ptBR.localize?.month(i, { width: 'short' })} - ${user.name}`;
                    const existingEntry = data.find(d => d.label === label);
                    if (existingEntry) {
                        existingEntry.Previsto += planned;
                    } else {
                        data.push({ label, Previsto: planned, Realizado: 0 });
                    }
                }
            });
        }
        inspectionHistory.forEach(insp => {
            if (insp.status === 'Cancelada') return;
            if (getYear(parseISO(insp.date)) !== yearNumber) return;
            if (type !== 'all' && insp.inspectionArea !== type) return;
            const goal = inspectionGoals.find(g => g.userId === insp.authorId && g.type === insp.inspectionArea);
            if (period !== 'all' && goal?.period !== period) return;

            const monthShort = ptBR.localize?.month(getMonth(parseISO(insp.date)), { width: 'short' });
            const label = `${monthShort} - ${insp.author}`;
            const entry = data.find(d => d.label === label);
            if (entry) {
                entry.Realizado += 1;
            } else {
                data.push({ label, Previsto: 0, Realizado: 1 });
            }
        });
    } else { // Monthly View
        const monthIndex = parseInt(month) - 1;
        users.forEach(user => {
            const planned = calculatePlannedForMonth(inspectionGoals, [user], yearNumber, monthIndex, type, period);
            
            const realized = inspectionHistory.filter(insp => {
              const inspDate = parseISO(insp.date);
              const goal = inspectionGoals.find(g => g.userId === insp.authorId && g.type === insp.inspectionArea);
              return insp.status !== 'Cancelada' &&
                     getYear(inspDate) === yearNumber &&
                     getMonth(inspDate) === monthIndex &&
                     insp.authorId === user.id &&
                     (type === 'all' || insp.inspectionArea === type) &&
                     (period === 'all' || goal?.period === period);
            }).length;

            if (planned > 0 || realized > 0) {
                data.push({ label: user.name, Previsto: planned, Realizado: realized });
            }
        });
    }
    return data;
  }, [isMobile, inspectionHistory, inspectionGoals, users, inspectionsByUserChartFilters]);
  
  const teamGoals = useMemo(() => {
    if (isMobile) return [];
    const selectedDate = new Date(teamGoalsFilter.year, teamGoalsFilter.month);
    return users
      .map(user => {
        const userGoals = inspectionGoals.filter(goal => goal.userId === user.id && goal.year === getYear(selectedDate));
        
        const userInspectionsThisMonth = inspectionHistory.filter(insp => insp.status !== 'Cancelada' && insp.authorId === user.id && isSameMonth(parseISO(insp.date), selectedDate));
        if (userGoals.length === 0 && userInspectionsThisMonth.length === 0) return null;

        const totalPlanned = calculatePlannedForMonth(inspectionGoals, [user], getYear(selectedDate), getMonth(selectedDate));
        const actual = userInspectionsThisMonth.length;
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
  }, [isMobile, users, inspectionGoals, inspectionHistory, teamGoalsFilter]);
  
  const teamGoalsByType = useMemo(() => {
    if (isMobile) return [];
    const selectedDate = new Date(teamGoalsFilter.year, teamGoalsFilter.month);
  
    return users.map(user => {
      const userGoals = inspectionGoals.filter(goal => goal.userId === user.id && goal.year === getYear(selectedDate));

      const userInspectionsThisMonth = inspectionHistory.filter(insp => insp.status !== 'Cancelada' && insp.authorId === user.id && isSameMonth(parseISO(insp.date), selectedDate));
      if (userGoals.length === 0 && userInspectionsThisMonth.length === 0) return null;
  
      const goalsByType = inspectionTypes.map(type => {
        const typeGoals = userGoals.filter(goal => goal.type === type);
  
        const totalPlanned = calculatePlannedForMonth(typeGoals, [user], getYear(selectedDate), getMonth(selectedDate));
  
        const actual = inspectionHistory.filter(insp => 
            insp.status !== 'Cancelada' &&
            insp.authorId === user.id && 
            isSameMonth(parseISO(insp.date), selectedDate) && 
            insp.inspectionArea === type
        ).length;
        
        if(typeGoals.length === 0 && actual === 0) return null;
  
        const percentage = totalPlanned > 0 ? Math.round((actual / totalPlanned) * 100) : 0;
  
        return { type, planned: totalPlanned, actual, percentage };
      }).filter((item): item is NonNullable<typeof item> => item !== null);
      
      if (goalsByType.length === 0) return null;
  
      return {
        userId: user.id,
        userName: user.name,
        goalsByType,
      };
    }).filter((item): item is NonNullable<typeof item> => item !== null);
  }, [isMobile, users, inspectionGoals, inspectionHistory, teamGoalsFilter]);
  
  const formatUTCDate = (dateString: string | undefined | null) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (!isValid(date)) return '-';
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const openDeleteDialog = (inspection: InspectionRecord) => {
    setDeletingInspection(inspection);
    setIsDeleteAlertOpen(true);
  };

  const handleDeleteInspection = async () => {
    if (!deletingInspection) return;

    if (deletingInspection.isUnsynced) {
        const currentUnsyncedStr = localStorage.getItem('unsyncedInspections');
        if (currentUnsyncedStr) {
            try {
                const currentUnsynced = JSON.parse(currentUnsyncedStr);
                const updatedUnsynced = currentUnsynced.filter((insp: InspectionRecord) => insp.id !== deletingInspection.id);
                localStorage.setItem('unsyncedInspections', JSON.stringify(updatedUnsynced));
                setUnsyncedInspections(updatedUnsynced.map((insp: InspectionRecord) => ({ ...insp, isUnsynced: true })));
                toast({ title: 'Inspeção offline removida.' });
            } catch (e) {
                console.error("Failed to parse or update unsynced inspections in localStorage", e);
            }
        }
    } else {
        try {
          await deleteDoc(doc(db, 'inspections', deletingInspection.id));
          setInspectionHistory(inspectionHistory.filter(insp => insp.id !== deletingInspection.id));
          toast({ title: 'Inspeção excluída com sucesso.' });
        } catch (error) {
          console.error("Error deleting inspection:", error);
          toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível excluir a inspeção.' });
        }
    }
    
    setIsDeleteAlertOpen(false);
    setDeletingInspection(null);
  };

  const openCancelDialog = (inspection: InspectionRecord) => {
    setCancelingInspection(inspection);
    setCancelJustification('');
    setIsCancelDialogOpen(true);
  };

  const handleCancelInspection = async () => {
    if (!cancelingInspection || !cancelJustification.trim() || !appUser) {
        toast({ variant: 'destructive', title: 'Atenção', description: 'Por favor, forneça uma justificativa para o cancelamento.' });
        return;
    }

    try {
        const batch = writeBatch(db);
        
        // 1. Cancel the inspection
        const inspectionRef = doc(db, 'inspections', cancelingInspection.id);
        batch.update(inspectionRef, {
            status: 'Cancelada',
            cancellationReason: cancelJustification,
        });

        // 2. Cancel associated action plans
        const apQuery = query(collection(db, 'action-plans'), where('inspectionId', '==', cancelingInspection.id));
        const apSnapshot = await getDocs(apQuery);
        
        apSnapshot.forEach((apDoc) => {
            const apData = apDoc.data();
            const history = apData.history || [];
            const newHistory = [
                ...history,
                {
                    timestamp: new Date().toISOString(),
                    user: appUser.name,
                    action: 'Ação Cancelada (Inspeção Cancelada)',
                    details: `Justificativa: ${cancelJustification}`,
                }
            ];
            
            batch.update(apDoc.ref, {
                status: 'Cancelada',
                justification: cancelJustification,
                history: newHistory,
            });
        });

        await batch.commit();
        
        // Update local state
        setInspectionHistory(prev => prev.map(insp => 
            insp.id === cancelingInspection.id ? { ...insp, status: 'Cancelada' as const, cancellationReason: cancelJustification } : insp
        ));
        
        toast({ title: 'Inspeção cancelada', description: 'A inspeção e seus planos de ação foram cancelados.' });
    } catch (error) {
        console.error("Error cancelling inspection:", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível cancelar a inspeção.' });
    } finally {
        setIsCancelDialogOpen(false);
        setCancelingInspection(null);
        setCancelJustification('');
    }
  };
  
  const requestSort = (key: 'id' | 'date') => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (sortConfig.key === key && sortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setSortConfig({ key, direction });
  };
  
  const getSortIcon = (key: 'id' | 'date') => {
    if (sortConfig.key !== key) {
        return <ArrowUpDown className="h-4 w-4 ml-2" />;
    }
    return <ArrowUpDown className="h-4 w-4 ml-2 text-primary" />;
  };

  const handleDownloadTimelinePdf = () => {
    if (timelineData.length === 0) {
      alert("Não há dados na linha do tempo para exportar.");
      return;
    }
    const doc = new jsPDF() as any;

    let y = 20;
    doc.setFontSize(18);
    doc.text('MARRUA ENGENHARIA', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 10;
    doc.setFontSize(14);
    doc.text('Relatório da Linha do Tempo de Inspeções', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 15;

    const bodyData = timelineData.flatMap(day => 
        day.inspections.map(insp => [
            format(parseISO(day.date), 'dd/MM/yyyy', { locale: ptBR }),
            insp.author,
            insp.inspectionArea,
            insp.formName
        ])
    );

    doc.autoTable({
        startY: y,
        head: [['Data', 'Autor', 'Tipo', 'Formulário']],
        body: bodyData,
        headStyles: { fillColor: [22, 160, 133] },
        styles: { cellPadding: 2, fontSize: 10 },
    });

    doc.save('relatorio_timeline_inspecoes.pdf');
  };

  const preloadImagesForPdf = async (attachments: { title: string, url: string, id: string }[]) => {
    const imageContainer = document.createElement('div');
    imageContainer.style.position = 'absolute';
    imageContainer.style.left = '-9999px';
    document.body.appendChild(imageContainer);
  
    const imagePromises = attachments.map(att => {
      return new Promise<HTMLImageElement>((resolve, reject) => {
        const isDataUrl = att.url.startsWith('data:');
        const img = document.createElement('img');
        img.crossOrigin = 'anonymous';
        img.id = att.id;
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Failed to load image via proxy: ${att.url}`));

        if (isDataUrl) {
          img.src = att.url;
        } else {
          const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(att.url)}`;
          img.src = proxyUrl;
        }
        
        imageContainer.appendChild(img);
      });
    });
  
    await Promise.all(imagePromises);
  
    return imageContainer;
  };
  
  const addImageToPdf = (doc: jsPDF, imgElement: HTMLImageElement, title: string, currentY: number): number => {
    try {
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageMargin = 14;
      const textMaxWidth = pageWidth - (pageMargin * 2);
      
      const imgWidth = 40;
      const imgHeight = (imgElement.height * imgWidth) / imgElement.width;
      let finalY = currentY;
  
      if (finalY + imgHeight + 20 > doc.internal.pageSize.getHeight()) {
        doc.addPage();
        finalY = 20;
      }
  
      doc.setFontSize(11);
      doc.text(title, pageMargin, finalY, { maxWidth: textMaxWidth });
      const textDimensions = doc.getTextDimensions(title, { maxWidth: textMaxWidth });
      finalY += textDimensions.h + 2;
  
      doc.addImage(imgElement, 'JPEG', pageMargin, finalY, imgWidth, imgHeight);
      return finalY + imgHeight + 10;
    } catch (e) {
      console.error("Error adding image to PDF:", e);
      doc.text("Erro ao carregar imagem.", 15, currentY);
      return currentY + 5;
    }
  };

  const handleGeneratePdf = async (inspection: InspectionRecord) => {
    const doc: any = new jsPDF();
    let y = 20;

    doc.setFontSize(18);
    doc.text('MARRUA ENGENHARIA', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 10;
    doc.setFontSize(14);
    doc.text('RELATÓRIO DE INSPEÇÃO', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 15;

    doc.autoTable({
        startY: y,
        body: [
            ['ID:', `INSP-${inspection.id.substring(0,8)}`, 'Data:', formatUTCDate(inspection.date)],
            ['Autor:', inspection.author, 'Local:', inspection.location],
            ['Formulário:', inspection.formName, 'Status:', inspection.status],
        ],
        theme: 'plain',
        styles: { fontSize: 10 },
    });
    y = doc.autoTable.previous.finalY + 10;

    doc.autoTable({
        startY: y,
        head: [['Item', 'Status', 'Anexo']],
        body: inspection.items.map(item => [item.item, item.status || 'N/A', item.attachmentUrl ? 'Sim' : 'Não']),
        headStyles: { fillColor: [22, 160, 133] },
    });
    y = doc.autoTable.previous.finalY + 10;
    
    const q = query(collection(db, 'action-plans'), where('inspectionId', '==', inspection.id));
    const querySnapshot = await getDocs(q);
    const actionPlans: ActionPlan[] = [];
    querySnapshot.forEach((doc) => {
        actionPlans.push({ id: doc.id, ...doc.data() } as ActionPlan);
    });

    const attachments: { title: string, url: string, id: string }[] = [];
    inspection.items.forEach((item, index) => {
        if (item.attachmentUrl) {
            attachments.push({ title: `Anexo do item: ${item.item}`, url: item.attachmentUrl, id: `img-item-${index}` });
        }
    });
    actionPlans.forEach((plan, index) => {
        if (plan.attachmentUrl) {
            attachments.push({ title: `Anexo do tratamento: ${plan.deviation}`, url: plan.attachmentUrl, id: `img-plan-${index}` });
        }
    });

    let imageContainer: HTMLDivElement | null = null;
    if (attachments.length > 0) {
      try {
        imageContainer = await preloadImagesForPdf(attachments);
        
        if (y > 200) { doc.addPage(); y = 20; }
        doc.setFontSize(14);
        doc.text('Anexos', 14, y);
        y += 10;
        
        for (const attachment of attachments) {
            const imgElement = document.getElementById(attachment.id) as HTMLImageElement;
            if (imgElement) {
                y = addImageToPdf(doc, imgElement, attachment.title, y);
            }
        }
      } catch (error) {
        console.error("Could not preload images for PDF, continuing without them.", error);
        toast({
            variant: "destructive",
            title: "Erro ao carregar imagens",
            description: "Não foi possível carregar as imagens para o PDF. Verifique sua conexão e tente novamente.",
        });
      } finally {
        if (imageContainer) {
          document.body.removeChild(imageContainer);
        }
      }
    }

    if (actionPlans.length > 0) {
        if (y > 200) { doc.addPage(); y = 20; }
        y += 5;
        doc.setFontSize(12);
        doc.text('Planos de Ação Gerados', 14, y);
        y += 5;
        
        actionPlans.forEach(plan => {
            if (y > 250) { doc.addPage(); y = 20; }
            doc.autoTable({
                startY: y,
                head: [[{content: `Desvio: ${plan.deviation}`, colSpan: 2, styles: {fillColor: [52, 152, 219], textColor: 255}}]],
                body: [
                    ['Ação Corretiva:', plan.action],
                    ['Responsável:', plan.responsavel],
                    ['Prazo:', formatUTCDate(plan.deadline)],
                    ['Status:', plan.status],
                ],
                theme: 'grid',
            });
            y = doc.autoTable.previous.finalY;
            
            if (plan.status !== 'Aberta' && plan.status !== 'Cancelada') {
                 doc.autoTable({
                    startY: y,
                    head: [[{content: 'Tratamento da Ação', colSpan: 2, styles: {fillColor: [46, 204, 113], textColor: 255}}]],
                    body: [
                        ['Ação Implementada:', plan.implementedAction || ''],
                        ['Data de Conclusão:', formatUTCDate(plan.completionDate)],
                    ],
                    theme: 'grid',
                });
                y = doc.autoTable.previous.finalY;
            }
            y += 5;
        });
    }

    doc.save(`relatorio_inspecao_${inspection.id.substring(0,8)}.pdf`);
  };

  return (
    <div className="flex flex-col gap-8">
       <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Inspeções
            </h1>
            <TooltipProvider>
                <UITooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                    <HelpCircle className="h-4 w-4 text-muted-foreground" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>
                    <p>Crie, edite e visualize o histórico de inspeções.</p>
                </TooltipContent>
                </UITooltip>
            </TooltipProvider>
            {isMobile && (
              isOnline ? <Wifi className="h-5 w-5 text-green-500" /> : <WifiOff className="h-5 w-5 text-red-500" />
            )}
        </div>
        <Button asChild>
            <Link href="/dashboard/inspections/form">
                <PlusCircle className="mr-2 h-4 w-4" />
                Nova Inspeção
            </Link>
        </Button>
      </header>
      
      {!isMobile && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Card>
                <CardHeader>
                    <div className='flex justify-between items-center'>
                        <CardTitle>Metas da Equipe</CardTitle>
                        <div className='flex gap-2'>
                            <Select value={teamGoalsFilter.year.toString()} onValueChange={(v) => setTeamGoalsFilter({...teamGoalsFilter, year: parseInt(v)})}>
                                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <Select value={teamGoalsFilter.month.toString()} onValueChange={(v) => setTeamGoalsFilter({...teamGoalsFilter, month: parseInt(v)})}>
                                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {Array.from({length: 12}, (_, i) => <SelectItem key={i} value={i.toString()}>{ptBR.localize?.month(i)}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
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
                  <div className='flex justify-between items-center'>
                    <CardTitle>Progresso por Tipo de Inspeção</CardTitle>
                    <div className='flex gap-2'>
                            <Select value={teamGoalsFilter.year.toString()} onValueChange={(v) => setTeamGoalsFilter({...teamGoalsFilter, year: parseInt(v)})}>
                                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <Select value={teamGoalsFilter.month.toString()} onValueChange={(v) => setTeamGoalsFilter({...teamGoalsFilter, month: parseInt(v)})}>
                                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {Array.from({length: 12}, (_, i) => <SelectItem key={i} value={i.toString()}>{ptBR.localize?.month(i)}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                  </div>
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
      )}
      
      <Card>
        <Accordion type="single" collapsible className="w-full">
            <AccordionItem value="filters">
                <AccordionTrigger className='p-6'>
                  <CardTitle>Histórico de Inspeções</CardTitle>
                </AccordionTrigger>
                <AccordionContent className='px-6'>
                    <div className="p-4 border rounded-lg bg-muted/50 mb-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
                        <Input placeholder="Filtrar por ID..." value={filters.id} onChange={(e) => handleFilterChange('id', e.target.value)} />
                        <Select value={filters.author} onValueChange={(v) => handleFilterChange('author', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Autor" /></SelectTrigger>
                            <SelectContent>
                            <SelectItem value="all">Todos Autores</SelectItem>
                            {users.map(u => <SelectItem key={u.id} value={u.name}>{u.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <Input placeholder="Filtrar por Local..." value={filters.location} onChange={(e) => handleFilterChange('location', e.target.value)} />
                        <Select value={filters.status} onValueChange={(v) => handleFilterChange('status', v)}>
                            <SelectTrigger><SelectValue placeholder="Filtrar por Status" /></SelectTrigger>
                            <SelectContent>
                            <SelectItem value="all">Todos Status</SelectItem>
                            <SelectItem value="Aprovada">Aprovada</SelectItem>
                            <SelectItem value="Reprovada">Reprovada</SelectItem>
                            <SelectItem value="Cancelada">Cancelada</SelectItem>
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
                        <Button variant="ghost" onClick={clearFilters}><XIcon className="mr-2 h-4 w-4" />Limpar Filtros</Button>
                        </div>
                    </div>
                    <Table>
                        <TableHeader>
                        <TableRow>
                            <TableHead>
                            <Button variant="ghost" onClick={() => requestSort('id')}>ID {getSortIcon('id')}</Button>
                            </TableHead>
                            <TableHead>
                            <Button variant="ghost" onClick={() => requestSort('date')}>Data {getSortIcon('date')}</Button>
                            </TableHead>
                            <TableHead>Autor</TableHead>
                            <TableHead>Formulário</TableHead>
                            <TableHead>Local</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                        </TableHeader>
                        <TableBody>
                        {loading ? (
                            <TableRow><TableCell colSpan={7} className="text-center">Carregando inspeções...</TableCell></TableRow>
                        ) : paginatedHistory.map((inspection) => (
                            <TableRow key={inspection.id} className={inspection.isUnsynced ? 'bg-yellow-100/50' : ''}>
                            <TableCell className="font-mono text-xs">{`INSP-${inspection.id.substring(0,8)}`}</TableCell>
                            <TableCell>{formatUTCDate(inspection.date)}</TableCell>
                            <TableCell>{inspection.author}</TableCell>
                            <TableCell className="max-w-xs truncate">{inspection.formName}</TableCell>
                            <TableCell>{inspection.location}</TableCell>
                            <TableCell>
                                <Badge className={cn(inspection.status === 'Aprovada' ? 'bg-green-500' : inspection.status === 'Cancelada' ? 'bg-muted text-muted-foreground' : 'bg-destructive')}>
                                {inspection.status}
                                </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                                <Button variant="outline" size="icon" className="mr-2" asChild title="Ver Detalhes">
                                    <Link href={`/dashboard/inspections/${inspection.id}`}><Eye className="h-4 w-4"/></Link>
                                </Button>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon">
                                        <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                    <DropdownMenuItem onClick={() => handleGeneratePdf(inspection)}>
                                        <FileText className="mr-2 h-4 w-4" />Gerar PDF
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => openCancelDialog(inspection)} disabled={inspection.status === 'Cancelada'} className="text-destructive">
                                        <Ban className="mr-2 h-4 w-4" /> Cancelar Inspeção
                                    </DropdownMenuItem>
                                    {appUser?.profile === 'Administrador' && (
                                        <DropdownMenuItem className="text-destructive" onClick={() => openDeleteDialog(inspection)}>
                                            <Trash2 className="mr-2 h-4 w-4" />Excluir Registro
                                        </DropdownMenuItem>
                                    )}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </TableCell>
                            </TableRow>
                        ))}
                        </TableBody>
                    </Table>
                </AccordionContent>
            </AccordionItem>
        </Accordion>
         <CardFooter className="flex justify-end items-center gap-4">
            <span className="text-sm text-muted-foreground">Página {currentPage} de {totalPages}</span>
            <Button variant="outline" onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} disabled={currentPage === 1}>Anterior</Button>
            <Button variant="outline" onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages}>Próximo</Button>
        </CardFooter>
      </Card>

      <div className="space-y-8">
        <Card>
            <CardHeader>
                <div className="flex justify-between items-center">
                    <div className="flex-1">
                        <CardTitle>Linha do Tempo de Inspeções</CardTitle>
                        <CardDescription>Visualize o progresso diário das inspeções.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button id="date" variant={"outline"} className={cn("w-auto justify-start text-left font-normal", !timelineDateRange && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {timelineDateRange?.from ? (
                                        timelineDateRange.to ? (
                                            <>{format(timelineDateRange.from, "LLL dd, y")} - {format(timelineDateRange.to, "LLL dd, y")}</>
                                        ) : (
                                            format(timelineDateRange.from, "LLL dd, y")
                                        )
                                    ) : (
                                        <span>Escolha um período</span>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="end">
                                <Calendar
                                    initialFocus
                                    mode="range"
                                    defaultMonth={timelineDateRange?.from}
                                    selected={timelineDateRange}
                                    onSelect={setTimelineDateRange}
                                    numberOfMonths={2}
                                />
                            </PopoverContent>
                        </Popover>
                         <Button variant="outline" size="icon" onClick={handleDownloadTimelinePdf}>
                            <FileText className="h-4 w-4" />
                            <span className="sr-only">Gerar PDF da Linha do Tempo</span>
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent className="h-96 overflow-y-auto">
                {loading ? (
                  <div className="text-center">Carregando linha do tempo...</div>
                ) : paginatedTimelineData.length > 0 ? (
                  <div className="relative pl-6">
                    <div className="absolute left-0 top-0 h-full w-px bg-border" />
                    {paginatedTimelineData.map((day, index) => (
                      <div key={day.date} className="relative mb-6">
                        <div className="absolute -left-[31px] top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                          <div className="h-2 w-2 rounded-full bg-primary-foreground" />
                        </div>
                        <div className="ml-4">
                          <h4 className="font-semibold">{format(parseISO(day.date), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })} - <span className="font-normal text-muted-foreground">{day.inspections.length} inspeção(ões)</span></h4>
                          <div className="mt-2 space-y-3">
                            {day.inspections.map(insp => (
                              <div key={insp.id} className={cn("text-sm p-2 border-l-2 ml-1", insp.status === 'Cancelada' ? 'border-muted bg-muted/30 grayscale' : 'border-primary/50')}>
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="font-medium">{insp.author}</span> inspecionou <span className="font-medium">{insp.location}</span> 
                                  {insp.status === 'Cancelada' && <Badge variant="secondary" className="h-4 text-[10px]">CANCELADA</Badge>}
                                </div>
                                <p className="text-xs text-muted-foreground">Formulário: {insp.formName} ({insp.inspectionArea})</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground">Nenhuma inspeção encontrada no período.</p>
                )}
            </CardContent>
            <CardFooter className="flex justify-end items-center gap-4">
              <span className="text-sm text-muted-foreground">
                  Página {timelineCurrentPage} de {totalTimelinePages}
              </span>
              <Button
                  variant="outline"
                  onClick={() => setTimelineCurrentPage(prev => Math.max(prev - 1, 1))}
                  disabled={timelineCurrentPage === 1}
              >
                  Anterior
              </Button>
              <Button
                  variant="outline"
                  onClick={() => setTimelineCurrentPage(prev => Math.min(prev + 1, totalTimelinePages))}
                  disabled={timelineCurrentPage === totalTimelinePages}
              >
                  Próximo
              </Button>
          </CardFooter>
        </Card>
      </div>

      {!isMobile && (
        <AdherenceMatrix
          users={users}
          inspectionGoals={inspectionGoals}
          inspectionHistory={inspectionHistory}
          matrixCurrentMonth={matrixCurrentMonth}
          setMatrixCurrentMonth={setMatrixCurrentMonth}
        />
      )}

      {!isMobile && (
        <InspectionsCharts
          inspectionChartView={inspectionChartView}
          setInspectionChartView={setInspectionChartView}
          inspectionsByMonthAndProfile={inspectionsByMonthAndProfile}
          inspectionsByMonthAndName={inspectionsByMonthAndName}
          chartYears={chartYears}
          inspectionsByProfileChartFilters={inspectionsByProfileChartFilters}
          handleInspectionsByProfileChartFilterChange={handleInspectionsByProfileChartFilterChange}
          inspectionsByUserChartFilters={inspectionsByUserChartFilters}
          handleInspectionsByUserChartFilterChange={handleInspectionsByUserChartFilterChange}
        />
      )}
      
      <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Isso excluirá permanentemente o
              registro de inspeção.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteInspection}>
              Confirmar Exclusão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isCancelDialogOpen} onOpenChange={setIsCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar Inspeção</DialogTitle>
            <DialogDescription>
              Ao cancelar esta inspeção, todos os planos de ação gerados por ela também serão cancelados. Forneça uma justificativa.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <Label htmlFor="cancel-justification">Justificativa do Cancelamento</Label>
            <Textarea
              id="cancel-justification"
              value={cancelJustification}
              onChange={(e) => setCancelJustification(e.target.value)}
              placeholder="Descreva por que esta inspeção está sendo cancelada..."
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setIsCancelDialogOpen(false)}>Voltar</Button>
            <Button variant="destructive" onClick={handleCancelInspection} disabled={!cancelJustification.trim()}>Confirmar Cancelamento</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
