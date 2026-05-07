
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from "@/hooks/use-toast";
import { useRouter } from 'next/navigation';
import { ArrowLeft, Calendar as CalendarIcon, PlusCircle, Trash2 } from 'lucide-react';
import { collection, getDocs, addDoc, doc, setDoc, query, where, orderBy, writeBatch, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { onAuthStateChanged } from 'firebase/auth';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface AppUser {
  id: string;
  name: string;
  email: string;
  profile: string;
}

interface StockItem {
  id: string;
  description: string;
  stock: number;
  ca: string;
}

type ReceiptOriginType = 'Fornecedor Local' | 'Matriz' | 'Filial';

interface ReceivedItem {
    itemId: string;
    description: string;
    ca?: string;
    quantity: number;
}

interface StockReceipt {
  id: string;
  plantId: string;
  plantName: string;
  itemId: string;
  itemDescription: string;
  quantityReceived: number;
  receiptDate: string;
  receivedBy: string;
  createdBy: string;
  invoiceNumber?: string;
  originType?: ReceiptOriginType;
  companyName?: string;
  cnpj?: string;
  address?: string;
  branchName?: string;
}

const ITEMS_PER_PAGE = 5;

export default function ReceiptFormPage() {
    const router = useRouter();
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [items, setItems] = useState<StockItem[]>([]);
    const [users, setUsers] = useState<AppUser[]>([]);
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    
    // State for adding a single item
    const [currentItem, setCurrentItem] = useState({ id: '', quantity: 1 });
    const [receivedItems, setReceivedItems] = useState<ReceivedItem[]>([]);
    const [receivedItemsCurrentPage, setReceivedItemsCurrentPage] = useState(1);
    
    const [receiptData, setReceiptData] = useState<{
        receiptDate: Date;
        receivedById: string;
        invoiceNumber: string;
        originType: ReceiptOriginType | '';
        companyName: string;
        cnpj: string;
        address: string;
        branchName: string;
    }>({
        receiptDate: new Date(),
        receivedById: '',
        invoiceNumber: '',
        originType: '',
        companyName: '',
        cnpj: '',
        address: '',
        branchName: '',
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
                    const userDoc = querySnapshot.docs[0];
                    setAppUser({ id: userDoc.id, ...userDoc.data() } as AppUser);
                }
            }
        });

        const fetchInitialData = async () => {
            if (!selectedPlantId) {
                toast({ variant: 'destructive', title: 'Erro', description: 'Nenhuma planta selecionada.' });
                return;
            }

            try {
                const itemsQuery = query(collection(db, 'stock-items'), where('plantId', '==', selectedPlantId), orderBy('description'));
                const itemsSnapshot = await getDocs(itemsQuery);
                const fetchedItems: StockItem[] = [];
                itemsSnapshot.forEach(doc => fetchedItems.push({ id: doc.id, ...doc.data() } as StockItem));
                setItems(fetchedItems);

                const usersQuery = query(collection(db, 'users'), orderBy('name'));
                const usersSnapshot = await getDocs(usersQuery);
                const fetchedUsers: AppUser[] = [];
                usersSnapshot.forEach(doc => fetchedUsers.push({ id: doc.id, ...doc.data() } as AppUser));
                setUsers(fetchedUsers);
            } catch (error) {
                console.error("Error fetching data: ", error);
            }
        };

        fetchInitialData();
        return () => unsubscribe();
    }, [toast]);
    
    const paginatedReceivedItems = useMemo(() => {
        const startIndex = (receivedItemsCurrentPage - 1) * ITEMS_PER_PAGE;
        const endIndex = startIndex + ITEMS_PER_PAGE;
        return receivedItems.slice(startIndex, endIndex);
    }, [receivedItems, receivedItemsCurrentPage]);

    const totalReceivedItemsPages = useMemo(() => {
        return Math.ceil(receivedItems.length / ITEMS_PER_PAGE);
    }, [receivedItems]);

    const handleAddItemToList = () => {
        const itemToAdd = items.find(i => i.id === currentItem.id);
        if (!itemToAdd || currentItem.quantity <= 0) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Selecione um item e a quantidade válida.'});
            return;
        }

        const existingItemIndex = receivedItems.findIndex(i => i.itemId === itemToAdd.id);

        if (existingItemIndex > -1) {
            const updatedItems = [...receivedItems];
            updatedItems[existingItemIndex].quantity += currentItem.quantity;
            setReceivedItems(updatedItems);
        } else {
            setReceivedItems([
                ...receivedItems,
                {
                    itemId: itemToAdd.id,
                    description: itemToAdd.description,
                    ca: itemToAdd.ca,
                    quantity: currentItem.quantity,
                },
            ]);
        }
        
        // Reset form for next item
        setCurrentItem({ id: '', quantity: 1 });
    };

    const handleRemoveItemFromList = (itemId: string) => {
        setReceivedItems(receivedItems.filter(i => i.itemId !== itemId));
    };

    const handleReceiveItems = async (e: React.FormEvent) => {
        e.preventDefault();
        const { receiptDate, receivedById } = receiptData;
        if (receivedItems.length === 0 || !receiptDate || !receivedById || !plantId || !plantName || !appUser) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, adicione itens e preencha todos os campos do recebimento.' });
            return;
        }

        const receiver = users.find(u => u.id === receivedById);
        if (!receiver) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Recebedor inválido.' });
            return;
        }

        setIsSubmitting(true);
        const batch = writeBatch(db);

        try {
            for (const receivedItem of receivedItems) {
                const itemDocRef = doc(db, 'stock-items', receivedItem.itemId);
                const itemSnapshot = await getDoc(itemDocRef);

                if (!itemSnapshot.exists()) {
                    throw new Error(`Item '${receivedItem.description}' não encontrado no estoque.`);
                }
                const currentStock = itemSnapshot.data().stock;
                const newStock = currentStock + receivedItem.quantity;
                batch.update(itemDocRef, { stock: newStock });

                const receiptDocRef = doc(collection(db, 'stock-receipts'));

                const receiptPayload: Partial<StockReceipt> = {
                    plantId,
                    plantName,
                    itemId: receivedItem.itemId,
                    itemDescription: receivedItem.description,
                    quantityReceived: receivedItem.quantity,
                    receiptDate: receiptDate.toISOString(),
                    receivedBy: receiver.name,
                    createdBy: appUser.name,
                };

                if (receiptData.invoiceNumber) receiptPayload.invoiceNumber = receiptData.invoiceNumber;
                if (receiptData.originType) {
                    receiptPayload.originType = receiptData.originType;
                    if (receiptData.originType === 'Fornecedor Local') {
                        if (receiptData.companyName) receiptPayload.companyName = receiptData.companyName;
                        if (receiptData.cnpj) receiptPayload.cnpj = receiptData.cnpj;
                    } else if (receiptData.originType === 'Matriz' || receiptData.originType === 'Filial') {
                        if (receiptData.branchName) receiptPayload.branchName = receiptData.branchName;
                    }
                }
                if (receiptData.address) receiptPayload.address = receiptData.address;
                
                batch.set(receiptDocRef, receiptPayload);
            }

            await batch.commit();
            toast({ title: 'Sucesso', description: `${receivedItems.length} item(s) recebidos e estoque atualizado.` });
            router.push('/dashboard/stock-control');

        } catch (error: any) {
            console.error("Error processing receipt: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: error.message || 'Ocorreu um erro ao registrar o recebimento.' });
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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Registrar Recebimento de Material</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Adicione um ou mais itens para registrar um novo recebimento.
                    </p>
                </div>
            </header>
            <form onSubmit={handleReceiveItems}>
                <Card>
                    <CardHeader>
                        <CardTitle>Adicionar Itens</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                       <div className="grid grid-cols-[3fr_1fr_auto] gap-2 items-end">
                            <div className="space-y-1.5">
                                <Label htmlFor="item">Item de Estoque</Label>
                                <Select value={currentItem.id} onValueChange={v => setCurrentItem({...currentItem, id: v})}>
                                    <SelectTrigger><SelectValue placeholder="Selecione o item" /></SelectTrigger>
                                    <SelectContent>
                                        {items.map(i => <SelectItem key={i.id} value={i.id}>{i.description} {i.ca && `(CA: ${i.ca})`}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="quantity">Quantidade</Label>
                                <Input id="quantity" type="number" value={currentItem.quantity} onChange={e => setCurrentItem({...currentItem, quantity: Number(e.target.value)})} min="1" />
                            </div>
                            <Button type="button" onClick={handleAddItemToList}><PlusCircle className="mr-2 h-4 w-4" /> Adicionar</Button>
                       </div>
                       
                        {receivedItems.length > 0 && (
                            <Card>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Descrição</TableHead>
                                            <TableHead>CA</TableHead>
                                            <TableHead>Quantidade</TableHead>
                                            <TableHead className="text-right">Ação</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {paginatedReceivedItems.map(item => (
                                            <TableRow key={item.itemId}>
                                                <TableCell>{item.description}</TableCell>
                                                <TableCell>{item.ca || 'N/A'}</TableCell>
                                                <TableCell>{item.quantity}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleRemoveItemFromList(item.itemId)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                                {totalReceivedItemsPages > 1 && (
                                    <CardFooter className="flex justify-end items-center gap-4 pt-4">
                                        <span className="text-sm text-muted-foreground">Página {receivedItemsCurrentPage} de {totalReceivedItemsPages}</span>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setReceivedItemsCurrentPage(p => Math.max(p - 1, 1))}
                                            disabled={receivedItemsCurrentPage === 1}
                                        >
                                            Anterior
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setReceivedItemsCurrentPage(p => Math.min(p + 1, totalReceivedItemsPages))}
                                            disabled={receivedItemsCurrentPage === totalReceivedItemsPages}
                                        >
                                            Próximo
                                        </Button>
                                    </CardFooter>
                                )}
                            </Card>
                        )}
                    </CardContent>
                </Card>

                <Card className="mt-6">
                    <CardHeader>
                        <CardTitle>Informações do Recebimento</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label>Data de Recebimento</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {format(receiptData.receiptDate, 'dd/MM/yyyy')}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={receiptData.receiptDate} onSelect={d => d && setReceiptData({...receiptData, receiptDate: d})} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="receiver">Recebedor</Label>
                                <Select value={receiptData.receivedById} onValueChange={v => setReceiptData({...receiptData, receivedById: v})}>
                                    <SelectTrigger><SelectValue placeholder="Selecione o recebedor" /></SelectTrigger>
                                    <SelectContent>
                                        {users.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-4 p-4 border rounded-md">
                            <h3 className="text-sm font-medium">Origem do Material</h3>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="originType">Origem</Label>
                                    <Select value={receiptData.originType} onValueChange={(v: ReceiptOriginType) => setReceiptData({...receiptData, originType: v})}>
                                        <SelectTrigger id="originType"><SelectValue placeholder="Selecione a origem..." /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Fornecedor Local">Fornecedor Local</SelectItem>
                                            <SelectItem value="Matriz">Matriz</SelectItem>
                                            <SelectItem value="Filial">Filial</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="invoiceNumber">Número da NF</Label>
                                    <Input id="invoiceNumber" value={receiptData.invoiceNumber} onChange={e => setReceiptData({...receiptData, invoiceNumber: e.target.value})} />
                                </div>
                            </div>
                            
                            {receiptData.originType === 'Fornecedor Local' && (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="companyName">Razão Social</Label>
                                        <Input id="companyName" value={receiptData.companyName} onChange={e => setReceiptData({...receiptData, companyName: e.target.value})} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="cnpj">CNPJ</Label>
                                        <Input id="cnpj" value={receiptData.cnpj} onChange={e => setReceiptData({...receiptData, cnpj: e.target.value})} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="address">Endereço</Label>
                                        <Input id="address" value={receiptData.address} onChange={e => setReceiptData({...receiptData, address: e.target.value})} />
                                    </div>
                                </div>
                            )}

                            {(receiptData.originType === 'Matriz' || receiptData.originType === 'Filial') && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="branchName">Filial/Matriz</Label>
                                        <Input id="branchName" value={receiptData.branchName} onChange={e => setReceiptData({...receiptData, branchName: e.target.value})} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="address">Endereço</Label>
                                        <Input id="address" value={receiptData.address} onChange={e => setReceiptData({...receiptData, address: e.target.value})} />
                                    </div>
                                </div>
                            )}
                        </div>
                        
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Confirmar Recebimento'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
