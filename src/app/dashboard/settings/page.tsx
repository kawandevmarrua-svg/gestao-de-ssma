
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  setDoc,
  doc,
  deleteDoc,
  query,
  orderBy,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { PlusCircle, Edit, Trash2 } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';

interface EmployeeFunction {
  id: string;
  name: string;
}

interface Training {
  id: string;
  name: string;
}

interface Management {
    id: string;
    name: string;
    plantId: string;
    plantName: string;
}

interface Plant {
  id: string;
  name: string;
}

const ITEMS_PER_PAGE = 10;

export default function SettingsPage() {
  const [functions, setFunctions] = useState<EmployeeFunction[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [managements, setManagements] = useState<Management[]>([]);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [loading, setLoading] = useState({ functions: true, trainings: true, managements: true });
  
  const [isFunctionFormOpen, setIsFunctionFormOpen] = useState(false);
  const [isTrainingFormOpen, setIsTrainingFormOpen] = useState(false);
  const [isManagementFormOpen, setIsManagementFormOpen] = useState(false);
  const [isFunctionDeleteAlertOpen, setIsFunctionDeleteAlertOpen] = useState(false);
  const [isTrainingDeleteAlertOpen, setIsTrainingDeleteAlertOpen] = useState(false);
  const [isManagementDeleteAlertOpen, setIsManagementDeleteAlertOpen] = useState(false);

  const [editingFunction, setEditingFunction] = useState<EmployeeFunction | null>(null);
  const [deletingFunction, setDeletingFunction] = useState<EmployeeFunction | null>(null);
  const [currentFunctionName, setCurrentFunctionName] = useState('');
  
  const [editingTraining, setEditingTraining] = useState<Training | null>(null);
  const [deletingTraining, setDeletingTraining] = useState<Training | null>(null);
  const [currentTrainingName, setCurrentTrainingName] = useState('');

  const [editingManagement, setEditingManagement] = useState<Management | null>(null);
  const [deletingManagement, setDeletingManagement] = useState<Management | null>(null);
  const [currentManagementData, setCurrentManagementData] = useState({ name: '', plantId: '' });

  const [functionsCurrentPage, setFunctionsCurrentPage] = useState(1);
  const [trainingsCurrentPage, setTrainingsCurrentPage] = useState(1);
  const [managementsCurrentPage, setManagementsCurrentPage] = useState(1);


  useEffect(() => {
    const fetchFunctions = async () => {
      try {
        const q = query(collection(db, 'employee-functions'), orderBy('name'));
        const querySnapshot = await getDocs(q);
        const fetchedFunctions: EmployeeFunction[] = [];
        querySnapshot.forEach((doc) => {
          fetchedFunctions.push({ id: doc.id, ...doc.data() } as EmployeeFunction);
        });
        setFunctions(fetchedFunctions);
      } catch (error) {
        console.error('Error fetching functions: ', error);
      } finally {
        setLoading(prev => ({ ...prev, functions: false }));
      }
    };
    
    const fetchTrainings = async () => {
      try {
        const q = query(collection(db, 'trainings'), orderBy('name'));
        const querySnapshot = await getDocs(q);
        const fetchedTrainings: Training[] = [];
        querySnapshot.forEach((doc) => {
          fetchedTrainings.push({ id: doc.id, ...doc.data() } as Training);
        });
        setTrainings(fetchedTrainings);
      } catch (error) {
        console.error('Error fetching trainings: ', error);
      } finally {
        setLoading(prev => ({ ...prev, trainings: false }));
      }
    };
    
    const fetchManagements = async () => {
      try {
        const q = query(collection(db, 'managements'), orderBy('name'));
        const querySnapshot = await getDocs(q);
        const fetchedManagements: Management[] = [];
        querySnapshot.forEach((doc) => {
          fetchedManagements.push({ id: doc.id, ...doc.data() } as Management);
        });
        setManagements(fetchedManagements);
      } catch (error) {
        console.error('Error fetching managements: ', error);
      } finally {
        setLoading(prev => ({ ...prev, managements: false }));
      }
    };
    
    const fetchPlants = async () => {
        try {
            const q = query(collection(db, 'plants'), orderBy('name'));
            const querySnapshot = await getDocs(q);
            const fetchedPlants: Plant[] = [];
            querySnapshot.forEach(doc => {
                fetchedPlants.push({ id: doc.id, ...doc.data() } as Plant);
            });
            setPlants(fetchedPlants);
        } catch (error) {
            console.error('Error fetching plants:', error);
        }
    };

    fetchFunctions();
    fetchTrainings();
    fetchManagements();
    fetchPlants();
  }, []);
  
  const paginatedFunctions = useMemo(() => {
    const startIndex = (functionsCurrentPage - 1) * ITEMS_PER_PAGE;
    return functions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [functions, functionsCurrentPage]);
  const totalFunctionsPages = Math.ceil(functions.length / ITEMS_PER_PAGE);
  
  const paginatedTrainings = useMemo(() => {
    const startIndex = (trainingsCurrentPage - 1) * ITEMS_PER_PAGE;
    return trainings.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [trainings, trainingsCurrentPage]);
  const totalTrainingsPages = Math.ceil(trainings.length / ITEMS_PER_PAGE);
  
  const paginatedManagements = useMemo(() => {
    const startIndex = (managementsCurrentPage - 1) * ITEMS_PER_PAGE;
    return managements.slice(startIndex, startIndex + ITEMS_PER_PAGE);
    }, [managements, managementsCurrentPage]);
  const totalManagementsPages = Math.ceil(managements.length / ITEMS_PER_PAGE);

  const openFunctionAddDialog = () => {
    setEditingFunction(null);
    setCurrentFunctionName('');
    setIsFunctionFormOpen(true);
  };

  const openFunctionEditDialog = (func: EmployeeFunction) => {
    setEditingFunction(func);
    setCurrentFunctionName(func.name);
    setIsFunctionFormOpen(true);
  };

  const openFunctionDeleteAlert = (func: EmployeeFunction) => {
    setDeletingFunction(func);
    setIsFunctionDeleteAlertOpen(true);
  };
  
  const openTrainingAddDialog = () => {
    setEditingTraining(null);
    setCurrentTrainingName('');
    setIsTrainingFormOpen(true);
  };
  
  const openTrainingEditDialog = (training: Training) => {
    setEditingTraining(training);
    setCurrentTrainingName(training.name);
    setIsTrainingFormOpen(true);
  };

  const openTrainingDeleteAlert = (training: Training) => {
    setDeletingTraining(training);
    setIsTrainingDeleteAlertOpen(true);
  };
  
  const openManagementAddDialog = () => {
    setEditingManagement(null);
    setCurrentManagementData({ name: '', plantId: '' });
    setIsManagementFormOpen(true);
  };
  
  const openManagementEditDialog = (management: Management) => {
    setEditingManagement(management);
    setCurrentManagementData({ name: management.name, plantId: management.plantId });
    setIsManagementFormOpen(true);
  };

  const openManagementDeleteAlert = (management: Management) => {
    setDeletingManagement(management);
    setIsManagementDeleteAlertOpen(true);
  };

  const handleSaveFunction = async () => {
    if (!currentFunctionName.trim()) return;
    try {
      if (editingFunction) {
        const funcDocRef = doc(db, 'employee-functions', editingFunction.id);
        await setDoc(funcDocRef, { name: currentFunctionName }, { merge: true });
        setFunctions(
          functions
            .map((f) =>
              f.id === editingFunction.id
                ? { ...f, name: currentFunctionName }
                : f
            )
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      } else {
        const docRef = await addDoc(collection(db, 'employee-functions'), {
          name: currentFunctionName,
        });
        setFunctions(
          [...functions, { id: docRef.id, name: currentFunctionName }].sort((a,b) => a.name.localeCompare(b.name))
        );
      }
    } catch (error) {
      console.error('Error saving function: ', error);
    }
    setIsFunctionFormOpen(false);
  };

  const handleDeleteFunction = async () => {
    if (deletingFunction) {
      try {
        await deleteDoc(doc(db, 'employee-functions', deletingFunction.id));
        setFunctions(functions.filter((f) => f.id !== deletingFunction.id));
      } catch (error) {
        console.error('Error deleting function: ', error);
      } finally {
        setIsFunctionDeleteAlertOpen(false);
      }
    }
  };
  
  const handleSaveTraining = async () => {
    if (!currentTrainingName.trim()) return;
    try {
      if (editingTraining) {
        const trainingDocRef = doc(db, 'trainings', editingTraining.id);
        await setDoc(trainingDocRef, { name: currentTrainingName }, { merge: true });
        setTrainings(
          trainings.map(t => t.id === editingTraining.id ? { ...t, name: currentTrainingName } : t).sort((a, b) => a.name.localeCompare(b.name))
        );
      } else {
        const docRef = await addDoc(collection(db, 'trainings'), { name: currentTrainingName });
        setTrainings([...trainings, { id: docRef.id, name: currentTrainingName }].sort((a,b) => a.name.localeCompare(b.name)));
      }
    } catch (error) {
      console.error('Error saving training: ', error);
    }
    setIsTrainingFormOpen(false);
  };

  const handleDeleteTraining = async () => {
    if (deletingTraining) {
      try {
        await deleteDoc(doc(db, 'trainings', deletingTraining.id));
        setTrainings(trainings.filter(t => t.id !== deletingTraining.id));
      } catch (error) {
        console.error('Error deleting training: ', error);
      } finally {
        setIsTrainingDeleteAlertOpen(false);
      }
    }
  };

  const handleSaveManagement = async () => {
    const { name, plantId } = currentManagementData;
    if (!name.trim() || !plantId) {
        alert("Nome da Gerência e Planta são obrigatórios.");
        return;
    };
    const plant = plants.find(p => p.id === plantId);
    if (!plant) {
        alert("Planta selecionada é inválida.");
        return;
    }

    try {
      const dataToSave = { name, plantId: plant.id, plantName: plant.name };
      if (editingManagement) {
        const managementDocRef = doc(db, 'managements', editingManagement.id);
        await setDoc(managementDocRef, dataToSave, { merge: true });
        setManagements(
          managements.map(m => m.id === editingManagement.id ? { ...m, ...dataToSave } : m).sort((a, b) => a.name.localeCompare(b.name))
        );
      } else {
        const docRef = await addDoc(collection(db, 'managements'), dataToSave);
        setManagements([...managements, { id: docRef.id, ...dataToSave }].sort((a,b) => a.name.localeCompare(b.name)));
      }
    } catch (error) {
      console.error('Error saving management: ', error);
    }
    setIsManagementFormOpen(false);
  };
  
  const handleDeleteManagement = async () => {
    if (deletingManagement) {
      try {
        await deleteDoc(doc(db, 'managements', deletingManagement.id));
        setManagements(managements.filter(m => m.id !== deletingManagement.id));
      } catch (error) {
        console.error('Error deleting management: ', error);
      } finally {
        setIsManagementDeleteAlertOpen(false);
      }
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
          Configurações
        </h1>
        <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
          Gerencie as configurações gerais do sistema.
        </p>
      </header>

      <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-8 items-start">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Gerenciar Funções</CardTitle>
                <CardDescription>
                  Adicione, edite ou remova as funções dos funcionários.
                </CardDescription>
              </div>
              <div className="flex justify-end">
                <Button onClick={openFunctionAddDialog}>
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Adicionar Função
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome da Função</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading.functions ? (
                    <TableRow>
                      <TableCell colSpan={2} className="text-center">
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginatedFunctions.length > 0 ? (
                    paginatedFunctions.map((func) => (
                      <TableRow key={func.id}>
                        <TableCell className="font-medium">{func.name}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openFunctionEditDialog(func)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openFunctionDeleteAlert(func)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                        <TableCell colSpan={2} className="text-center">Nenhuma função cadastrada.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
             {totalFunctionsPages > 1 && (
                <CardFooter className="flex justify-end items-center gap-4">
                  <span className="text-sm text-muted-foreground">
                    Página {functionsCurrentPage} de {totalFunctionsPages}
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => setFunctionsCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={functionsCurrentPage === 1}
                  >
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setFunctionsCurrentPage(prev => Math.min(prev + 1, totalFunctionsPages))}
                    disabled={functionsCurrentPage === totalFunctionsPages}
                  >
                    Próximo
                  </Button>
                </CardFooter>
            )}
          </Card>
          
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Gerenciar Treinamentos</CardTitle>
                <CardDescription>
                  Adicione, edite ou remova os tipos de treinamentos.
                </CardDescription>
              </div>
              <div className="flex justify-end">
                <Button onClick={openTrainingAddDialog}>
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Adicionar Treinamento
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome do Treinamento</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading.trainings ? (
                    <TableRow>
                      <TableCell colSpan={2} className="text-center">
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginatedTrainings.length > 0 ? (
                    paginatedTrainings.map((training) => (
                      <TableRow key={training.id}>
                        <TableCell className="font-medium">{training.name}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openTrainingEditDialog(training)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openTrainingDeleteAlert(training)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                        <TableCell colSpan={2} className="text-center">Nenhum treinamento cadastrado.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
             {totalTrainingsPages > 1 && (
                <CardFooter className="flex justify-end items-center gap-4">
                  <span className="text-sm text-muted-foreground">
                    Página {trainingsCurrentPage} de {totalTrainingsPages}
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => setTrainingsCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={trainingsCurrentPage === 1}
                  >
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setTrainingsCurrentPage(prev => Math.min(prev + 1, totalTrainingsPages))}
                    disabled={trainingsCurrentPage === totalTrainingsPages}
                  >
                    Próximo
                  </Button>
                </CardFooter>
            )}
          </Card>
          
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Gerenciar Gerências Atendidas</CardTitle>
                <CardDescription>
                  Adicione, edite ou remova as gerências atendidas.
                </CardDescription>
              </div>
              <div className="flex justify-end">
                <Button onClick={openManagementAddDialog}>
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Adicionar Gerência
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome da Gerência</TableHead>
                    <TableHead>Planta/Projeto</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading.managements ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center">
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginatedManagements.length > 0 ? (
                    paginatedManagements.map((management) => (
                      <TableRow key={management.id}>
                        <TableCell className="font-medium">{management.name}</TableCell>
                        <TableCell>{management.plantName}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openManagementEditDialog(management)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openManagementDeleteAlert(management)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center">Nenhuma gerência cadastrada.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
            {totalManagementsPages > 1 && (
                <CardFooter className="flex justify-end items-center gap-4">
                    <span className="text-sm text-muted-foreground">
                        Página {managementsCurrentPage} de {totalManagementsPages}
                    </span>
                    <Button
                        variant="outline"
                        onClick={() => setManagementsCurrentPage(prev => Math.max(prev - 1, 1))}
                        disabled={managementsCurrentPage === 1}
                    >
                        Anterior
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => setManagementsCurrentPage(prev => Math.min(prev + 1, totalManagementsPages))}
                        disabled={managementsCurrentPage === totalManagementsPages}
                    >
                        Próximo
                    </Button>
                </CardFooter>
            )}
          </Card>
      </div>

      <Dialog open={isFunctionFormOpen} onOpenChange={setIsFunctionFormOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {editingFunction ? 'Editar Função' : 'Adicionar Nova Função'}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="name" className="text-right">
                Nome
              </Label>
              <Input
                id="name"
                value={currentFunctionName}
                onChange={(e) => setCurrentFunctionName(e.target.value)}
                className="col-span-3"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsFunctionFormOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" onClick={handleSaveFunction}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Dialog open={isTrainingFormOpen} onOpenChange={setIsTrainingFormOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {editingTraining ? 'Editar Treinamento' : 'Adicionar Novo Treinamento'}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="training-name" className="text-right">
                Nome
              </Label>
              <Input
                id="training-name"
                value={currentTrainingName}
                onChange={(e) => setCurrentTrainingName(e.target.value)}
                className="col-span-3"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsTrainingFormOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" onClick={handleSaveTraining}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isManagementFormOpen} onOpenChange={setIsManagementFormOpen}>
        <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
                <DialogTitle>
                    {editingManagement ? 'Editar Gerência' : 'Adicionar Nova Gerência'}
                </DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4">
                <div className="space-y-2">
                    <Label htmlFor="management-plant">Planta/Projeto</Label>
                    <Select
                        value={currentManagementData.plantId}
                        onValueChange={(value) => setCurrentManagementData(prev => ({...prev, plantId: value}))}
                    >
                        <SelectTrigger id="management-plant">
                            <SelectValue placeholder="Selecione a planta" />
                        </SelectTrigger>
                        <SelectContent>
                            {plants.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="management-name">
                        Nome da Gerência
                    </Label>
                    <Input
                        id="management-name"
                        value={currentManagementData.name}
                        onChange={(e) => setCurrentManagementData(prev => ({...prev, name: e.target.value}))}
                    />
                </div>
            </div>
            <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setIsManagementFormOpen(false)}>
                    Cancelar
                </Button>
                <Button type="submit" onClick={handleSaveManagement}>
                    Salvar
                </Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isFunctionDeleteAlertOpen} onOpenChange={setIsFunctionDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Essa ação não pode ser desfeita. Isso excluirá permanentemente a
              função "{deletingFunction?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteFunction}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      <AlertDialog open={isTrainingDeleteAlertOpen} onOpenChange={setIsTrainingDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Essa ação não pode ser desfeita. Isso excluirá permanentemente o
              treinamento "{deletingTraining?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTraining}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

       <AlertDialog open={isManagementDeleteAlertOpen} onOpenChange={setIsManagementDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Essa ação não pode ser desfeita. Isso excluirá permanentemente a gerência "{deletingManagement?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteManagement}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
