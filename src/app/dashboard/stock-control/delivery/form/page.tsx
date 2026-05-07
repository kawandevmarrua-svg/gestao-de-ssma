
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, Calendar as CalendarIcon } from 'lucide-react';
import { collection, getDocs, addDoc, doc, setDoc, getDoc, query, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { onAuthStateChanged } from 'firebase/auth';

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

interface Employee {
  id: string;
  name: string;
  func: string;
  status: 'Ativo' | 'Inativo';
}

interface StockItem {
  id: string;
  description: string;
  stock: number;
}

interface Delivery {
  id: string;
  plantId: string;
  plantName: string;
  itemId: string;
  itemDescription: string;
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  quantity: number;
  deliveryDate: string;
  deliveryReason: DeliveryReason;
  nextReplacementDate: string | null;
  previousItemReturned: PreviousItemReturnedStatus | null;
  returnReason?: string;
  deliveredBy: string;
}

type DeliveryReason = 'Aquisição' | 'Reposição' | 'Extravio';
type PreviousItemReturnedStatus = 'Sim' | 'Não' | 'NA';

const deliveryReasons: DeliveryReason[] = ['Aquisição', 'Reposição', 'Extravio'];

export default function DeliveryFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const itemId = searchParams.get('itemId');
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [item, setItem] = useState<StockItem | null>(null);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);

    const [deliveryData, setDeliveryData] = useState<{ 
        employeeId: string; 
        quantity: number; 
        deliveryDate: Date; 
        deliveryReason: DeliveryReason | '';
        nextReplacementDate?: string;
        previousItemReturned: PreviousItemReturnedStatus | null;
        returnReason: string;
    }>({ 
        employeeId: '', 
        quantity: 1, 
        deliveryDate: new Date(), 
        deliveryReason: '',
        previousItemReturned: null,
        returnReason: '',
    });

    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);

        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
          if (currentUser) {
            const q = query(collection(db, 'users'), where('email', '==', currentUser.email));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
              setAppUser(querySnapshot.docs[0].data() as AppUser);
            }
          }
        });

        const fetchInitialData = async () => {
            if (!itemId) {
                toast({ variant: 'destructive', title: 'Erro', description: 'Nenhum item selecionado.' });
                router.push('/dashboard/stock-control');
                return;
            }
            if (!selectedPlantId) {
                toast({ variant: 'destructive', title: 'Erro', description: 'Nenhuma planta selecionada.' });
                return;
            }

            try {
                const itemDocRef = doc(db, 'stock-items', itemId);
                const itemSnap = await getDoc(itemDocRef);
                if (!itemSnap.exists()) {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Item de estoque não encontrado.'});
                    router.push('/dashboard/stock-control');
                    return;
                }
                setItem({ id: itemSnap.id, ...itemSnap.data() } as StockItem);

                const employeesQuery = query(
                    collection(db, 'employees'), 
                    where('status', '==', 'Ativo'),
                    where('plantId', '==', selectedPlantId)
                );
                const employeesSnapshot = await getDocs(employeesQuery);
                const fetchedEmployees: Employee[] = [];
                employeesSnapshot.forEach(doc => fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee));
                setEmployees(fetchedEmployees);
            } catch (error) {
                console.error("Error fetching data: ", error);
            }
        };

        fetchInitialData();
        return () => unsubscribe();
    }, [itemId, router, toast]);

    const selectedEmployeeForDelivery = useMemo(() => {
        return employees.find(e => e.id === deliveryData.employeeId);
    }, [deliveryData.employeeId, employees]);

    const handleDeliverItem = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!item || !deliveryData.employeeId || deliveryData.quantity <= 0 || !deliveryData.deliveryReason || !appUser || !plantId || !plantName) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos obrigatórios.' });
          return;
        }
        
        const employee = employees.find(emp => emp.id === deliveryData.employeeId);
        if (!employee) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Funcionário não encontrado.' });
            return;
        }
        
        const updatedStock = item.stock - deliveryData.quantity;
        if (updatedStock < 0) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Quantidade em estoque insuficiente.' });
            return;
        }

        setIsSubmitting(true);
        
        const deliveryDataToSave: Omit<Delivery, 'id'> = {
            plantId,
            plantName,
            itemId: item.id,
            itemDescription: item.description,
            employeeId: employee.id,
            employeeName: employee.name,
            employeeRole: employee.func,
            quantity: deliveryData.quantity,
            deliveryDate: deliveryData.deliveryDate.toISOString(),
            deliveryReason: deliveryData.deliveryReason,
            nextReplacementDate: deliveryData.nextReplacementDate ? new Date(deliveryData.nextReplacementDate).toISOString() : null,
            previousItemReturned: deliveryData.deliveryReason === 'Reposição' ? deliveryData.previousItemReturned : null,
            deliveredBy: appUser.name,
        };
        
        if (deliveryData.deliveryReason === 'Reposição' && deliveryData.previousItemReturned === 'Não' && deliveryData.returnReason) {
            (deliveryDataToSave as Delivery).returnReason = deliveryData.returnReason;
        }
    
        try {
            const itemDocRef = doc(db, 'stock-items', item.id);
            await setDoc(itemDocRef, { stock: updatedStock }, { merge: true });
            await addDoc(collection(db, 'stock-deliveries'), deliveryDataToSave);
            toast({ title: 'Sucesso', description: 'Entrega registrada com sucesso.' });
            router.push('/dashboard/stock-control');
        } catch (error) {
            console.error("Error processing delivery: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao registrar a entrega.' });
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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Registrar Entrega de Material</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Item: <span className="font-semibold">{item?.description || 'Carregando...'}</span>
                    </p>
                </div>
            </header>
            <form onSubmit={handleDeliverItem}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="employee">Funcionário</Label>
                                <Select value={deliveryData.employeeId} onValueChange={v => setDeliveryData({...deliveryData, employeeId: v})}>
                                <SelectTrigger><SelectValue placeholder="Selecione o funcionário" /></SelectTrigger>
                                <SelectContent>
                                    {employees.map(emp => <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>)}
                                </SelectContent>
                                </Select>
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="function">Função</Label>
                                <Input id="function" value={selectedEmployeeForDelivery?.func || ''} readOnly disabled />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="deliveryReason">Motivo da Entrega</Label>
                                <Select value={deliveryData.deliveryReason} onValueChange={v => setDeliveryData({...deliveryData, deliveryReason: v as DeliveryReason})}>
                                <SelectTrigger><SelectValue placeholder="Selecione o motivo..." /></SelectTrigger>
                                <SelectContent>
                                    {deliveryReasons.map(reason => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}
                                </SelectContent>
                                </Select>
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="quantity">Quantidade</Label>
                                <Input id="quantity" type="number" value={deliveryData.quantity} onChange={e => setDeliveryData({...deliveryData, quantity: Number(e.target.value)})} min="1" max={item?.stock} />
                            </div>
                        </div>
                        {deliveryData.deliveryReason === 'Reposição' && (
                            <div className="space-y-4 p-4 border rounded-md bg-muted/50">
                                <div className="grid items-center gap-1.5">
                                    <Label>Houve devolução do item anterior?</Label>
                                    <RadioGroup
                                        value={deliveryData.previousItemReturned || ''}
                                        onValueChange={(v: PreviousItemReturnedStatus) => setDeliveryData({...deliveryData, previousItemReturned: v})}
                                        className="flex gap-4 pt-2"
                                    >
                                        <div className="flex items-center space-x-2"><RadioGroupItem value="Sim" id="dev-yes" /><Label htmlFor="dev-yes">Sim</Label></div>
                                        <div className="flex items-center space-x-2"><RadioGroupItem value="Não" id="dev-no" /><Label htmlFor="dev-no">Não</Label></div>
                                        <div className="flex items-center space-x-2"><RadioGroupItem value="NA" id="dev-na" /><Label htmlFor="dev-na">N/A</Label></div>
                                    </RadioGroup>
                                </div>
                                {deliveryData.previousItemReturned === 'Não' && (
                                    <div className="grid items-center gap-1.5">
                                        <Label htmlFor="returnReason">Motivo da não devolução</Label>
                                        <Textarea id="returnReason" value={deliveryData.returnReason} onChange={e => setDeliveryData({...deliveryData, returnReason: e.target.value})} placeholder="Descreva o motivo..." />
                                    </div>
                                )}
                            </div>
                        )}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label>Data da Entrega</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {format(deliveryData.deliveryDate, 'dd/MM/yyyy')}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={deliveryData.deliveryDate} onSelect={d => d && setDeliveryData({...deliveryData, deliveryDate: d})} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label>Data da Próxima Troca</Label>
                                <Input 
                                    type="date"
                                    value={deliveryData.nextReplacementDate || ''}
                                    onChange={e => setDeliveryData({...deliveryData, nextReplacementDate: e.target.value})}
                                />
                            </div>
                        </div>
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Confirmar Entrega'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
