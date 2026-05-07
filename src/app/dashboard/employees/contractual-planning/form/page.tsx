
'use client';

import React, { useState, useEffect } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  doc,
  setDoc,
  getDoc,
  query,
  orderBy,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from "@/hooks/use-toast";
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Settings } from 'lucide-react';
import Link from 'next/link';

interface EmployeeFunction {
  id: string;
  name: string;
}

interface Plant {
    id: string;
    name: string;
}

interface ContractualPlanning {
    id: string;
    contractNumber: string;
    function: string;
    plannedQuantity: number;
    plantId: string;
    plantName: string;
}

export default function ContractualPlanningFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const planningId = searchParams.get('id');
    const { toast } = useToast();
    const [employeeFunctions, setEmployeeFunctions] = useState<EmployeeFunction[]>([]);
    const [plants, setPlants] = useState<Plant[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [editingPlanning, setEditingPlanning] = useState<ContractualPlanning | null>(null);
    const [pageTitle, setPageTitle] = useState('Cadastro de Efetivo Contratual');
    const [planningData, setPlanningData] = useState({
        contractNumber: '',
        function: '',
        plannedQuantity: 0,
        plantId: '',
    });

    useEffect(() => {
        const fetchDependencies = async () => {
            try {
                const [functionsSnapshot, plantsSnapshot] = await Promise.all([
                    getDocs(query(collection(db, 'employee-functions'), orderBy('name'))),
                    getDocs(query(collection(db, 'plants'), orderBy('name')))
                ]);

                const fetchedFunctions: EmployeeFunction[] = [];
                functionsSnapshot.forEach((doc) => {
                    fetchedFunctions.push({ id: doc.id, ...doc.data() } as EmployeeFunction);
                });
                setEmployeeFunctions(fetchedFunctions);

                const fetchedPlants: Plant[] = [];
                plantsSnapshot.forEach((doc) => {
                    fetchedPlants.push({ id: doc.id, ...doc.data() } as Plant);
                });
                setPlants(fetchedPlants);

            } catch (error) {
                console.error("Error fetching dependencies: ", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados de suporte.' });
            }
        };

        const fetchPlanningData = async (id: string) => {
            try {
                const docRef = doc(db, 'contractual-planning', id);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const data = { id: docSnap.id, ...docSnap.data() } as ContractualPlanning;
                    setEditingPlanning(data);
                    const plant = plants.find(p => p.name === data.plantId);
                    setPlanningData({
                        contractNumber: data.contractNumber,
                        function: data.function,
                        plannedQuantity: data.plannedQuantity,
                        plantId: plant?.id || '',
                    });
                    setPageTitle('Editar Efetivo Contratual');
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro de planejamento não encontrado.' });
                    router.push('/dashboard/employees/contractual-planning');
                }
            } catch (error) {
                console.error("Error fetching planning data: ", error);
            }
        };

        fetchDependencies().then(() => {
            if (planningId) {
                fetchPlanningData(planningId);
            }
        });
    }, [planningId, router, toast]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!planningData.contractNumber || !planningData.function || planningData.plannedQuantity <= 0 || !planningData.plantId) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos corretamente.' });
            return;
        }
        setIsSubmitting(true);
        try {
            const selectedPlant = plants.find(p => p.id === planningData.plantId);

            const dataToSave = {
                contractNumber: planningData.contractNumber,
                function: planningData.function,
                plannedQuantity: Number(planningData.plannedQuantity),
                plantId: selectedPlant?.name || '',
                plantName: selectedPlant?.name || '',
            };

            if (editingPlanning) {
                const docRef = doc(db, 'contractual-planning', editingPlanning.id);
                await setDoc(docRef, dataToSave, { merge: true });
                toast({ title: 'Sucesso', description: 'Planejamento atualizado com sucesso.' });
            } else {
                await addDoc(collection(db, 'contractual-planning'), dataToSave);
                toast({ title: 'Sucesso', description: 'Planejamento salvo com sucesso.' });
            }
            router.push('/dashboard/employees/contractual-planning');
        } catch (error) {
            console.error("Error saving contractual planning: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o planejamento.' });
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
                        Informe os dados para o planejamento do efetivo.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSave}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="contractNumber">Número do Contrato</Label>
                            <Input
                                id="contractNumber"
                                value={planningData.contractNumber}
                                onChange={(e) => setPlanningData({ ...planningData, contractNumber: e.target.value })}
                                placeholder="Ex: CT-12345"
                                required
                            />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="plant">Planta/Projeto</Label>
                            <Select
                                value={planningData.plantId}
                                onValueChange={(value) => setPlanningData({ ...planningData, plantId: value })}
                                required
                            >
                                <SelectTrigger id="plant">
                                    <SelectValue placeholder="Selecione uma planta ou projeto" />
                                </SelectTrigger>
                                <SelectContent>
                                    {plants.map((plant) => (
                                        <SelectItem key={plant.id} value={plant.id}>
                                            {plant.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="function">Função</Label>
                            <div className="flex items-center gap-2">
                                <Select
                                    value={planningData.function}
                                    onValueChange={(value) => setPlanningData({ ...planningData, function: value })}
                                    required
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione uma função" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {employeeFunctions.map((func) => (
                                            <SelectItem key={func.id} value={func.name}>
                                                {func.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button asChild variant="outline" size="icon">
                                    <Link href="/dashboard/settings">
                                        <Settings className="h-4 w-4" />
                                    </Link>
                                </Button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="plannedQuantity">Quantidade Prevista</Label>
                            <Input
                                id="plannedQuantity"
                                type="number"
                                value={planningData.plannedQuantity}
                                onChange={(e) => setPlanningData({ ...planningData, plannedQuantity: Number(e.target.value) })}
                                min="1"
                                required
                            />
                        </div>
                        <div className="flex justify-end gap-4">
                            <Button type="button" variant="outline" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar Planejamento'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
