
'use client';

import React, { useState, useEffect } from 'react';
import { addDoc, collection, getDocs, query, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { ActionPlan } from '../page';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { onAuthStateChanged } from 'firebase/auth';


interface Employee {
    id: string;
    name: string;
    status: 'Ativo' | 'Inativo';
}

interface AppUser {
    name: string;
}

export default function NewActionPlanPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    const [appUser, setAppUser] = useState<AppUser | null>(null);

    const [newPlanData, setNewPlanData] = useState({
        deviation: '',
        action: '',
        responsavel: '',
        deadline: '',
        location: '',
    });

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


        const fetchEmployees = async () => {
            if (!selectedPlantId) return;
            try {
                const q = query(
                    collection(db, 'employees'), 
                    where('status', '==', 'Ativo'),
                    where('plantId', '==', selectedPlantId)
                );
                const querySnapshot = await getDocs(q);
                const fetchedEmployees: Employee[] = [];
                querySnapshot.forEach((doc) => {
                    fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
                });
                setEmployees(fetchedEmployees.sort((a, b) => a.name.localeCompare(b.name)));
            } catch (error) {
                console.error("Error fetching employees: ", error);
            }
        };
        fetchEmployees();
        return () => unsubscribe();
    }, []);

    const handleSaveNewPlan = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting || !plantId || !plantName || !appUser) {
             toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto ou usuário não identificado. Faça login novamente.' });
            return;
        }
        if (!newPlanData.deviation || !newPlanData.action || !newPlanData.responsavel || !newPlanData.deadline) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos obrigatórios.' });
            return;
        }

        setIsSubmitting(true);

        const newPlan: Omit<ActionPlan, 'id'> = {
            inspectionId: 'Manual',
            status: 'Aberta',
            inspectionDate: new Date().toISOString(),
            createdBy: appUser.name,
            ...newPlanData,
            plantId: plantId,
            plantName: plantName,
            deadline: new Date(newPlanData.deadline).toISOString(),
            history: [
                {
                    timestamp: new Date().toISOString(),
                    user: appUser.name,
                    action: 'Plano de Ação Criado',
                }
            ]
        };

        try {
            await addDoc(collection(db, 'action-plans'), newPlan);
            toast({ title: "Sucesso", description: "Novo plano de ação criado com sucesso." });
            router.push('/dashboard/action-plans');
        } catch (error) {
            console.error("Error adding new action plan: ", error);
            toast({ variant: "destructive", title: "Erro", description: "Ocorreu um erro ao criar o plano de ação." });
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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Criar Novo Plano de Ação</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Preencha os campos abaixo para adicionar uma nova ação corretiva.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveNewPlan}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="deviation">Desvio Identificado</Label>
                            <Textarea id="deviation" value={newPlanData.deviation} onChange={(e) => setNewPlanData({ ...newPlanData, deviation: e.target.value })} placeholder="Ex: Equipamento com defeito" required />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="action">Ação Corretiva</Label>
                            <Textarea id="action" value={newPlanData.action} onChange={(e) => setNewPlanData({ ...newPlanData, action: e.target.value })} placeholder="Ex: Realizar manutenção no equipamento" required />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="responsavel">Responsável</Label>
                                <Select
                                    value={newPlanData.responsavel}
                                    onValueChange={(value) => setNewPlanData({ ...newPlanData, responsavel: value })}
                                >
                                    <SelectTrigger id="responsavel">
                                        <SelectValue placeholder="Selecione um responsável" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {employees.map((employee) => (
                                            <SelectItem key={employee.id} value={employee.name}>
                                                {employee.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="deadline">Prazo</Label>
                                <Input id="deadline" type="date" value={newPlanData.deadline} onChange={(e) => setNewPlanData({ ...newPlanData, deadline: e.target.value })} required />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="location">Local</Label>
                            <Input id="location" value={newPlanData.location} onChange={(e) => setNewPlanData({ ...newPlanData, location: e.target.value })} placeholder="Ex: Oficina Setor 3" />
                        </div>

                        <div className="flex justify-end gap-4">
                            <Button type="button" variant="outline" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar Plano de Ação'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
