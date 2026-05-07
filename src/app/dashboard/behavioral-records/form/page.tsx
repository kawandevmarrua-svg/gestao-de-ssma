
'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Eye, Download, PlusCircle, Calendar as CalendarIcon, Upload, Trash2, MoreVertical, Edit, ArrowLeft } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import Image from 'next/image';
import { collection, getDocs, query, addDoc, doc, setDoc, getDoc, where } from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn, compressImage } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";

interface Employee {
  id: string;
  name: string;
  status: 'Ativo' | 'Inativo';
}

interface BehavioralRecord {
  id: string;
  plantId: string;
  plantName: string;
  date: string;
  observer: string;
  observedEmployees: { id: string, name: string }[];
  behavior: string;
  activity: string;
  location: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentPath: string | null;
  actionTaken: string;
}

interface AttachmentState {
    name: string;
    url: string; // data URI for new files, storage URL for existing
    path?: string;
}

export default function BehavioralRecordFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const recordId = searchParams.get('id');
  const { toast } = useToast();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingRecord, setEditingRecord] = useState<BehavioralRecord | null>(null);
  const [plantId, setPlantId] = useState<string | null>(null);
  const [plantName, setPlantName] = useState<string | null>(null);

  const [pageTitle, setPageTitle] = useState('Novo Registro Comportamental');

  const [newRecordData, setNewRecordData] = useState<{
    date: Date | undefined;
    observer: string;
    activity: string;
    location: string;
    behavior: string;
    actionTaken: string;
  }>({
    date: new Date(),
    observer: '',
    activity: '',
    location: '',
    behavior: '',
    actionTaken: '',
  });
  const [observedEmployees, setObservedEmployees] = useState<{ id: string }[]>([]);
  const [attachment, setAttachment] = useState<AttachmentState | null>(null);

  useEffect(() => {
    const selectedPlantId = localStorage.getItem('selectedPlantId');
    const selectedPlantName = localStorage.getItem('selectedPlantName');
    setPlantId(selectedPlantId);
    setPlantName(selectedPlantName);
    
    const fetchInitialData = async () => {
        if (!selectedPlantId) return;
        try {
            const employeesSnapshot = await getDocs(query(collection(db, 'employees'), where('status', '==', 'Ativo'), where('plantId', '==', selectedPlantId)));
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
                fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees.sort((a,b) => a.name.localeCompare(b.name)));

            if (recordId) {
                const docRef = doc(db, 'behavioral-records', recordId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const record = { id: docSnap.id, ...docSnap.data() } as BehavioralRecord;
                    setEditingRecord(record);
                    setPageTitle('Editar Registro');
                    setNewRecordData({
                        date: parseISO(record.date),
                        observer: record.observer,
                        activity: record.activity,
                        location: record.location,
                        behavior: record.behavior,
                        actionTaken: record.actionTaken,
                    });
                    setObservedEmployees(record.observedEmployees.map(e => ({id: e.id})));
                    if (record.attachmentUrl && record.attachmentName) {
                        setAttachment({ name: record.attachmentName, url: record.attachmentUrl, path: record.attachmentPath || undefined });
                    }
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro não encontrado.' });
                    router.push('/dashboard/behavioral-records');
                }
            }
        } catch (error) {
            console.error("Error fetching data: ", error);
        }
    };
    
    fetchInitialData();
  }, [recordId, router, toast]);

  const handleAddEmployee = () => {
    setObservedEmployees([...observedEmployees, { id: '' }]);
  };
  
  const handleEmployeeChange = (index: number, employeeId: string) => {
    const updatedEmployees = [...observedEmployees];
    updatedEmployees[index] = { id: employeeId };
    setObservedEmployees(updatedEmployees);
  };
  
  const handleRemoveEmployee = (index: number) => {
    const updatedEmployees = [...observedEmployees];
    updatedEmployees.splice(index, 1);
    setObservedEmployees(updatedEmployees);
  };
  
  const handleAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const compressedUrl = await compressImage(file);
      setAttachment({ name: file.name, url: compressedUrl });
    }
  };
  
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!plantId || !plantName) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto não identificado. Faça login novamente.' });
        return;
    }
    setIsSubmitting(true);
    
    const employeeDetails = observedEmployees
        .map(emp => {
            const foundEmployee = employees.find(e => e.id === emp.id);
            if (foundEmployee) {
                // Only include essential info, not the whole employee object
                return { id: foundEmployee.id, name: foundEmployee.name };
            }
            return null;
        })
        .filter((emp): emp is { id: string; name: string; } => emp !== null);

    if (!newRecordData.date || !newRecordData.observer || employeeDetails.length === 0) {
      toast({ variant: 'destructive', title: 'Erro', description: "Por favor, preencha a data, observador e ao menos um funcionário."});
      setIsSubmitting(false);
      return;
    }
    
    try {
        let attachmentData = {
            url: editingRecord?.attachmentUrl || null,
            name: editingRecord?.attachmentName || null,
            path: editingRecord?.attachmentPath || null,
        };

        const isNewUpload = attachment && attachment.url.startsWith('data:');
        const isRemoved = !attachment && editingRecord?.attachmentPath;

        if (isNewUpload) {
            if (editingRecord?.attachmentPath) {
                await deleteObject(ref(storage, editingRecord.attachmentPath));
            }
            const filePath = `behavioral-records-attachments/${Date.now()}-${attachment.name}`;
            const storageRef = ref(storage, filePath);
            await uploadString(storageRef, attachment.url, 'data_url');
            const downloadURL = await getDownloadURL(storageRef);
            attachmentData = { url: downloadURL, name: attachment.name, path: filePath };
        } else if (isRemoved) {
             if(editingRecord?.attachmentPath) {
                await deleteObject(ref(storage, editingRecord.attachmentPath));
             }
             attachmentData = { url: null, name: null, path: null };
        }

        const recordData = {
          plantId,
          plantName,
          ...newRecordData,
          date: newRecordData.date.toISOString(),
          observedEmployees: employeeDetails,
          attachmentUrl: attachmentData.url,
          attachmentName: attachmentData.name,
          attachmentPath: attachmentData.path,
        };
        
        if (editingRecord) {
            const docRef = doc(db, 'behavioral-records', editingRecord.id);
            await setDoc(docRef, recordData, { merge: true });
            toast({ title: 'Sucesso', description: 'Registro atualizado com sucesso.' });
        } else {
            await addDoc(collection(db, 'behavioral-records'), recordData);
            toast({ title: 'Sucesso', description: 'Registro criado com sucesso.' });
        }
        router.push('/dashboard/behavioral-records');

    } catch (error) {
        console.error("Error saving behavioral record: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: "Ocorreu um erro ao salvar o registro."});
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
                    Preencha as informações do registro comportamental.
                </p>
            </div>
        </header>
        <form onSubmit={handleSubmit}>
            <Card>
                <CardContent className="pt-6 space-y-6">
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Data</Label>
                            <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" className={cn("w-full justify-start font-normal", !newRecordData.date && "text-muted-foreground")}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {newRecordData.date ? format(newRecordData.date, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={newRecordData.date} onSelect={d => setNewRecordData({ ...newRecordData, date: d })} initialFocus locale={ptBR} />
                            </PopoverContent>
                            </Popover>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="observer">Observador</Label>
                             <Select value={newRecordData.observer} onValueChange={value => setNewRecordData({ ...newRecordData, observer: value })}>
                                <SelectTrigger><SelectValue placeholder="Selecione um observador..." /></SelectTrigger>
                                <SelectContent>
                                    {employees.map(e => <SelectItem key={e.id} value={e.name}>{e.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="space-y-4 border p-4 rounded-md">
                            <div className="flex justify-between items-center">
                                <Label>Funcionário(s) Observado(s)</Label>
                                <Button type="button" variant="outline" size="icon" onClick={handleAddEmployee}>
                                    <PlusCircle className="h-4 w-4" />
                                </Button>
                            </div>
                            {observedEmployees.map((emp, index) => (
                            <div key={index} className="flex items-center gap-2">
                                <Select value={emp.id} onValueChange={value => handleEmployeeChange(index, value)}>
                                <SelectTrigger><SelectValue placeholder="Selecione um funcionário..." /></SelectTrigger>
                                <SelectContent>
                                    {employees.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                                </SelectContent>
                                </Select>
                                <Button type="button" variant="ghost" size="icon" onClick={() => handleRemoveEmployee(index)}>
                                <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            </div>
                            ))}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="activity">Atividade</Label>
                            <Textarea id="activity" value={newRecordData.activity} onChange={e => setNewRecordData({ ...newRecordData, activity: e.target.value })} placeholder="Descreva a atividade observada" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="location">Área/Local</Label>
                            <Input id="location" value={newRecordData.location} onChange={e => setNewRecordData({ ...newRecordData, location: e.target.value })} placeholder="Local da observação" />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="behavior">Comportamento Observado</Label>
                            <Textarea id="behavior" value={newRecordData.behavior} onChange={e => setNewRecordData({ ...newRecordData, behavior: e.target.value })} placeholder="Descreva o comportamento..." />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="actionTaken">Ação Realizada</Label>
                            <Textarea id="actionTaken" value={newRecordData.actionTaken} onChange={e => setNewRecordData({ ...newRecordData, actionTaken: e.target.value })} placeholder="Descreva a ação tomada..." />
                        </div>
                        
                        <div className="space-y-2">
                            <Label htmlFor="attachment">Anexo</Label>
                            <Input id="attachment" type="file" accept="image/*" className="hidden" onChange={handleAttachmentChange} />
                            <div className="flex items-center gap-4">
                            <Button type="button" variant="outline" onClick={() => document.getElementById('attachment')?.click()}>
                                <Upload className="mr-2 h-4 w-4" />
                                {attachment ? 'Alterar Anexo' : 'Carregar Anexo'}
                            </Button>
                            {attachment && (
                                <div className="flex items-center gap-2">
                                <Image src={attachment.url} alt="Preview" width={40} height={40} className="rounded-md object-cover" data-ai-hint="attachment preview" />
                                <span className="text-sm text-muted-foreground truncate max-w-xs">{attachment.name}</span>
                                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setAttachment(null)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                </div>
                            )}
                            </div>
                        </div>
                    </div>
                    <div className="flex justify-end gap-4 pt-4 border-t">
                        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting ? 'Salvando...' : editingRecord ? 'Salvar Alterações' : 'Salvar Registro'}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </form>
    </div>
  );
}
