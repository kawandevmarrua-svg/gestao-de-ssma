
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import {
  format,
  parseISO,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  getYear,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Calendar as CalendarIcon, PlusCircle, Dot, Edit, Trash2, HelpCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { collection, getDocs, addDoc, doc, setDoc, deleteDoc, query, where, orderBy } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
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
import { onAuthStateChanged } from 'firebase/auth';
import { TooltipProvider, Tooltip as UITooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-mobile';


type EventCategory = 'PGR' | 'PCMSO' | 'Cliente' | 'Interno' | 'PPR' | 'PCA' | 'LTCAT' | 'Cancelado';

interface SSMAEvent {
  id: string;
  plantId: string;
  plantName: string;
  date: string;
  description: string;
  category: EventCategory;
}

const categoryColors: Record<EventCategory, string> = {
    PGR: 'bg-blue-500',
    PCMSO: 'bg-green-500',
    Cliente: 'bg-purple-500',
    Interno: 'bg-gray-500',
    PPR: 'bg-teal-500',
    PCA: 'bg-indigo-500',
    LTCAT: 'bg-pink-500',
    Cancelado: 'bg-red-500'
};

const chartCategoryColors: Record<EventCategory, string> = {
    PGR: 'hsl(var(--chart-1))',
    PCMSO: 'hsl(var(--chart-2))',
    Cliente: 'hsl(var(--chart-3))',
    Interno: 'hsl(var(--chart-4))',
    PPR: 'hsl(var(--chart-5))',
    PCA: 'hsl(250, 60%, 60%)',
    LTCAT: 'hsl(330, 60%, 60%)',
    Cancelado: 'hsl(var(--destructive))',
};


export default function SSMAplanningPage() {
  const isMobile = useIsMobile();
  const [events, setEvents] = useState<SSMAEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [today, setToday] = useState<Date | null>(null);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isCancelAlertOpen, setIsCancelAlertOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SSMAEvent | null>(null);
  const [cancelingEvent, setCancelingEvent] = useState<SSMAEvent | null>(null);

  const [newEventData, setNewEventData] = useState<{
    date: Date | undefined;
    description: string;
    category: EventCategory | '';
  }>({
    date: undefined,
    description: '',
    category: '',
  });
  
  const [currentEventData, setCurrentEventData] = useState<{
    date: Date | undefined;
    description: string;
    category: EventCategory | '';
  }>({
    date: undefined,
    description: '',
    category: '',
  });

  const [eventChartFilters, setEventChartFilters] = useState({
    year: 'all',
    month: 'all'
  });

  useEffect(() => {
    setToday(new Date());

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
            const plantId = localStorage.getItem('selectedPlantId');
            if (!plantId && userProfile !== 'Administrador') {
                setLoading(false);
                return;
            }

            let eventsQuery;
            if (userProfile === 'Administrador') {
                eventsQuery = getDocs(collection(db, 'ssma-events'));
            } else {
                eventsQuery = getDocs(query(collection(db, 'ssma-events'), where('plantId', '==', plantId)));
            }

            const eventsSnapshot = await eventsQuery;

            const fetchedEvents: SSMAEvent[] = [];
            eventsSnapshot.forEach(doc => {
                fetchedEvents.push({ id: doc.id, ...doc.data() } as SSMAEvent);
            });
            setEvents(fetchedEvents);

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
  
  const handleEventChartFilterChange = (filterName: keyof typeof eventChartFilters, value: string) => {
    setEventChartFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const chartYears = useMemo(() => {
    const years = new Set(events.map(e => e.date ? getYear(parseISO(e.date)) : null));
    return Array.from(years).filter((year): year is number => typeof year === 'number' && !isNaN(year)).sort((a, b) => b - a);
}, [events]);

  const eventMonthlyData = useMemo(() => {
    const months: { [key: string]: { month: string } & Record<EventCategory, number> } = {};
    
    const filteredEvents = events.filter(event => {
        const recordDate = parseISO(event.date);
        const yearMatch = eventChartFilters.year === 'all' || getYear(recordDate).toString() === eventChartFilters.year;
        const monthMatch = eventChartFilters.month === 'all' || (recordDate.getMonth() + 1).toString() === eventChartFilters.month;
        return yearMatch && monthMatch;
    });

    filteredEvents.forEach(event => {
        const monthKey = format(parseISO(event.date), 'yyyy-MM');
        if (!months[monthKey]) {
            months[monthKey] = {
                month: format(parseISO(event.date), 'MMM/yy', { locale: ptBR }),
                PGR: 0,
                PCMSO: 0,
                Cliente: 0,
                Interno: 0,
                PPR: 0,
                PCA: 0,
                LTCAT: 0,
                Cancelado: 0,
            };
        }
        months[monthKey][event.category] = (months[monthKey][event.category] || 0) + 1;
    });
    
    return Object.values(months).sort((a, b) => a.month.localeCompare(b.month));
  }, [events, eventChartFilters]);

  const handleSaveEvent = async () => {
    if (
      !newEventData.date ||
      !newEventData.description ||
      !newEventData.category
    ) {
      alert('Por favor, preencha todos os campos.');
      return;
    }
    const plantId = localStorage.getItem('selectedPlantId');
    const plantName = localStorage.getItem('selectedPlantName');
    if (!plantId || !plantName) {
        alert('Nenhuma planta selecionada.');
        return;
    }

    const newEventDataToSave = {
      plantId,
      plantName,
      date: newEventData.date.toISOString(),
      description: newEventData.description,
      category: newEventData.category,
    };

    try {
        const docRef = await addDoc(collection(db, 'ssma-events'), newEventDataToSave);
        setEvents([...events, { id: docRef.id, ...newEventDataToSave }]);
        setNewEventData({ date: undefined, description: '', category: '' });
    } catch (error) {
        console.error("Error saving event: ", error);
    }
  };
  
  const handleUpdateEvent = async () => {
      if (!editingEvent || !currentEventData.date || !currentEventData.description || !currentEventData.category) {
          alert('Por favor, preencha todos os campos para editar.');
          return;
      }

      const updatedEventData = {
          date: currentEventData.date!.toISOString(),
          description: currentEventData.description,
          category: currentEventData.category as EventCategory,
      };

      try {
          const eventDocRef = doc(db, 'ssma-events', editingEvent.id);
          await setDoc(eventDocRef, updatedEventData, { merge: true });
          setEvents(events.map(event => event.id === editingEvent.id ? { ...event, ...updatedEventData } as SSMAEvent : event));
          setIsEditDialogOpen(false);
          setEditingEvent(null);
      } catch (error) {
          console.error("Error updating event: ", error);
      }
  };

  const openEditDialog = (event: SSMAEvent) => {
      setEditingEvent(event);
      setCurrentEventData({
          date: new Date(event.date),
          description: event.description,
          category: event.category,
      });
      setIsEditDialogOpen(true);
  };
  
  const openCancelDialog = (event: SSMAEvent) => {
    setCancelingEvent(event);
    setIsCancelAlertOpen(true);
  };

  const handleCancelEvent = async () => {
    if (!cancelingEvent) return;

    try {
      const eventDocRef = doc(db, 'ssma-events', cancelingEvent.id);
      await setDoc(eventDocRef, { category: 'Cancelado' }, { merge: true });
      setEvents(events.map(event => event.id === cancelingEvent.id ? { ...event, category: 'Cancelado' } : event));
    } catch (error) {
      console.error("Error canceling event: ", error);
    } finally {
      setIsCancelAlertOpen(false);
      setCancelingEvent(null);
    }
  };

  const changeMonth = (amount: number) => {
    setCurrentMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + amount, 1)
    );
  };
  
  const formatUTCDate = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const eventsThisMonth = useMemo(() => {
    return events
      .filter((event) => isSameMonth(parseISO(event.date), currentMonth))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [events, currentMonth]);

  const calendarDays = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  const eventsByDay = useMemo(() => {
    const byDay: { [key: string]: SSMAEvent[] } = {};
    events.forEach((event) => {
      const dayKey = format(parseISO(event.date), 'yyyy-MM-dd');
      if (!byDay[dayKey]) byDay[dayKey] = [];
      byDay[dayKey].push(event);
    });
    return byDay;
  }, [events]);

  return (
    <div className="flex flex-col gap-8">
      <header>
        <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Planejamento de SSMA</h1>
            <TooltipProvider>
                <UITooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                    <HelpCircle className="h-4 w-4 text-muted-foreground" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>
                    <p>Cadastre e acompanhe os eventos de Saúde, Segurança e Meio Ambiente.</p>
                </TooltipContent>
                </UITooltip>
            </TooltipProvider>
        </div>
      </header>

      <div className="grid lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-1 flex flex-col gap-8">
            <Card>
                <CardHeader>
                    <CardTitle>Cadastrar Novo Evento</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-2">
                    <Label>Data do Evento</Label>
                    <Popover>
                        <PopoverTrigger asChild>
                        <Button
                            variant={'outline'}
                            className={cn(
                            'w-full justify-start text-left font-normal',
                            !newEventData.date && 'text-muted-foreground'
                            )}
                        >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {newEventData.date ? (
                            format(newEventData.date, 'PPP', { locale: ptBR })
                            ) : (
                            <span>Escolha uma data</span>
                            )}
                        </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0">
                        <Calendar
                            mode="single"
                            selected={newEventData.date}
                            onSelect={(d) => setNewEventData({ ...newEventData, date: d })}
                            initialFocus
                            locale={ptBR}
                        />
                        </PopoverContent>
                    </Popover>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="description">Descrição do Evento</Label>
                        <Textarea
                            id="description"
                            value={newEventData.description}
                            onChange={(e) => setNewEventData({ ...newEventData, description: e.target.value })}
                            placeholder="Ex: Entrega de relatório mensal..."
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="category">Categoria</Label>
                        <Select
                            value={newEventData.category}
                            onValueChange={(v) => setNewEventData({ ...newEventData, category: v as EventCategory })}
                        >
                            <SelectTrigger>
                            <SelectValue placeholder="Selecione a categoria" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="PGR">PGR</SelectItem>
                                <SelectItem value="PCMSO">PCMSO</SelectItem>
                                <SelectItem value="PPR">PPR</SelectItem>
                                <SelectItem value="PCA">PCA</SelectItem>
                                <SelectItem value="LTCAT">LTCAT</SelectItem>
                                <SelectItem value="Cliente">Cliente</SelectItem>
                                <SelectItem value="Interno">Interno</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <Button onClick={handleSaveEvent} className="w-full">
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Salvar Evento
                    </Button>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Eventos do Mês</CardTitle>
                    <CardDescription>
                        Eventos previstos para {format(currentMonth, 'MMMM/yyyy', {locale: ptBR})}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="space-y-3">
                        {loading ? (
                            <p className="text-sm text-muted-foreground text-center py-4">Carregando eventos...</p>
                        ) : eventsThisMonth.length > 0 ? (
                            eventsThisMonth.map(event => (
                                <div key={event.id} className="flex items-start gap-3 group">
                                    <div className="flex flex-col items-center">
                                       <span className="font-bold text-lg">{format(parseISO(event.date), 'dd')}</span>
                                       <span className="text-xs text-muted-foreground -mt-1">{format(parseISO(event.date), 'MMM')}</span>
                                    </div>
                                    <div className={cn("flex-1 border-l-2 pl-3 break-words", categoryColors[event.category]?.replace('bg-','border-'))}>
                                        <p className="text-sm font-medium">{event.description}</p>
                                        <p className="text-xs text-muted-foreground">{event.category}</p>
                                    </div>
                                    <div className="opacity-0 group-hover:opacity-100 flex items-center">
                                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditDialog(event)}>
                                          <Edit className="h-4 w-4" />
                                      </Button>
                                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openCancelDialog(event)}>
                                          <Trash2 className="h-4 w-4 text-destructive" />
                                      </Button>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <p className="text-sm text-muted-foreground text-center py-4">Nenhum evento para este mês.</p>
                        )}
                    </div>
                </CardContent>
            </Card>
        </div>

        <div className="lg:col-span-2">
            <Card>
                <CardHeader>
                    <CardTitle>Calendário de Eventos</CardTitle>
                    <div className="flex justify-between items-center">
                        <Button variant="outline" onClick={() => changeMonth(-1)}>Anterior</Button>
                        <h3 className="text-lg font-semibold capitalize">
                            {format(currentMonth, 'MMMM yyyy', { locale: ptBR })}
                        </h3>
                        <Button variant="outline" onClick={() => changeMonth(1)}>Próximo</Button>
                    </div>
                </CardHeader>
                <CardContent>
                    {isMobile ? (
                        <div className="space-y-4">
                            {calendarDays.filter(day => (eventsByDay[format(day, 'yyyy-MM-dd')] || []).length > 0).map(day => {
                                const dayKey = format(day, 'yyyy-MM-dd');
                                const dayEvents = eventsByDay[dayKey] || [];
                                return (
                                    <Card key={day.toString()} className="overflow-hidden">
                                        <CardHeader className="p-3 bg-muted/50">
                                            <CardTitle className="text-base">
                                                {format(day, "dd 'de' MMMM", { locale: ptBR })}
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="p-3 space-y-2">
                                            {dayEvents.map(event => (
                                                <div key={event.id} className={cn("p-2 rounded-md text-white flex items-center gap-2 break-words", categoryColors[event.category])}>
                                                    <Dot className="h-5 w-5 shrink-0" />
                                                    <div className="text-xs">
                                                        <p className="font-semibold">{event.category}</p>
                                                        <p className="truncate">{event.description}</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </CardContent>
                                    </Card>
                                )
                            })}
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-7 gap-1 text-center font-semibold text-sm mb-2 text-muted-foreground">
                                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => <div key={day}>{day}</div>)}
                            </div>
                            <div className="grid grid-cols-7 gap-2">
                                {Array.from({ length: startOfMonth(currentMonth).getDay() }).map((_, i) => <div key={`empty-${i}`} />)}
                                {calendarDays.map((day) => {
                                    const dayKey = format(day, 'yyyy-MM-dd');
                                    const dayEvents = eventsByDay[dayKey] || [];
                                    const isToday = today ? isSameDay(day, today) : false;
                                    return (
                                        <div
                                            key={day.toString()}
                                            className={cn("border rounded-md p-2 h-28 flex flex-col overflow-hidden", { "bg-primary/10": isToday })}
                                        >
                                            <span className={cn("font-bold text-sm", { "text-primary": isToday })}>{format(day, 'd')}</span>
                                            <div className="overflow-y-auto text-xs mt-1 space-y-1 text-left">
                                                {dayEvents.map((event) => (
                                                    <Popover key={event.id}>
                                                        <PopoverTrigger asChild>
                                                            <div className={cn("p-1 rounded-md cursor-pointer flex items-center gap-1 text-white", categoryColors[event.category])}>
                                                                <Dot className="h-4 w-4 shrink-0" />
                                                                <span className="truncate">{event.description}</span>
                                                            </div>
                                                        </PopoverTrigger>
                                                        <PopoverContent className="text-sm w-auto p-3 max-w-xs break-words">
                                                            <p><strong>Data:</strong> {formatUTCDate(event.date)}</p>
                                                            <p><strong>Categoria:</strong> {event.category}</p>
                                                            <p className="mt-2">{event.description}</p>
                                                        </PopoverContent>
                                                    </Popover>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
      </div>
      
      {!isMobile && (
        <Card>
          <CardHeader>
               <div className="flex justify-between items-center">
                <div>
                  <CardTitle>Eventos por Categoria</CardTitle>
                  <CardDescription>Visualização da quantidade de eventos registrados por categoria.</CardDescription>
                </div>
                <div className="flex gap-2">
                    <Select value={eventChartFilters.year} onValueChange={(v) => handleEventChartFilterChange('year', v)}>
                        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todo Ano</SelectItem>
                            {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                        </SelectContent>
                    </Select>
                     <Select value={eventChartFilters.month} onValueChange={(v) => handleEventChartFilterChange('month', v)}>
                        <SelectTrigger className="w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todo Mês</SelectItem>
                            {Array.from({length: 12}, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={350}>
                <BarChart data={eventMonthlyData}>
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
                  {(Object.keys(chartCategoryColors) as EventCategory[]).map(category => (
                    <Bar key={category} dataKey={category} fill={chartCategoryColors[category]} radius={[4, 4, 0, 0]}>
                      <LabelList position="insideTop" className="fill-white" />
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
      )}
      
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>Editar Evento</DialogTitle>
                <DialogDescription>
                    Modifique os detalhes do evento abaixo.
                </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
                 <div className="space-y-2">
                    <Label>Data do Evento</Label>
                    <Popover>
                        <PopoverTrigger asChild>
                        <Button
                            variant={'outline'}
                            className={cn(
                            'w-full justify-start text-left font-normal',
                            !currentEventData.date && 'text-muted-foreground'
                            )}
                        >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {currentEventData.date ? (
                            format(currentEventData.date, 'PPP', { locale: ptBR })
                            ) : (
                            <span>Escolha uma data</span>
                            )}
                        </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0">
                        <Calendar
                            mode="single"
                            selected={currentEventData.date}
                            onSelect={(d) => setCurrentEventData({ ...currentEventData, date: d })}
                            initialFocus
                            locale={ptBR}
                        />
                        </PopoverContent>
                    </Popover>
                </div>
                 <div className="space-y-2">
                    <Label htmlFor="edit-description">Descrição do Evento</Label>
                    <Textarea
                        id="edit-description"
                        value={currentEventData.description}
                        onChange={(e) => setCurrentEventData({ ...currentEventData, description: e.target.value })}
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="edit-category">Categoria</Label>
                     <Select
                        value={currentEventData.category}
                        onValueChange={(v) => setCurrentEventData({ ...currentEventData, category: v as EventCategory })}
                    >
                        <SelectTrigger>
                        <SelectValue placeholder="Selecione a categoria" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="PGR">PGR</SelectItem>
                            <SelectItem value="PCMSO">PCMSO</SelectItem>
                            <SelectItem value="PPR">PPR</SelectItem>
                            <SelectItem value="PCA">PCA</SelectItem>
                            <SelectItem value="LTCAT">LTCAT</SelectItem>
                            <SelectItem value="Cliente">Cliente</SelectItem>
                            <SelectItem value="Interno">Interno</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setIsEditDialogOpen(false)}>Cancelar</Button>
                <Button type="submit" onClick={handleUpdateEvent}>Salvar Alterações</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

       <AlertDialog open={isCancelAlertOpen} onOpenChange={setIsCancelAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação marcará o evento "{cancelingEvent?.description}" como cancelado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelEvent}
              className="bg-destructive hover:bg-destructive/90"
            >
              Sim, cancelar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
    </div>
  );
}
