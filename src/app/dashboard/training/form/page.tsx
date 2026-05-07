
'use client';

import React, { useState, useEffect } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  doc,
  setDoc,
  query,
  orderBy,
  getDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { compressImage } from '@/lib/utils';
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, PlusCircle, Settings, Trash2, Upload, Calendar as CalendarIcon, X } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';


interface Employee {
  id: string;
  name: string;
  func: string;
}

interface Training {
  id: string;
  name: string;
}

type TrainingStatus = 'Apto' | 'Inapto';
type TrainingCategory = 'Saúde' | 'Segurança' | 'Meio Ambiente';

interface TrainingRecord {
  id: string;
  plantId: string;
  plantName: string;
  employeeId: string;
  trainingId: string;
  category: TrainingCategory;
  realizationDate: string;
  expirationDate: string;
  status: TrainingStatus;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentPath: string | null;
}

// Represents an attachment that is being staged for upload or is already uploaded.
interface AttachmentState {
    name: string;
    url: string; // Can be a data URI for new files or a storage URL for existing ones
    path?: string; // Path in Firebase Storage
}

export default function TrainingFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const recordId = searchParams.get('id');
    const { toast } = useToast();

    const [trainings, setTrainings] = useState<Training[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageTitle, setPageTitle] = useState('Registrar Novo Treinamento');
    const [attachment, setAttachment] = useState<AttachmentState | null>(null);
    const [editingRecord, setEditingRecord] = useState<TrainingRecord | null>(null);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    
    const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
    const [employeeSearchTerm, setEmployeeSearchTerm] = useState('');

    const [formData, setFormData] = useState({
      trainingId: '',
      category: '' as TrainingCategory | '',
      realizationDate: undefined as Date | undefined,
      expirationDate: undefined as Date | undefined,
      status: 'Apto' as TrainingStatus,
    });
    
    const filteredEmployees = employees.filter(employee =>
        employee.name.toLowerCase().includes(employeeSearchTerm.toLowerCase())
    );

    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);

        const fetchDependencies = async () => {
            if (!selectedPlantId) {
              toast({ variant: 'destructive', title: 'Erro', description: 'Nenhuma planta selecionada.' });
              return;
            }
            try {
                const [trainingsSnapshot, employeesSnapshot] = await Promise.all([
                    getDocs(query(collection(db, 'trainings'), orderBy('name'))),
                    getDocs(query(collection(db, 'employees'), where('plantId', '==', selectedPlantId), where('status', '==', 'Ativo'), orderBy('name')))
                ]);

                const fetchedTrainings: Training[] = [];
                trainingsSnapshot.forEach(doc => fetchedTrainings.push({ id: doc.id, ...doc.data() } as Training));
                setTrainings(fetchedTrainings);

                const fetchedEmployees: Employee[] = [];
                employeesSnapshot.forEach(doc => fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee));
                setEmployees(fetchedEmployees);

                if (recordId) {
                    setPageTitle('Editar Registro de Treinamento');
                    const recordDocRef = doc(db, 'training-records', recordId);
                    const recordSnap = await getDoc(recordDocRef);
                    if (recordSnap.exists()) {
                        const record = { id: recordSnap.id, ...recordSnap.data() } as TrainingRecord;
                        setEditingRecord(record);
                        setSelectedEmployees(new Set([record.employeeId]));
                        setFormData({
                            trainingId: record.trainingId,
                            category: record.category,
                            realizationDate: parseISO(record.realizationDate),
                            expirationDate: parseISO(record.expirationDate),
                            status: record.status,
                        });
                        if (record.attachmentUrl && record.attachmentName) {
                            setAttachment({ name: record.attachmentName, url: record.attachmentUrl, path: record.attachmentPath || undefined });
                        }
                    } else {
                        toast({ variant: 'destructive', title: 'Erro', description: 'Registro não encontrado.' });
                        router.push('/dashboard/training');
                    }
                }
            } catch (error) {
                console.error("Error fetching dependencies: ", error);
            }
        };

        fetchDependencies();
    }, [recordId, router, toast]);

    const handleEmployeeToggle = (employeeId: string) => {
        setSelectedEmployees(prev => {
            const newSet = new Set(prev);
            if (newSet.has(employeeId)) {
                newSet.delete(employeeId);
            } else {
                newSet.add(employeeId);
            }
            return newSet;
        });
        setEmployeeSearchTerm('');
    };

    const handleSelectAll = () => {
        const allFilteredIds = new Set(filteredEmployees.map(e => e.id));
        setSelectedEmployees(allFilteredIds);
    };

    const handleAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const compressedDataUrl = await compressImage(file);
            setAttachment({
                name: file.name,
                url: compressedDataUrl,
            });
        }
    };
    
    const handleSaveRecord = async (e: React.FormEvent) => {
        e.preventDefault();
        const { trainingId, category, realizationDate, expirationDate } = formData;
        
        if ((editingRecord && selectedEmployees.size !== 1) || (!editingRecord && selectedEmployees.size === 0) || !trainingId || !category || !realizationDate || !expirationDate) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos obrigatórios e selecione ao menos um funcionário.' });
            return;
        }
        if (!plantId || !plantName) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto não identificado.' });
            return;
        }

        setIsSubmitting(true);

        try {
            let attachmentData = {
                url: editingRecord?.attachmentUrl || null,
                name: editingRecord?.attachmentName || null,
                path: editingRecord?.attachmentPath || null,
            };

            const isNewUpload = attachment && attachment.url.startsWith('data:');

            if (isNewUpload) {
                if (editingRecord?.attachmentPath) {
                    await deleteObject(ref(storage, editingRecord.attachmentPath));
                }
                const filePath = `training-attachments/${Date.now()}-${attachment!.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, attachment!.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                attachmentData = { url: downloadURL, name: attachment!.name, path: filePath };

            } else if (!attachment && editingRecord?.attachmentPath) {
                await deleteObject(ref(storage, editingRecord.attachmentPath));
                attachmentData = { url: null, name: null, path: null };
            }

            if (recordId && editingRecord) {
                 const recordPayload: Omit<TrainingRecord, 'id'> = {
                    plantId,
                    plantName,
                    employeeId: Array.from(selectedEmployees)[0],
                    trainingId: formData.trainingId,
                    category: formData.category,
                    realizationDate: formData.realizationDate!.toISOString(),
                    expirationDate: formData.expirationDate!.toISOString(),
                    status: formData.status,
                    attachmentUrl: attachmentData.url,
                    attachmentName: attachmentData.name,
                    attachmentPath: attachmentData.path,
                };
                const recordDocRef = doc(db, 'training-records', recordId);
                await setDoc(recordDocRef, recordPayload, { merge: true });
                toast({ title: 'Sucesso', description: 'Registro atualizado com sucesso.' });
            } else {
                 const batch = writeBatch(db);
                 for (const employeeId of selectedEmployees) {
                     const newRecordRef = doc(collection(db, 'training-records'));
                     const recordPayload: Omit<TrainingRecord, 'id'> = {
                        plantId,
                        plantName,
                        employeeId: employeeId,
                        trainingId: formData.trainingId,
                        category: formData.category,
                        realizationDate: formData.realizationDate!.toISOString(),
                        expirationDate: formData.expirationDate!.toISOString(),
                        status: formData.status,
                        attachmentUrl: attachmentData.url,
                        attachmentName: attachmentData.name,
                        attachmentPath: attachmentData.path,
                    };
                    batch.set(newRecordRef, recordPayload);
                 }
                 await batch.commit();
                 toast({ title: 'Sucesso', description: `${selectedEmployees.size} registro(s) criado(s) com sucesso.` });
            }
            router.push('/dashboard/training');

        } catch (error) {
            console.error("Erro ao salvar registro: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o registro.' });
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
                        Preencha os campos abaixo para gerenciar o registro.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveRecord}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="employee">Funcionário(s)</Label>
                             <div className="space-y-2">
                                <div className="flex gap-2">
                                    <Input
                                        placeholder="Buscar funcionário..."
                                        value={employeeSearchTerm}
                                        onChange={(e) => setEmployeeSearchTerm(e.target.value)}
                                        className="flex-grow"
                                        disabled={!!editingRecord}
                                    />
                                    <Button type="button" variant="outline" onClick={handleSelectAll} disabled={!!editingRecord}>
                                        Selecionar Todos
                                    </Button>
                                    <Button type="button" variant="outline" onClick={() => setSelectedEmployees(new Set())} disabled={!!editingRecord}>
                                        <X className="mr-2 h-4 w-4" />
                                        Limpar
                                    </Button>
                                </div>
                                <ScrollArea className="h-48 w-full rounded-md border p-4">
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                                        {filteredEmployees.map((employee) => (
                                            <div key={employee.id} className="flex items-center space-x-2">
                                                <Checkbox
                                                    id={`employee-${employee.id}`}
                                                    checked={selectedEmployees.has(employee.id)}
                                                    onCheckedChange={() => handleEmployeeToggle(employee.id)}
                                                    disabled={!!editingRecord && !selectedEmployees.has(employee.id)}
                                                />
                                                <label
                                                    htmlFor={`employee-${employee.id}`}
                                                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                                >
                                                    {employee.name} <span className="text-xs text-muted-foreground">({employee.func})</span>
                                                </label>
                                            </div>
                                        ))}
                                    </div>
                                </ScrollArea>
                            </div>
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="training">Treinamento</Label>
                            <div className="flex items-center gap-2">
                                <Select value={formData.trainingId} onValueChange={v => setFormData({ ...formData, trainingId: v })}>
                                    <SelectTrigger><SelectValue placeholder="Selecione o treinamento" /></SelectTrigger>
                                    <SelectContent>
                                        {trainings.map(t => <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Button asChild variant="outline" size="icon">
                                    <Link href="/dashboard/settings">
                                        <Settings className="h-4 w-4" />
                                    </Link>
                                </Button>
                            </div>
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="category">Categoria</Label>
                            <Select value={formData.category} onValueChange={v => setFormData({ ...formData, category: v as TrainingCategory })}>
                                <SelectTrigger><SelectValue placeholder="Selecione a categoria" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Saúde">Saúde</SelectItem>
                                    <SelectItem value="Segurança">Segurança</SelectItem>
                                    <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid items-center gap-1.5">
                                <Label>Data de Realização</Label>
                                <Input
                                    type="date"
                                    value={formData.realizationDate ? format(formData.realizationDate, 'yyyy-MM-dd') : ''}
                                    onChange={e => setFormData({ ...formData, realizationDate: e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined })}
                                />
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label>Data de Vencimento</Label>
                                <Input
                                    type="date"
                                    value={formData.expirationDate ? format(formData.expirationDate, 'yyyy-MM-dd') : ''}
                                    onChange={e => setFormData({ ...formData, expirationDate: e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined })}
                                />
                            </div>
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label>Status</Label>
                            <RadioGroup value={formData.status} onValueChange={v => setFormData({ ...formData, status: v as TrainingStatus })} className="flex gap-4 pt-2">
                                <div className="flex items-center space-x-2"><RadioGroupItem value="Apto" id="status-apto" /><Label htmlFor="status-apto">Apto</Label></div>
                                <div className="flex items-center space-x-2"><RadioGroupItem value="Inapto" id="status-inapto" /><Label htmlFor="status-inapto">Inapto</Label></div>
                            </RadioGroup>
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="attachment">Anexo</Label>
                            <Input id="attachment" type="file" accept="image/*,.pdf" className="hidden" onChange={handleAttachmentChange} />
                            <div className="flex items-center gap-4">
                                <Button type="button" variant="outline" onClick={() => document.getElementById('attachment')?.click()}>
                                    <Upload className="mr-2 h-4 w-4" />
                                    {attachment ? 'Alterar Anexo' : 'Carregar Anexo'}
                                </Button>
                                {attachment && (
                                    <div className="flex items-center gap-2">
                                        { (attachment.url.startsWith('data:image') || (attachment.url.includes('firebasestorage') && !attachment.name.toLowerCase().endsWith('.pdf'))) && 
                                            <Image src={attachment.url} alt="Preview" width={40} height={40} className="rounded-md object-cover" data-ai-hint="attachment preview" />
                                        }
                                        <span className="text-sm text-muted-foreground truncate max-w-xs">{attachment.name}</span>
                                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setAttachment(null)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar Registro'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
