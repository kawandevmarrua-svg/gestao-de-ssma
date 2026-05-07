
'use client';

import React, { useState, useEffect } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  query,
  orderBy,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from "@/hooks/use-toast";
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface Plant {
  name: string;
  city: string;
  state: string;
  responsibleName: string;
}

interface PlantWithId extends Plant {
    id: string;
}

export default function PlantFormPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [plants, setPlants] = useState<PlantWithId[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [formData, setFormData] = useState({
        name: '',
        city: '',
        state: '',
        responsibleName: '',
    });

    const fetchPlants = async () => {
        try {
            const plantsSnapshot = await getDocs(query(collection(db, 'plants'), orderBy('name')));
            const fetchedPlants: PlantWithId[] = [];
            plantsSnapshot.forEach((doc) => {
                fetchedPlants.push({ id: doc.id, ...doc.data() } as PlantWithId);
            });
            setPlants(fetchedPlants);
        } catch (error) {
            console.error("Error fetching plants: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar as plantas/projetos.' });
        }
    };

    useEffect(() => {
        fetchPlants();
    }, [toast]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        const { name, city, state, responsibleName } = formData;
        if (!name || !city || !state || !responsibleName) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos.' });
            return;
        }

        setIsSubmitting(true);
        try {
            const plantData: Plant = {
                name,
                city,
                state,
                responsibleName,
            };

            await addDoc(collection(db, 'plants'), plantData);
            toast({ title: 'Sucesso', description: 'Planta/Projeto salvo com sucesso.' });
            setFormData({ name: '', city: '', state: '', responsibleName: '' }); // Reset form
            fetchPlants(); // Refresh the list
        } catch (error) {
            console.error("Error saving plant: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar.' });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" asChild>
                    <Link href="/dashboard/users">
                        <ArrowLeft className="h-4 w-4" />
                    </Link>
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Cadastro de Planta/Projeto</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Preencha os campos para cadastrar uma nova planta ou projeto.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSave}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="name">Nome do Projeto</Label>
                            <Input
                                id="name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                placeholder="Ex: Usina Hidrelétrica de Belo Monte"
                                required
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="city">Cidade</Label>
                                <Input
                                    id="city"
                                    value={formData.city}
                                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                    placeholder="Ex: Altamira"
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="state">Estado</Label>
                                <Input
                                    id="state"
                                    value={formData.state}
                                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                                    placeholder="Ex: PA"
                                    required
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="responsible">Responsável</Label>
                            <Input
                                id="responsible"
                                value={formData.responsibleName}
                                onChange={(e) => setFormData({ ...formData, responsibleName: e.target.value })}
                                placeholder="Digite o nome do responsável"
                                required
                            />
                        </div>
                        <div className="flex justify-end gap-4">
                            <Button type="button" variant="outline" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>

            <Card className="mt-8">
                <CardHeader>
                    <CardTitle>Registros Cadastrados</CardTitle>
                    <CardDescription>Lista de todas as plantas e projetos salvos no sistema.</CardDescription>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Nome do Projeto</TableHead>
                                <TableHead>Cidade</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Responsável</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {plants.length > 0 ? (
                                plants.map(plant => (
                                    <TableRow key={plant.id}>
                                        <TableCell className="font-medium">{plant.name}</TableCell>
                                        <TableCell>{plant.city}</TableCell>
                                        <TableCell>{plant.state}</TableCell>
                                        <TableCell>{plant.responsibleName}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={4} className="text-center">Nenhum registro encontrado.</TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
