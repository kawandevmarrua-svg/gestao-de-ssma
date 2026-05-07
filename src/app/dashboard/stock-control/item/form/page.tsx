
'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, PlusCircle, Calendar as CalendarIcon } from 'lucide-react';
import { collection, getDocs, addDoc, doc, setDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

interface StockItem {
  id: string;
  plantId: string;
  plantName: string;
  description: string;
  category: string;
  ca: string;
  serialNumber: string;
  brand: string;
  stock: number;
  minStock: number;
  validity: string | null;
}

export default function StockItemFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const itemId = searchParams.get('id');
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageTitle, setPageTitle] = useState('Adicionar Novo Item');
    const [categories, setCategories] = useState<string[]>([]);
    const [isCategoryFormOpen, setIsCategoryFormOpen] = useState(false);
    const [newCategory, setNewCategory] = useState('');
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    
    const [formData, setFormData] = useState<Partial<StockItem>>({
        stock: 0,
        minStock: 0,
        description: '',
        category: '',
        ca: '',
        serialNumber: '',
        brand: '',
        validity: null
    });

    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);

        const fetchCategories = async () => {
            const categoriesSnapshot = await getDocs(collection(db, 'stock-categories'));
            const fetchedCategories: string[] = [];
            categoriesSnapshot.forEach(doc => fetchedCategories.push(doc.data().name));
            setCategories(fetchedCategories.sort((a, b) => a.localeCompare(b)));
        };

        const fetchItemData = async (id: string) => {
            const docRef = doc(db, 'stock-items', id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                setFormData({ id: docSnap.id, ...docSnap.data() } as StockItem);
                setPageTitle('Editar Item');
            } else {
                toast({ variant: 'destructive', title: 'Erro', description: 'Item não encontrado.'});
                router.push('/dashboard/stock-control');
            }
        };

        fetchCategories();
        if (itemId) {
            fetchItemData(itemId);
        }
    }, [itemId, router, toast]);

    const handleSaveCategory = async () => {
        if (newCategory.trim() && !categories.includes(newCategory.trim())) {
          try {
            await addDoc(collection(db, 'stock-categories'), { name: newCategory.trim() });
            const updatedCategories = [...categories, newCategory.trim()].sort((a,b) => a.localeCompare(b));
            setCategories(updatedCategories);
            setFormData({...formData, category: newCategory.trim() });
          } catch (error) {
            console.error("Error saving category: ", error);
          }
        }
        setNewCategory('');
        setIsCategoryFormOpen(false);
    };

    const handleSaveItem = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.description || !formData.category) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Descrição e Categoria são obrigatórios.'});
            return;
        }
        if (!plantId || !plantName) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto não identificado.' });
            return;
        }
        
        setIsSubmitting(true);

        const itemDataToSave: Omit<StockItem, 'id'> = {
            plantId: plantId,
            plantName: plantName,
            description: formData.description || '',
            category: formData.category || '',
            ca: formData.ca || '',
            serialNumber: formData.serialNumber || '',
            brand: formData.brand || '',
            stock: Number(formData.stock || 0),
            minStock: Number(formData.minStock || 0),
            validity: formData.validity || null,
        };

        try {
          if (itemId) {
            const itemDocRef = doc(db, 'stock-items', itemId);
            await setDoc(itemDocRef, itemDataToSave, { merge: true });
            toast({ title: 'Sucesso', description: 'Item atualizado com sucesso.'});
          } else {
            await addDoc(collection(db, 'stock-items'), itemDataToSave);
            toast({ title: 'Sucesso', description: 'Item adicionado com sucesso.'});
          }
          router.push('/dashboard/stock-control');
        } catch (error) {
            console.error("Error saving item: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o item.'});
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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{pageTitle}</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Preencha os detalhes do item de estoque.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveItem}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="description">Descrição do Item</Label>
                            <Input id="description" value={formData.description || ''} onChange={(e) => setFormData({...formData, description: e.target.value})} />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label>Categoria</Label>
                                <div className="flex items-center gap-2">
                                <Select value={formData.category} onValueChange={v => setFormData({...formData, category: v})}>
                                    <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                                    <SelectContent>
                                    {categories.map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Dialog open={isCategoryFormOpen} onOpenChange={setIsCategoryFormOpen}>
                                    <DialogTrigger asChild>
                                    <Button variant="outline" size="icon"><PlusCircle className="h-4 w-4" /></Button>
                                    </DialogTrigger>
                                    <DialogContent className="sm:max-w-md">
                                    <DialogHeader><DialogTitle>Nova Categoria</DialogTitle></DialogHeader>
                                    <Input value={newCategory} onChange={e => setNewCategory(e.target.value)} placeholder="Nome da categoria"/>
                                    <DialogFooter>
                                        <Button variant="ghost" onClick={() => setIsCategoryFormOpen(false)}>Cancelar</Button>
                                        <Button onClick={handleSaveCategory}>Salvar</Button>
                                    </DialogFooter>
                                    </DialogContent>
                                </Dialog>
                                </div>
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="brand">Marca</Label>
                                <Input id="brand" value={formData.brand || ''} onChange={(e) => setFormData({...formData, brand: e.target.value})} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="ca">CA (Certificado de Aprovação)</Label>
                                <Input id="ca" value={formData.ca || ''} onChange={(e) => setFormData({...formData, ca: e.target.value})} />
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="serialNumber">Número / Modelo</Label>
                                <Input id="serialNumber" value={formData.serialNumber || ''} onChange={(e) => setFormData({...formData, serialNumber: e.target.value})} />
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="stock">Qtd. em Estoque</Label>
                                <Input id="stock" type="number" value={formData.stock || ''} onChange={(e) => setFormData({...formData, stock: Number(e.target.value)})} />
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="minStock">Qtd. Mínima</Label>
                                <Input id="minStock" type="number" value={formData.minStock || ''} onChange={(e) => setFormData({...formData, minStock: Number(e.target.value)})} />
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label>Validade</Label>
                                <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className={cn("justify-start text-left font-normal", !formData.validity && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {formData.validity ? format(parseISO(formData.validity), 'dd/MM/yyyy') : <span>N/A</span>}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0">
                                    <Calendar mode="single" selected={formData.validity ? new Date(formData.validity) : undefined} onSelect={d => setFormData({...formData, validity: d?.toISOString()})} />
                                </PopoverContent>
                                </Popover>
                            </div>
                        </div>
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar Item'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
