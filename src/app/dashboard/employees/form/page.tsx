
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  setDoc,
  doc,
  query,
  where,
  getDoc,
  orderBy,
} from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { compressImage } from '@/lib/utils';
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, PlusCircle, Settings, Trash2 } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';


interface EmergencyContact {
  name: string;
  phone: string;
}

interface Employee {
  id: string; // Firestore document ID
  photo: string;
  photoPath?: string;
  name: string;
  cpf: string;
  registration: string;
  func: string;
  status: 'Ativo' | 'Inativo';
  contractual: 'Sim' | 'Não';
  plantId?: string;
  managementName?: string;
  hiringDate?: string;
  terminationDate?: string;
  mobilizationDate?: string;
  demobilizationDate?: string;
  address?: string;
  busRoute?: string;
  contacts?: EmergencyContact[];
  history?: HistoryLog[];
}

interface HistoryLog {
  timestamp: string;
  user: string;
  action: string;
  details?: string;
}

interface EmployeeFunction {
  id: string;
  name: string;
}

interface Plant {
  id: string;
  name: string;
}

interface Management {
    id: string;
    name: string;
    plantId: string;
    plantName: string;
}

export default function EmployeeFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const employeeId = searchParams.get('id');
    const { toast } = useToast();

    const [allEmployees, setAllEmployees] = useState<Employee[]>([]);
    const [employeeFunctions, setEmployeeFunctions] = useState<EmployeeFunction[]>([]);
    const [plants, setPlants] = useState<Plant[]>([]);
    const [managements, setManagements] = useState<Management[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageTitle, setPageTitle] = useState('Adicionar Novo Funcionário');

    const [currentEmployeeData, setCurrentEmployeeData] = useState<Partial<Omit<Employee, 'id'>>>({
        name: '',
        registration: '',
        func: '',
        photo: '',
        cpf: '',
        plantId: '',
        managementName: '',
        contacts: [{ name: '', phone: '' }],
        status: 'Ativo',
        contractual: 'Sim',
    });
    const [photoFile, setPhotoFile] = useState<{ name: string; url: string } | null>(null);

    const addHistoryEntry = (employee: Employee, action: string, details?: string): HistoryLog[] => {
        const newEntry: HistoryLog = {
          timestamp: new Date().toISOString(),
          user: 'Usuário do Sistema', // Substituir pelo usuário real quando houver autenticação
          action,
        };

        if (details) {
          newEntry.details = details;
        }

        return [...(employee.history || []), newEntry];
    };

    const fetchEmployeeData = useCallback(async (id: string) => {
        try {
            const docRef = doc(db, 'employees', id);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const employee = { id: docSnap.id, ...docSnap.data() } as Employee;
                setCurrentEmployeeData({
                    name: employee.name,
                    registration: employee.registration,
                    func: employee.func,
                    photo: employee.photo,
                    photoPath: employee.photoPath,
                    cpf: employee.cpf,
                    plantId: employee.plantId || '',
                    managementName: employee.managementName || '',
                    hiringDate: employee.hiringDate || '',
                    terminationDate: employee.terminationDate || '',
                    mobilizationDate: employee.mobilizationDate || '',
                    demobilizationDate: employee.demobilizationDate || '',
                    address: employee.address || '',
                    busRoute: employee.busRoute || '',
                    contacts: employee.contacts && employee.contacts.length > 0 ? employee.contacts : [{ name: '', phone: '' }],
                    status: employee.status,
                    contractual: employee.contractual || 'Sim',
                });
                if (employee.photo) {
                    setPhotoFile({ name: "photo", url: employee.photo });
                }
                setPageTitle('Editar Funcionário');
            } else {
                toast({ variant: 'destructive', title: 'Erro', description: 'Funcionário não encontrado.' });
                router.push('/dashboard/employees');
            }
        } catch (error) {
            console.error("Error fetching employee data: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados do funcionário.' });
        }
    }, [router, toast]);

    useEffect(() => {
        const fetchDependencies = async () => {
            try {
                const [employeesSnapshot, functionsSnapshot, plantsSnapshot, managementsSnapshot] = await Promise.all([
                    getDocs(collection(db, 'employees')),
                    getDocs(query(collection(db, 'employee-functions'), orderBy('name'))),
                    getDocs(query(collection(db, 'plants'), orderBy('name'))),
                    getDocs(query(collection(db, 'managements'), orderBy('name')))
                ]);

                const fetchedEmployees: Employee[] = [];
                employeesSnapshot.forEach((doc) => {
                    fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
                });
                setAllEmployees(fetchedEmployees);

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

                const fetchedManagements: Management[] = [];
                managementsSnapshot.forEach((doc) => {
                    fetchedManagements.push({ id: doc.id, ...doc.data() } as Management);
                });
                setManagements(fetchedManagements);

                if (employeeId) {
                    await fetchEmployeeData(employeeId);
                } else {
                    const savedPlantId = localStorage.getItem('selectedPlantId');
                    if (savedPlantId) {
                        setCurrentEmployeeData(prev => ({...prev, plantId: savedPlantId}));
                    }
                }

            } catch (error) {
                console.error("Error fetching dependencies: ", error);
            }
        };

        fetchDependencies();
    }, [employeeId, fetchEmployeeData]);

    const filteredManagements = useMemo(() => {
        if (!currentEmployeeData.plantId) {
            return [];
        }
        return managements.filter(m => m.plantName === currentEmployeeData.plantId);
    }, [currentEmployeeData.plantId, managements]);


    const formatCPF = (value: string) => {
        const onlyNums = value.replace(/[^\d]/g, '');
        if (onlyNums.length <= 3) return onlyNums;
        if (onlyNums.length <= 6) return `${onlyNums.slice(0, 3)}.${onlyNums.slice(3)}`;
        if (onlyNums.length <= 9) return `${onlyNums.slice(0, 3)}.${onlyNums.slice(3, 6)}.${onlyNums.slice(6)}`;
        return `${onlyNums.slice(0, 3)}.${onlyNums.slice(3, 6)}.${onlyNums.slice(6, 9)}-${onlyNums.slice(9, 11)}`;
    };

    const handleCPFChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const formattedCPF = formatCPF(e.target.value);
        setCurrentEmployeeData({ ...currentEmployeeData, cpf: formattedCPF });
    };

    const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const compressedDataUrl = await compressImage(file);
            setPhotoFile({ name: file.name, url: compressedDataUrl });
        }
    };

    const handleContactChange = (index: number, field: keyof EmergencyContact, value: string) => {
        const newContacts = [...(currentEmployeeData.contacts || [])];
        newContacts[index] = { ...newContacts[index], [field]: value };
        setCurrentEmployeeData({ ...currentEmployeeData, contacts: newContacts });
    };

    const addContact = () => {
        const newContacts = [...(currentEmployeeData.contacts || []), { name: '', phone: '' }];
        setCurrentEmployeeData({ ...currentEmployeeData, contacts: newContacts });
    };

    const removeContact = (index: number) => {
        const newContacts = [...(currentEmployeeData.contacts || [])];
        newContacts.splice(index, 1);
        setCurrentEmployeeData({ ...currentEmployeeData, contacts: newContacts });
    };

    const handleSaveEmployee = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!currentEmployeeData.name || !currentEmployeeData.registration || !currentEmployeeData.func || !currentEmployeeData.cpf || !currentEmployeeData.plantId) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos obrigatórios, incluindo Planta/Projeto.' });
            return;
        }

        if (currentEmployeeData.status === 'Inativo' && !currentEmployeeData.terminationDate) {
            toast({ variant: 'destructive', title: 'Erro', description: 'A Data de demissão é obrigatória para funcionários com status "Inativo".' });
            return;
        }

        const isDuplicateCpf = allEmployees.some(emp => emp.cpf === currentEmployeeData.cpf && emp.id !== employeeId);
        if (isDuplicateCpf) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Este CPF já está cadastrado.' });
            return;
        }

        const isDuplicateRegistration = allEmployees.some(emp => emp.registration === currentEmployeeData.registration && emp.id !== employeeId);
        if (isDuplicateRegistration) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Esta matrícula já está cadastrada.' });
            return;
        }

        setIsSubmitting(true);
        try {
            let photoData: { url: string | null, path: string | null } = {
                url: currentEmployeeData.photo || 'https://placehold.co/40x40.png',
                path: currentEmployeeData.photoPath || null,
            };

            const isNewUpload = photoFile && photoFile.url !== currentEmployeeData.photo;

            if (isNewUpload) {
                if (currentEmployeeData.photoPath) {
                    await deleteObject(ref(storage, currentEmployeeData.photoPath));
                }
                const filePath = `employee-photos/${Date.now()}-${photoFile.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, photoFile.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                photoData = { url: downloadURL, path: filePath };
            }

            const employeeDataToSave = {
                name: currentEmployeeData.name!,
                registration: currentEmployeeData.registration!,
                func: currentEmployeeData.func!,
                cpf: currentEmployeeData.cpf!,
                photo: photoData.url,
                photoPath: photoData.path,
                plantId: currentEmployeeData.plantId,
                managementName: currentEmployeeData.managementName || '',
                hiringDate: currentEmployeeData.hiringDate || '',
                terminationDate: currentEmployeeData.terminationDate || '',
                mobilizationDate: currentEmployeeData.mobilizationDate || '',
                demobilizationDate: currentEmployeeData.demobilizationDate || '',
                address: currentEmployeeData.address || '',
                busRoute: currentEmployeeData.busRoute || '',
                contacts: currentEmployeeData.contacts?.filter(c => c.name && c.phone) || [],
                status: currentEmployeeData.status || 'Ativo',
                contractual: currentEmployeeData.contractual || 'Sim',
            };

            if (employeeId) {
                const existingEmployee = allEmployees.find(e => e.id === employeeId)!;
                const updatedEmployeeData = {
                    ...employeeDataToSave,
                    history: addHistoryEntry(existingEmployee, 'Funcionário Editado'),
                };
                const employeeDocRef = doc(db, 'employees', employeeId);
                await setDoc(employeeDocRef, updatedEmployeeData, { merge: true });
                toast({ title: 'Sucesso', description: 'Funcionário atualizado com sucesso.' });
            } else {
                const newEmployeeData = {
                    ...employeeDataToSave,
                    history: [{
                        timestamp: new Date().toISOString(),
                        user: 'Usuário do Sistema',
                        action: 'Funcionário Criado',
                    }]
                };
                await addDoc(collection(db, 'employees'), newEmployeeData);
                toast({ title: 'Sucesso', description: 'Funcionário adicionado com sucesso.' });
            }
            router.push('/dashboard/employees');
        } catch (error) {
            console.error("Error saving employee: ", error);
            toast({ variant: 'destructive', title: 'Erro ao Salvar', description: 'Ocorreu um problema ao salvar o funcionário.' });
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
                        Preencha as informações do funcionário.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveEmployee}>
                <Card>
                    <CardHeader>
                        <CardTitle>Dados Pessoais</CardTitle>
                        <CardDescription>Informações básicas de identificação do funcionário.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        <div className="flex flex-col items-center gap-4">
                            <Avatar className="h-24 w-24">
                                {photoFile ? <AvatarImage src={photoFile.url} /> : <AvatarFallback>?</AvatarFallback>}
                            </Avatar>
                             <Input id="photo" type="file" accept="image/*" onChange={handlePhotoChange} className="max-w-xs" />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="name">Nome Completo</Label>
                                <Input id="name" value={currentEmployeeData.name || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, name: e.target.value })} required />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="cpf">CPF</Label>
                                <Input id="cpf" value={currentEmployeeData.cpf || ''} onChange={handleCPFChange} placeholder="000.000.000-00" maxLength={14} required />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="registration">Matrícula</Label>
                                <Input id="registration" value={currentEmployeeData.registration || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, registration: e.target.value })} required />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="func">Função</Label>
                                <div className="flex items-center gap-2">
                                    <Select
                                        value={currentEmployeeData.func || ''}
                                        onValueChange={(value) => setCurrentEmployeeData({ ...currentEmployeeData, func: value })}
                                        required
                                    >
                                        <SelectTrigger className="flex-1">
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
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="address">Endereço</Label>
                            <Input id="address" value={currentEmployeeData.address || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, address: e.target.value })} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="busRoute">Rota (ônibus)</Label>
                            <Input id="busRoute" value={currentEmployeeData.busRoute || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, busRoute: e.target.value })} />
                        </div>
                    </CardContent>
                </Card>

                <Card className="mt-8">
                    <CardHeader>
                        <CardTitle>Projeto/Planta</CardTitle>
                        <CardDescription>Vincule o funcionário a um projeto ou planta e sua respectiva gerência.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="plant">Planta/Projeto</Label>
                            <Select
                                value={currentEmployeeData.plantId || ''}
                                onValueChange={(value) => {
                                  const finalValue = value === '__none__' ? '' : value;
                                  setCurrentEmployeeData({ ...currentEmployeeData, plantId: finalValue, managementName: '' }) // Reset management on plant change
                                }}
                                required
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Selecione uma planta ou projeto" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__none__">Nenhuma</SelectItem>
                                    {plants.map((plant) => (
                                        <SelectItem key={plant.id} value={plant.name}>
                                            {plant.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="management">Nome da Gerência</Label>
                            <Select
                                value={currentEmployeeData.managementName || ''}
                                onValueChange={(value) => setCurrentEmployeeData({ ...currentEmployeeData, managementName: value })}
                                disabled={!currentEmployeeData.plantId}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder={currentEmployeeData.plantId ? "Selecione uma gerência" : "Selecione uma planta primeiro"} />
                                </SelectTrigger>
                                <SelectContent>
                                    {filteredManagements.map((management) => (
                                        <SelectItem key={management.id} value={management.name}>
                                            {management.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </CardContent>
                </Card>

                <Card className="mt-8">
                    <CardHeader>
                        <CardTitle>Datas Contratuais</CardTitle>
                        <CardDescription>Datas importantes relacionadas ao contrato de trabalho.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="hiringDate">Contratação</Label>
                            <Input id="hiringDate" type="date" value={currentEmployeeData.hiringDate || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, hiringDate: e.target.value })} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="terminationDate">Demissão</Label>
                            <Input
                                id="terminationDate"
                                type="date"
                                value={currentEmployeeData.terminationDate || ''}
                                onChange={(e) => {
                                    const newDate = e.target.value;
                                    setCurrentEmployeeData(prev => ({
                                        ...prev,
                                        terminationDate: newDate,
                                        status: newDate ? 'Inativo' : 'Ativo'
                                    }));
                                }}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="mobilizationDate">Mobilização</Label>
                            <Input id="mobilizationDate" type="date" value={currentEmployeeData.mobilizationDate || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, mobilizationDate: e.target.value })} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="demobilizationDate">Desmobilização</Label>
                            <Input id="demobilizationDate" type="date" value={currentEmployeeData.demobilizationDate || ''} onChange={(e) => setCurrentEmployeeData({ ...currentEmployeeData, demobilizationDate: e.target.value })} />
                        </div>
                    </CardContent>
                </Card>

                <Card className="mt-8">
                    <CardHeader>
                        <div className="flex justify-between items-center">
                            <div>
                                <CardTitle>Contatos de Emergência</CardTitle>
                                <CardDescription>Pessoas para contatar em caso de emergência.</CardDescription>
                            </div>
                            <Button type="button" size="sm" onClick={addContact}><PlusCircle className="mr-2 h-4 w-4" />Adicionar</Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {currentEmployeeData.contacts?.map((contact, index) => (
                            <div key={index} className="flex gap-2 items-end">
                                <div className="flex-1 space-y-2">
                                    <Label htmlFor={`contact-name-${index}`}>Nome</Label>
                                    <Input id={`contact-name-${index}`} value={contact.name} onChange={(e) => handleContactChange(index, 'name', e.target.value)} />
                                </div>
                                <div className="flex-1 space-y-2">
                                    <Label htmlFor={`contact-phone-${index}`}>Telefone</Label>
                                    <Input id={`contact-phone-${index}`} value={contact.phone} onChange={(e) => handleContactChange(index, 'phone', e.target.value)} />
                                </div>
                                <Button type="button" variant="destructive" size="icon" onClick={() => removeContact(index)} disabled={(currentEmployeeData.contacts?.length ?? 0) <= 1}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        ))}
                    </CardContent>
                </Card>

                <Card className="mt-8">
                    <CardHeader>
                        <CardTitle>Informações Adicionais</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label>Contratual</Label>
                             <RadioGroup
                                value={currentEmployeeData.contractual}
                                onValueChange={(value: 'Sim' | 'Não') => setCurrentEmployeeData({ ...currentEmployeeData, contractual: value })}
                                className="flex items-center gap-4 pt-2"
                            >
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value="Sim" id="contractual-yes" />
                                    <Label htmlFor="contractual-yes">Sim</Label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value="Não" id="contractual-no" />
                                    <Label htmlFor="contractual-no">Não</Label>
                                </div>
                            </RadioGroup>
                        </div>
                        <div className="space-y-2">
                            <Label>Status</Label>
                            <RadioGroup value={currentEmployeeData.status || 'Ativo'} disabled className="flex items-center gap-4 pt-2">
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value="Ativo" id="status-active" />
                                    <Label htmlFor="status-active">Ativo</Label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value="Inativo" id="status-inactive" />
                                    <Label htmlFor="status-inactive">Inativo</Label>
                                </div>
                            </RadioGroup>
                        </div>
                    </CardContent>
                </Card>

                <div className="mt-8 flex justify-end gap-4">
                    <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? 'Salvando...' : 'Salvar Funcionário'}
                    </Button>
                </div>
            </form>
        </div>
    );
}
