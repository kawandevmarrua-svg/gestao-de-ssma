
'use client';

import React, { useState, useEffect } from 'react';
import {
  collection,
  getDocs,
  deleteDoc,
  doc,
  query,
  orderBy,
  where
} from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { useToast } from "@/hooks/use-toast";
import { useRouter } from 'next/navigation';
import { ArrowLeft, Edit, FilePlus, MoreHorizontal, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { onAuthStateChanged } from 'firebase/auth';

interface ContractualPlanning {
    id: string;
    contractNumber: string;
    function: string;
    plannedQuantity: number;
    plantId: string;
    plantName: string;
}

export default function ContractualPlanningPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [contractualPlanning, setContractualPlanning] = useState<ContractualPlanning[]>([]);
    const [loading, setLoading] = useState(true);
    const [isPlanningDeleteAlertOpen, setIsPlanningDeleteAlertOpen] = useState(false);
    const [deletingPlanning, setDeletingPlanning] = useState<ContractualPlanning | null>(null);
    const [userProfile, setUserProfile] = useState<string | null>(null);
    
    const [planningCurrentPage, setPlanningCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 5;

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                const userQuery = query(collection(db, "users"), where("email", "==", currentUser.email));
                const querySnapshot = await getDocs(userQuery);
                if (!querySnapshot.empty) {
                    setUserProfile(querySnapshot.docs[0].data().profile);
                }
            }
        });

        const fetchPlanning = async () => {
            setLoading(true);
            const plantId = localStorage.getItem('selectedPlantId');
            if (!plantId && userProfile !== 'Administrador') {
                setLoading(false);
                return;
            }
            try {
                let q;
                if (userProfile === 'Administrador') {
                    q = query(collection(db, 'contractual-planning'), orderBy('contractNumber'));
                } else {
                    q = query(collection(db, 'contractual-planning'), where('plantId', '==', plantId), orderBy('contractNumber'));
                }

                const planningSnapshot = await getDocs(q);
                const fetchedPlanning: ContractualPlanning[] = [];
                planningSnapshot.forEach((doc) => {
                    fetchedPlanning.push({ id: doc.id, ...doc.data() } as ContractualPlanning);
                });
                setContractualPlanning(fetchedPlanning);
            } catch (error) {
                console.error("Error fetching contractual planning: ", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados.' });
            } finally {
                setLoading(false);
            }
        };
        
        if (userProfile) {
            fetchPlanning();
        }

        return () => unsubscribe();
    }, [toast, userProfile]);

    const openPlanningDeleteAlert = (planning: ContractualPlanning) => {
        setDeletingPlanning(planning);
        setIsPlanningDeleteAlertOpen(true);
    };

    const handleDeletePlanning = async () => {
        if (deletingPlanning) {
          try {
            await deleteDoc(doc(db, 'contractual-planning', deletingPlanning.id));
            setContractualPlanning(contractualPlanning.filter(p => p.id !== deletingPlanning.id));
            toast({ title: 'Sucesso', description: 'Registro excluído.' });
          } catch (error) {
            console.error("Error deleting planning record: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível excluir o registro.' });
          } finally {
            setIsPlanningDeleteAlertOpen(false);
            setDeletingPlanning(null);
          }
        }
    };

    const paginatedPlanning = React.useMemo(() => {
        const startIndex = (planningCurrentPage - 1) * ITEMS_PER_PAGE;
        const endIndex = startIndex + ITEMS_PER_PAGE;
        return contractualPlanning.slice(startIndex, endIndex);
    }, [contractualPlanning, planningCurrentPage]);
      
    const totalPlanningPages = Math.ceil(contractualPlanning.length / ITEMS_PER_PAGE);

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Efetivo Contratual Previsto</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Gerencie o planejamento de efetivo por contrato e função.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle>Relação de Funções e Quantidades</CardTitle>
                        <CardDescription>Visualize, edite ou adicione novos planejamentos.</CardDescription>
                    </div>
                    <Button asChild variant="outline">
                        <Link href="/dashboard/employees/contractual-planning/form">
                            <FilePlus className="mr-2 h-4 w-4" />
                            Adicionar Planejamento
                        </Link>
                    </Button>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                        <TableRow>
                            <TableHead>Número do Contrato</TableHead>
                            <TableHead>Planta/Projeto</TableHead>
                            <TableHead>Função</TableHead>
                            <TableHead>Quantidade Prevista</TableHead>
                            <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                        </TableHeader>
                        <TableBody>
                        {loading ? (
                            <TableRow>
                            <TableCell colSpan={5} className="text-center">Carregando...</TableCell>
                            </TableRow>
                        ) : paginatedPlanning.length > 0 ? (
                            paginatedPlanning.map((plan) => (
                            <TableRow key={plan.id}>
                                <TableCell>{plan.contractNumber}</TableCell>
                                <TableCell>{plan.plantName}</TableCell>
                                <TableCell>{plan.function}</TableCell>
                                <TableCell>{plan.plannedQuantity}</TableCell>
                                <TableCell className="text-right">
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="icon">
                                            <MoreHorizontal className="h-4 w-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent>
                                        <DropdownMenuItem asChild>
                                            <Link href={`/dashboard/employees/contractual-planning/form?id=${plan.id}`}>
                                                <Edit className="mr-2 h-4 w-4" />
                                                Editar
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => openPlanningDeleteAlert(plan)} className="text-destructive">
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            Excluir
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                                </TableCell>
                            </TableRow>
                            ))
                        ) : (
                            <TableRow>
                            <TableCell colSpan={5} className="text-center">Nenhum planejamento cadastrado.</TableCell>
                            </TableRow>
                        )}
                        </TableBody>
                    </Table>
                </CardContent>
                {totalPlanningPages > 1 && (
                    <CardFooter className="flex justify-end items-center gap-4">
                    <span className="text-sm text-muted-foreground">
                        Página {planningCurrentPage} de {totalPlanningPages}
                    </span>
                    <Button
                        variant="outline"
                        onClick={() => setPlanningCurrentPage(prev => Math.max(prev - 1, 1))}
                        disabled={planningCurrentPage === 1}
                    >
                        Anterior
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => setPlanningCurrentPage(prev => Math.min(prev + 1, totalPlanningPages))}
                        disabled={planningCurrentPage === totalPlanningPages}
                    >
                        Próximo
                    </Button>
                    </CardFooter>
                )}
            </Card>

            <AlertDialog open={isPlanningDeleteAlertOpen} onOpenChange={setIsPlanningDeleteAlertOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                        <AlertDialogDescription>
                            Esta ação não pode ser desfeita. Você tem certeza que deseja excluir este registro de planejamento?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeletePlanning} className="bg-destructive hover:bg-destructive/90">
                            Excluir
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
