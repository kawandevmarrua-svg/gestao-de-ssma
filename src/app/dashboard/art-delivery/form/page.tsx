
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { format } from 'date-fns';
import { ArrowLeft, Calendar as CalendarIcon, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { collection, getDocs, addDoc, query, where, orderBy, writeBatch, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { ptBR } from 'date-fns/locale';
import { onAuthStateChanged } from 'firebase/auth';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

interface Employee {
  id: string;
  name: string;
  func: string;
}

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

interface ExceptedAttendee {
    id: string;
    name: string;
    justification: string;
}

export default function ArtDeliveryFormPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [plantId, setPlantId] = useState<string | null>(null);
  const [plantName, setPlantName] = useState<string | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  
  const [date, setDate] = useState<Date | undefined>(new Date());
  const [comment, setComment] = useState<string>('');
  
  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [exceptionEmployees, setExceptionEmployees] = useState<ExceptedAttendee[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [exceptionSearchTerm, setExceptionSearchTerm] = useState('');

  useEffect(() => {
    const selectedPlantId = localStorage.getItem('selectedPlantId');
    const selectedPlantName = localStorage.getItem('selectedPlantName');
    setPlantId(selectedPlantId);
    setPlantName(selectedPlantName);

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        const q = query(collection(db, "users"), where("email", "==", currentUser.email));
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          setAppUser(querySnapshot.docs[0].data() as AppUser);
        }
      }
    });

    const fetchInitialData = async () => {
        if (!selectedPlantId) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Nenhuma planta selecionada.' });
            return;
        }

        try {
            const employeesQuery = query(
                collection(db, 'employees'),
                where('plantId', '==', selectedPlantId),
                where('status', '==', 'Ativo'),
                orderBy('name')
            );
            const employeesSnapshot = await getDocs(employeesQuery);
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
                fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees);

        } catch (error) {
            console.error("Error fetching data: ", error);
        }
    };
    
    fetchInitialData();
    return () => unsubscribe();
  }, [router, toast]);

  const filteredEmployees = useMemo(() => 
    employees.filter(employee =>
      employee.name.toLowerCase().includes(searchTerm.toLowerCase())
    ), [employees, searchTerm]);
    
  const filteredExceptionEmployees = useMemo(() =>
    employees.filter(employee =>
        employee.name.toLowerCase().includes(exceptionSearchTerm.toLowerCase())
    ), [employees, exceptionSearchTerm]);


  const handleEmployeeToggle = (employeeId: string, list: 'presence' | 'exception') => {
    if (list === 'presence') {
        setSelectedEmployees(prev => {
            const newSet = new Set(prev);
            if (newSet.has(employeeId)) {
                newSet.delete(employeeId);
            } else {
                newSet.add(employeeId);
            }
            return newSet;
        });
        setSearchTerm('');
    } else { // exception
        const employee = employees.find(e => e.id === employeeId);
        if (!employee) return;
        
        const isAlreadyException = exceptionEmployees.some(e => e.id === employeeId);
        if (isAlreadyException) {
            setExceptionEmployees(prev => prev.filter(e => e.id !== employeeId));
        } else {
            setExceptionEmployees(prev => [...prev, { id: employeeId, name: employee.name, justification: '' }]);
            setSelectedEmployees(prev => {
                const newPresenceSet = new Set(prev);
                newPresenceSet.delete(employeeId);
                return newPresenceSet;
            });
        }
        setExceptionSearchTerm('');
    }
  };

  const handleSelectAll = () => {
    const allFilteredIds = new Set(filteredEmployees.map(e => e.id));
    setSelectedEmployees(allFilteredIds);
  };

  const handleClearSelection = (list: 'presence' | 'exception') => {
    if (list === 'presence') {
        setSelectedEmployees(new Set());
    } else {
        setExceptionEmployees([]);
    }
  };

  const handleJustificationChange = (employeeId: string, justification: string) => {
    setExceptionEmployees(prev => prev.map(e => e.id === employeeId ? { ...e, justification } : e));
  };
  
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!plantId || !plantName || !appUser) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Informações da planta ou do usuário ausentes.' });
        return;
    }

    if (!date || (selectedEmployees.size === 0 && exceptionEmployees.length === 0)) {
        toast({ 
            variant: 'destructive', 
            title: 'Campos Obrigatórios', 
            description: "Por favor, preencha a data e selecione ao menos um funcionário (ou exceção)."
        });
        return;
    }
    
    setIsSubmitting(true);
    
    try {
        const batch = writeBatch(db);
        const employeeMap = new Map(employees.map(e => [e.id, e]));

        selectedEmployees.forEach(employeeId => {
            const employee = employeeMap.get(employeeId);
            if(employee) {
                const artDeliveryData = {
                    plantId,
                    plantName,
                    date: date.toISOString(),
                    employeeId,
                    employeeName: employee.name,
                    employeeFunc: employee.func,
                    comment,
                    createdBy: appUser.name,
                    status: 'present'
                };
                const docRef = doc(collection(db, 'art-deliveries'));
                batch.set(docRef, artDeliveryData);
            }
        });
        
        exceptionEmployees.forEach(exc => {
            const employee = employeeMap.get(exc.id);
             if(employee) {
                const artDeliveryData = {
                    plantId,
                    plantName,
                    date: date.toISOString(),
                    employeeId: exc.id,
                    employeeName: employee.name,
                    employeeFunc: employee.func,
                    comment,
                    createdBy: appUser.name,
                    status: 'exception',
                    justification: exc.justification
                };
                const docRef = doc(collection(db, 'art-deliveries'));
                batch.set(docRef, artDeliveryData);
            }
        });

        await batch.commit();

        toast({ title: 'Sucesso', description: `Registro de entrega de ART criado para ${selectedEmployees.size + exceptionEmployees.length} funcionário(s).` });
        router.push('/dashboard/art-delivery');

    } catch (error) {
        console.error("Error saving ART delivery record: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: "Ocorreu um erro ao salvar o registro."});
    } finally {
        setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
        <header className="flex items-center gap-4">
            <Button variant="outline" size="icon" onClick={() => router.back()}>
                <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Novo Registro de Entrega de ART</h1>
                <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                    Preencha as informações da entrega.
                </p>
            </div>
        </header>
        <form onSubmit={handleSubmit}>
            <Card>
                <CardContent className="pt-6 space-y-6">
                    <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <Label>Data</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className={cn("w-full justify-start font-normal", !date && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {date ? format(date, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0">
                                    <Calendar mode="single" selected={date} onSelect={d => setDate(d)} initialFocus locale={ptBR} />
                                </PopoverContent>
                            </Popover>
                        </div>
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="comment">Comentário</Label>
                        <Textarea id="comment" value={comment} onChange={e => setComment(e.target.value)} placeholder="Adicione um comentário (opcional)" />
                    </div>
                    
                    <div className="space-y-2">
                        <Label>Lista de Presença</Label>
                        <div className="flex gap-2 mb-2">
                            <Input
                                placeholder="Buscar funcionário..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="flex-grow"
                            />
                             <Button type="button" variant="outline" onClick={handleSelectAll}>
                                Selecionar Todos
                            </Button>
                            <Button type="button" variant="outline" onClick={() => handleClearSelection('presence')}>
                                <X className="mr-2 h-4 w-4" />
                                Limpar Seleção
                            </Button>
                        </div>
                        <ScrollArea className="h-72 w-full rounded-md border p-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                                {filteredEmployees.map((employee) => (
                                    <div key={employee.id} className="flex items-center space-x-2">
                                        <Checkbox
                                            id={`employee-${employee.id}`}
                                            checked={selectedEmployees.has(employee.id)}
                                            onCheckedChange={() => handleEmployeeToggle(employee.id, 'presence')}
                                        />
                                        <label
                                            htmlFor={`employee-${employee.id}`}
                                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                        >
                                            {employee.name} <span className="text-xs text-muted-foreground">({employee.func})</span>
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </ScrollArea>
                    </div>

                    <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="item-1">
                            <AccordionTrigger>Lançar Exceções (Justificativa de Ausência)</AccordionTrigger>
                            <AccordionContent className="pt-4">
                                <div className="space-y-2">
                                    <div className="flex gap-2 mb-2">
                                        <Input
                                            placeholder="Buscar funcionário para exceção..."
                                            value={exceptionSearchTerm}
                                            onChange={(e) => setExceptionSearchTerm(e.target.value)}
                                            className="flex-grow"
                                        />
                                        <Button type="button" variant="outline" onClick={() => handleClearSelection('exception')}>
                                            <X className="mr-2 h-4 w-4" />
                                            Limpar Exceções
                                        </Button>
                                    </div>
                                    <ScrollArea className="h-72 w-full rounded-md border p-4">
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                                            {filteredExceptionEmployees.map((employee) => {
                                                const isException = exceptionEmployees.some(e => e.id === employee.id);
                                                return (
                                                <div key={`exc-${employee.id}`} className="space-y-2">
                                                    <div className="flex items-center space-x-2">
                                                        <Checkbox
                                                            id={`exc-employee-${employee.id}`}
                                                            checked={isException}
                                                            onCheckedChange={() => handleEmployeeToggle(employee.id, 'exception')}
                                                        />
                                                        <label
                                                            htmlFor={`exc-employee-${employee.id}`}
                                                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                                        >
                                                            {employee.name}
                                                        </label>
                                                    </div>
                                                    {isException && (
                                                        <Input 
                                                            placeholder="Justificativa..."
                                                            value={exceptionEmployees.find(e => e.id === employee.id)?.justification || ''}
                                                            onChange={(e) => handleJustificationChange(employee.id, e.target.value)}
                                                            className="h-8 text-xs"
                                                        />
                                                    )}
                                                </div>
                                            )})}
                                        </div>
                                    </ScrollArea>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    </Accordion>
                    
                    <div className="flex justify-end gap-4 pt-4 border-t">
                        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting ? 'Salvando...' : 'Salvar Registro'}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </form>
    </div>
  );
}
