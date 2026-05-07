
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Calendar as CalendarIcon, Upload, ArrowLeft } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, compressImage } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Image from 'next/image';
import { collection, getDocs, addDoc, doc, setDoc, query, orderBy, where, getDoc } from 'firebase/firestore';
import { db, storage, auth } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import { onAuthStateChanged } from 'firebase/auth';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';

interface Employee {
  id: string;
  name: string;
  func: string;
}

interface BestPractice {
  id: string;
  plantId: string;
  plantName: string;
  employeeId: string;
  date: string;
  description: string;
  situationBefore: string;
  situationAfter: string;
  photoBeforeUrl: string | null;
  photoBeforeName: string | null;
  photoBeforePath: string | null;
  photoAfterUrl: string | null;
  photoAfterName: string | null;
  photoAfterPath: string | null;
}

export default function BestPracticeFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const recordId = searchParams.get('id');
    const { toast } = useToast();

    const [employees, setEmployees] = useState<Employee[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [editingRecord, setEditingRecord] = useState<BestPractice | null>(null);
    const [pageTitle, setPageTitle] = useState('Registrar Nova Boa Prática');
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    
    const [formData, setFormData] = useState({
        employeeId: '',
        date: new Date(),
        description: '',
        situationBefore: '',
        situationAfter: '',
    });
    const [photoBefore, setPhotoBefore] = useState<{ name: string, url: string } | null>(null);
    const [photoAfter, setPhotoAfter] = useState<{ name: string, url: string } | null>(null);

    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);
        
        const fetchInitialData = async () => {
          if (!selectedPlantId) {
              toast({ variant: 'destructive', title: 'Erro', description: 'Nenhuma planta selecionada.' });
              return;
          }
          try {
            const employeesSnapshot = await getDocs(query(
                collection(db, 'employees'), 
                where('plantId', '==', selectedPlantId),
                orderBy('name')
            ));
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
              fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees);

            if (recordId) {
                setPageTitle('Editar Boa Prática');
                const docRef = doc(db, 'best-practices', recordId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const record = { id: docSnap.id, ...docSnap.data() } as BestPractice;
                    setEditingRecord(record);
                    setFormData({
                        employeeId: record.employeeId,
                        date: parseISO(record.date),
                        description: record.description,
                        situationBefore: record.situationBefore,
                        situationAfter: record.situationAfter,
                    });
                    setPhotoBefore(record.photoBeforeUrl ? { name: record.photoBeforeName!, url: record.photoBeforeUrl } : null);
                    setPhotoAfter(record.photoAfterUrl ? { name: record.photoAfterName!, url: record.photoAfterUrl } : null);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro não encontrado.' });
                    router.push('/dashboard/best-practices');
                }
            }
          } catch (error) {
            console.error("Error fetching data: ", error);
          }
        };
        fetchInitialData();
    }, [recordId, router, toast]);

    const selectedEmployee = useMemo(() => employees.find(e => e.id === formData.employeeId), [formData.employeeId, employees]);

    const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>, type: 'before' | 'after') => {
        const file = event.target.files?.[0];
        if (file) {
          const compressedUrl = await compressImage(file);
          const photoData = { name: file.name, url: compressedUrl };
          if (type === 'before') {
            setPhotoBefore(photoData);
          } else {
            setPhotoAfter(photoData);
          }
        }
    };
    
    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!plantId || !plantName) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto não identificado.' });
            return;
        }
        if (!formData.employeeId || !formData.date || !formData.description) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha os campos obrigatórios.'});
          return;
        }
    
        const employee = employees.find(e => e.id === formData.employeeId);
        if (!employee) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Funcionário inválido.'});
          return;
        }
        
        setIsSubmitting(true);
    
        try {
            let photoBeforeData = {
                url: editingRecord?.photoBeforeUrl || null,
                name: editingRecord?.photoBeforeName || null,
                path: editingRecord?.photoBeforePath || null,
            };
            let photoAfterData = {
                url: editingRecord?.photoAfterUrl || null,
                name: editingRecord?.photoAfterName || null,
                path: editingRecord?.photoAfterPath || null,
            };
    
            const uploadPhoto = async (photoFile: { name: string; url: string }, type: 'before' | 'after') => {
                const filePath = `best-practices/${type}-${Date.now()}-${photoFile.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, photoFile.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                return { url: downloadURL, name: photoFile.name, path: filePath };
            };
    
            if (photoBefore && photoBefore.url !== editingRecord?.photoBeforeUrl) {
                if (editingRecord?.photoBeforePath) {
                    await deleteObject(ref(storage, editingRecord.photoBeforePath));
                }
                photoBeforeData = await uploadPhoto(photoBefore, 'before');
            }
    
            if (photoAfter && photoAfter.url !== editingRecord?.photoAfterUrl) {
                if (editingRecord?.photoAfterPath) {
                    await deleteObject(ref(storage, editingRecord.photoAfterPath));
                }
                photoAfterData = await uploadPhoto(photoAfter, 'after');
            }
    
    
          const practiceData = {
            plantId,
            plantName,
            employeeId: employee.id,
            employeeName: employee.name,
            employeeFunction: employee.func,
            date: formData.date.toISOString(),
            description: formData.description,
            situationBefore: formData.situationBefore,
            situationAfter: formData.situationAfter,
            photoBeforeUrl: photoBeforeData.url,
            photoBeforeName: photoBeforeData.name,
            photoBeforePath: photoBeforeData.path,
            photoAfterUrl: photoAfterData.url,
            photoAfterName: photoAfterData.name,
            photoAfterPath: photoAfterData.path,
          };
    
          if (editingRecord) {
            const docRef = doc(db, 'best-practices', editingRecord.id);
            await setDoc(docRef, practiceData, { merge: true });
            toast({ title: 'Sucesso', description: 'Boa prática atualizada com sucesso.'});
          } else {
            await addDoc(collection(db, 'best-practices'), practiceData);
            toast({ title: 'Sucesso', description: 'Boa prática registrada com sucesso.'});
          }
    
          router.push('/dashboard/best-practices');
        } catch (error) {
          console.error("Error saving best practice: ", error);
          toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o registro.'});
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
                        Preencha os campos para registrar a boa prática.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSubmit}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid md:grid-cols-3 gap-6">
                        <div className="space-y-2">
                            <Label>Funcionário</Label>
                            <Select value={formData.employeeId} onValueChange={v => setFormData({ ...formData, employeeId: v })}>
                            <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                            <SelectContent>
                                {employees.map(emp => <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>)}
                            </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Função</Label>
                            <Input value={selectedEmployee?.func || ''} readOnly disabled />
                        </div>
                        <div className="space-y-2">
                            <Label>Data</Label>
                            <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" className={cn("w-full justify-start font-normal", !formData.date && "text-muted-foreground")}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {formData.date ? format(formData.date, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={formData.date} onSelect={d => setFormData({ ...formData, date: d! })} initialFocus locale={ptBR} />
                            </PopoverContent>
                            </Popover>
                        </div>
                        </div>

                        <div className="space-y-2">
                        <Label htmlFor="description">Descrição da Boa Prática</Label>
                        <Textarea id="description" value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="Descreva a boa prática implementada..." />
                        </div>

                        <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <Label htmlFor="situationBefore">Situação do Antes</Label>
                            <Textarea id="situationBefore" value={formData.situationBefore} onChange={e => setFormData({ ...formData, situationBefore: e.target.value })} placeholder="Descreva como era a situação antes..." />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="situationAfter">Situação do Depois</Label>
                            <Textarea id="situationAfter" value={formData.situationAfter} onChange={e => setFormData({ ...formData, situationAfter: e.target.value })} placeholder="Descreva como ficou a situação depois..." />
                        </div>
                        </div>
                        
                        <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <Label htmlFor="photoBefore">Foto do Antes</Label>
                            <Input id="photoBefore" type="file" accept="image/*" className="hidden" onChange={e => handlePhotoChange(e, 'before')} />
                            <Button type="button" variant="outline" className="w-full" onClick={() => document.getElementById('photoBefore')?.click()}>
                            <Upload className="mr-2 h-4 w-4" />
                            {photoBefore ? 'Alterar Foto' : 'Carregar Foto'}
                            </Button>
                            {photoBefore && <Image src={photoBefore.url} alt="Preview Antes" width={200} height={150} className="mt-2 rounded-md object-cover" data-ai-hint="before situation" />}
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="photoAfter">Foto do Depois</Label>
                            <Input id="photoAfter" type="file" accept="image/*" className="hidden" onChange={e => handlePhotoChange(e, 'after')} />
                            <Button type="button" variant="outline" className="w-full" onClick={() => document.getElementById('photoAfter')?.click()}>
                            <Upload className="mr-2 h-4 w-4" />
                            {photoAfter ? 'Alterar Foto' : 'Carregar Foto'}
                            </Button>
                            {photoAfter && <Image src={photoAfter.url} alt="Preview Depois" width={200} height={150} className="mt-2 rounded-md object-cover" data-ai-hint="after situation" />}
                        </div>
                        </div>
                        
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Salvando...' : 'Salvar Registro'}</Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
