
'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PlusCircle, Trash2, ArrowLeft } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { collection, getDocs, addDoc, setDoc, deleteDoc, doc, query, where, orderBy, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { useSearchParams, useRouter } from 'next/navigation';
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';

interface InspectionItem {
  id: number;
  text: string;
}

interface InspectionForm {
  id: string; // Firestore document ID
  plantId: string;
  plantName: string;
  name: string;
  items: InspectionItem[];
  inspectionArea: InspectionArea;
  createdBy: string;
  createdAt: string;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

export default function InspectionFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const formId = searchParams.get('id');
    const { toast } = useToast();

    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [editingForm, setEditingForm] = useState<InspectionForm | null>(null);
    const [currentFormName, setCurrentFormName] = useState('');
    const [currentInspectionArea, setCurrentInspectionArea] = useState<InspectionArea | ''>('');
    const [currentItems, setCurrentItems] = useState<InspectionItem[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageTitle, setPageTitle] = useState('Criar Novo Formulário');
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);


    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);
        
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                try {
                const q = query(collection(db, "users"), where("email", "==", currentUser.email));
                const querySnapshot = await getDocs(q);
                if (!querySnapshot.empty) {
                    const userDoc = querySnapshot.docs[0].data();
                    setAppUser({
                        name: userDoc.name,
                        email: userDoc.email,
                        profile: userDoc.profile,
                    });
                } else {
                    router.push('/login');
                }
                } catch (error) {
                    console.error("Erro ao buscar perfil do usuário:", error);
                    router.push('/login');
                }
            } else {
                router.push('/login');
            }
        });
        
        const fetchFormData = async (id: string) => {
            try {
                const docRef = doc(db, 'inspection-forms', id);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const form = { id: docSnap.id, ...docSnap.data() } as InspectionForm;
                    setEditingForm(form);
                    setCurrentFormName(form.name);
                    setCurrentInspectionArea(form.inspectionArea || '');
                    setCurrentItems(form.items);
                    setPageTitle('Editar Formulário');
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Formulário não encontrado.' });
                    router.push('/dashboard/inspection-forms');
                }
            } catch (error) {
                console.error("Error fetching form data:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar o formulário.' });
            }
        };

        if (formId) {
            fetchFormData(formId);
        } else {
            setCurrentItems([{ id: Date.now(), text: '' }]);
        }

        return () => unsubscribe();
    }, [formId, router, toast]);

    const handleAddItem = () => {
        setCurrentItems([...currentItems, { id: Date.now(), text: '' }]);
    };

    const handleRemoveItem = (id: number) => {
        setCurrentItems(currentItems.filter((item) => item.id !== id));
    };

    const handleItemTextChange = (id: number, text: string) => {
        setCurrentItems(currentItems.map((item) => (item.id === id ? { ...item, text } : item)));
    };

    const handleSaveForm = async (e: React.FormEvent) => {
        e.preventDefault();
        if (currentFormName.trim() === '' || !currentInspectionArea || !appUser) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Nome e Área de Inspeção são obrigatórios e você precisa estar logado.'});
            return;
        }
        if (!plantId || !plantName) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto não identificado. Faça login novamente.' });
            return;
        }
        setIsSubmitting(true);

        const finalItems = currentItems.filter(item => item.text.trim() !== '');
        const now = new Date().toISOString();

        try {
            if (editingForm) {
                const formData = {
                    name: currentFormName,
                    inspectionArea: currentInspectionArea,
                    items: finalItems,
                    lastModifiedBy: appUser.name,
                    lastModifiedAt: now,
                };
                const formDocRef = doc(db, 'inspection-forms', editingForm.id);
                await setDoc(formDocRef, { ...formData }, { merge: true });
                toast({ title: 'Sucesso', description: 'Formulário atualizado com sucesso.' });
            } else {
                const formData: Omit<InspectionForm, 'id'> = {
                    plantId,
                    plantName,
                    name: currentFormName,
                    inspectionArea: currentInspectionArea,
                    items: finalItems,
                    createdBy: appUser.name,
                    createdAt: now,
                    lastModifiedBy: appUser.name,
                    lastModifiedAt: now,
                };
                await addDoc(collection(db, 'inspection-forms'), formData);
                toast({ title: 'Sucesso', description: 'Formulário criado com sucesso.' });
            }
            router.push('/dashboard/inspection-forms');
        } catch (error) {
            console.error("Error saving form: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o formulário.' });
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
                        Preencha os detalhes do formulário de inspeção.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveForm}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="form-name">Nome do Formulário</Label>
                                <Input id="form-name" value={currentFormName} onChange={(e) => setCurrentFormName(e.target.value)} placeholder="ex: Verificação Mensal de Segurança" required />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="inspectionArea">Área de Inspeção</Label>
                                <Select onValueChange={(v: InspectionArea) => setCurrentInspectionArea(v)} value={currentInspectionArea} required>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione a área" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Segurança">Segurança</SelectItem>
                                        <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                                        <SelectItem value="Programa 5S">Programa 5S</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        
                        <div className="space-y-4 border p-4 rounded-md">
                            <div className="flex justify-between items-center">
                                <Label>Itens de Inspeção</Label>
                                <Button type="button" variant="outline" size="sm" onClick={handleAddItem}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Adicionar Item
                                </Button>
                            </div>
                            <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                                {currentItems.map((item, index) => (
                                    <div key={item.id} className="flex items-center gap-2">
                                    <Input
                                        value={item.text}
                                        onChange={(e) => handleItemTextChange(item.id, e.target.value)}
                                        placeholder={`Item de inspeção ${index + 1}`}
                                    />
                                    <Button type="button" variant="ghost" size="icon" onClick={() => handleRemoveItem(item.id)}>
                                        <Trash2 className="h-4 w-4 text-destructive" />
                                    </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar Formulário'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
