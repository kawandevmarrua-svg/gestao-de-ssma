
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Calendar as CalendarIcon, Upload, PlusCircle, ArrowLeft, Trash2, Info } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, compressImage } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { collection, getDocs, addDoc, doc, setDoc, query, orderBy, where, getDoc } from 'firebase/firestore';
import { db, storage, auth } from '@/lib/firebase';
import Image from 'next/image';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import { onAuthStateChanged } from 'firebase/auth';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import type { Proactivity, ProactivityStatus, ProactivityType, DeviationType, ProactivitySeverity } from '../page';

interface Employee {
  id: string;
  name: string;
  func: string;
  status: 'Ativo' | 'Inativo';
}

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

const deviationTypeOptions: DeviationType[] = [
    'Condição insegura – Ambiente',
    'Comportamento Inseguro - Ação pessoal'
];

const severityOptions: ProactivitySeverity[] = [
    'Baixo - Sem potencial de perda pessoal ou lesão',
    'Moderada - Com potencial de incapacidade temporária ou lesão',
    'Alta - Com potencial de incapacidade permanente ou mudança de vida'
];

const categoryOptions = [
    'Vazamento e/ou contaminação do solo ou água',
    'Sem Desvios',
    'EPI - Equipamento de proteção individual',
    'Risco de incendio ou explosão',
    'Ordem, limpeza e organização da área',
    'Máquinas e equipamentos',
    'Sinalização e isolamento',
    'Não Aplicavél',
    'Ferramenta inadequada e/ou improvisada',
    'Documentação e permisões - ART, Checklist, Permições de trabalho (OS, PT, PS)',
    'EPC - Equipamento de proteção coletiva',
    'Separação e armazenamento e descarte de residuos e materiais',
    'Treinamentos e habilitações',
    'Produtos quimicos e perigosos',
    'Risco eletrico',
    'Trabalho em altura',
    'Ergonomia'
];

export default function ProactivityFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const recordId = searchParams.get('id');
    const { toast } = useToast();

    const [employees, setEmployees] = useState<Employee[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [editingRecord, setEditingRecord] = useState<Proactivity | null>(null);
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [pageTitle, setPageTitle] = useState('Novo Proativo');
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);

    const [formData, setFormData] = useState({
        employeeId: '',
        date: new Date(),
        deviation: '',
        correctiveAction: '',
        deadline: '',
        status: 'Aberta' as ProactivityStatus,
        proactivityType: '' as ProactivityType | '',
        deviationType: '' as DeviationType | '',
        severity: '' as ProactivitySeverity | '',
        category: '',
    });
    const [photoBefore, setPhotoBefore] = useState<{ name: string, url: string } | null>(null);
    const [photoAfter, setPhotoAfter] = useState<{ name: string, url: string } | null>(null);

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

        const fetchInitialData = async () => {
          if (!selectedPlantId) return;
          try {
            const employeesQuery = query(
                collection(db, 'employees'), 
                where('status', '==', 'Ativo'), 
                where('plantId', '==', selectedPlantId),
                orderBy('name')
            );
            const employeesSnapshot = await getDocs(employeesQuery);
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
              fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees);

            if (recordId) {
                setPageTitle('Editar Proativo');
                const docRef = doc(db, 'proactivities', recordId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const record = { id: docSnap.id, ...docSnap.data() } as Proactivity;
                    setEditingRecord(record);
                    setFormData({
                        employeeId: record.employeeId,
                        date: parseISO(record.date),
                        deviation: record.deviation,
                        correctiveAction: record.correctiveAction,
                        deadline: record.deadline ? format(parseISO(record.deadline), 'yyyy-MM-dd') : '',
                        status: record.status || 'Aberta',
                        proactivityType: record.proactivityType || '',
                        deviationType: record.deviationType || '',
                        severity: record.severity || '',
                        category: record.category || '',
                    });
                    setPhotoBefore(record.photoBeforeUrl ? { name: record.photoBeforeName!, url: record.photoBeforeUrl } : null);
                    setPhotoAfter(record.photoAfterUrl ? { name: record.photoAfterName!, url: record.photoAfterUrl } : null);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro não encontrado.' });
                    router.push('/dashboard/proactivities');
                }
            }
          } catch (error) {
            console.error("Error fetching data: ", error);
          }
        };
        fetchInitialData();
        return () => unsubscribe();
    }, [recordId, router, toast]);

    // Handle "Ver e agir" auto deadline
    useEffect(() => {
        if (formData.proactivityType === 'Ver e agir') {
            setFormData(prev => ({ ...prev, deadline: format(new Date(), 'yyyy-MM-dd') }));
        }
    }, [formData.proactivityType]);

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
        if (!appUser || !plantId || !plantName) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Informações de usuário ou planta ausentes. Faça login novamente.' });
          return;
        }
    
        setIsSubmitting(true);
        const { employeeId, date, deviation, correctiveAction, deadline, status, proactivityType, deviationType, severity, category } = formData;
        
        if (!employeeId || !date || !deviation || !correctiveAction || !deadline || !proactivityType || !deviationType || !severity || !category) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos obrigatórios.' });
          setIsSubmitting(false);
          return;
        }
    
        const employee = employees.find(e => e.id === employeeId);
        if (!employee) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Funcionário inválido.' });
          setIsSubmitting(false);
          return;
        }
    
        try {
            let photoBeforeData = { url: editingRecord?.photoBeforeUrl || null, name: editingRecord?.photoBeforeName || null, path: editingRecord?.photoBeforePath || null };
            let photoAfterData = { url: editingRecord?.photoAfterUrl || null, name: editingRecord?.photoAfterName || null, path: editingRecord?.photoAfterPath || null };
    
            if (photoBefore && photoBefore.url !== editingRecord?.photoBeforeUrl) {
                const filePath = `proactivities-attachments/before-${Date.now()}-${photoBefore.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, photoBefore.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                photoBeforeData = { url: downloadURL, name: photoBefore.name, path: filePath };
            }
            if (photoAfter && photoAfter.url !== editingRecord?.photoAfterUrl) {
                const filePath = `proactivities-attachments/after-${Date.now()}-${photoAfter.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, photoAfter.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                photoAfterData = { url: downloadURL, name: photoAfter.name, path: filePath };
            }
    
          const recordData = {
            plantId,
            plantName,
            employeeId: employee.id,
            employeeName: employee.name,
            date: date.toISOString(),
            deviation,
            correctiveAction,
            deadline: new Date(deadline + 'T00:00:00').toISOString(),
            status,
            proactivityType,
            deviationType,
            severity,
            category,
            photoBeforeUrl: photoBeforeData.url,
            photoBeforeName: photoBeforeData.name,
            photoBeforePath: photoBeforeData.path,
            photoAfterUrl: photoAfterData.url,
            photoAfterName: photoAfterData.name,
            photoAfterPath: photoAfterData.path,
            createdBy: appUser.name,
          };
    
          if (editingRecord) {
            const docRef = doc(db, 'proactivities', editingRecord.id);
            await setDoc(docRef, recordData, { merge: true });
            toast({ title: 'Sucesso', description: 'Proativo atualizado com sucesso.' });
          } else {
            // Generate displayId for new record
            const timestamp = Date.now().toString().slice(-4);
            const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
            const displayId = `PRO-${timestamp}${random}`;
            
            await addDoc(collection(db, 'proactivities'), { ...recordData, displayId });
            toast({ title: 'Sucesso', description: 'Proativo criado com sucesso.' });
          }
          router.push('/dashboard/proactivities');
        } catch (error) {
          console.error("Error saving proactivity: ", error);
          toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o registro.' });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" asChild>
                    <Link href="/dashboard/proactivities">
                        <ArrowLeft className="h-4 w-4" />
                    </Link>
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{pageTitle}</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        {editingRecord ? `Editando registro ${editingRecord.displayId || ''}` : 'Preencha os campos para registrar o proativo.'}
                    </p>
                </div>
            </header>
            <form onSubmit={handleSubmit}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <Label>Funcionário</Label>
                                <Select value={formData.employeeId} onValueChange={v => setFormData({ ...formData, employeeId: v })}>
                                    <SelectTrigger><SelectValue placeholder="Selecione o funcionário..." /></SelectTrigger>
                                    <SelectContent>
                                    {employees.map(emp => <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Data do Registro</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                    <Button variant="outline" className={cn("w-full justify-start font-normal", !formData.date && "text-muted-foreground")}>
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {formData.date ? format(formData.date, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                    </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                    <Calendar mode="single" selected={formData.date} onSelect={d => d && setFormData({ ...formData, date: d })} initialFocus locale={ptBR} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>

                        <div className="space-y-4 p-4 border rounded-lg bg-muted/30">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <Label>Tipo de Ação</Label>
                                    <Select value={formData.proactivityType} onValueChange={v => setFormData({ ...formData, proactivityType: v as ProactivityType })}>
                                        <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Ver e agir">Ver e agir</SelectItem>
                                            <SelectItem value="Programado">Programado</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="deadline">Prazo de Correção</Label>
                                    <Input 
                                        id="deadline" 
                                        type="date" 
                                        value={formData.deadline} 
                                        onChange={e => setFormData({ ...formData, deadline: e.target.value })} 
                                        readOnly={formData.proactivityType === 'Ver e agir'}
                                        className={formData.proactivityType === 'Ver e agir' ? 'bg-muted' : ''}
                                    />
                                    {formData.proactivityType === 'Ver e agir' && (
                                        <p className="text-[10px] text-muted-foreground flex items-center gap-1"><Info className="h-3 w-3"/> Automático para a data de hoje.</p>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <Label>Tipo de Desvio</Label>
                                <Select value={formData.deviationType} onValueChange={v => setFormData({ ...formData, deviationType: v as DeviationType })}>
                                    <SelectTrigger><SelectValue placeholder="Selecione o tipo..." /></SelectTrigger>
                                    <SelectContent>
                                        {deviationTypeOptions.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Severidade</Label>
                                <Select value={formData.severity} onValueChange={v => setFormData({ ...formData, severity: v as ProactivitySeverity })}>
                                    <SelectTrigger><SelectValue placeholder="Selecione a severidade..." /></SelectTrigger>
                                    <SelectContent>
                                        {severityOptions.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Categoria do Desvio</Label>
                            <Select value={formData.category} onValueChange={v => setFormData({ ...formData, category: v })}>
                                <SelectTrigger><SelectValue placeholder="Selecione a categoria..." /></SelectTrigger>
                                <SelectContent>
                                    {categoryOptions.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="deviation">Descrição do Desvio</Label>
                            <Textarea id="deviation" value={formData.deviation} onChange={e => setFormData({ ...formData, deviation: e.target.value })} placeholder="Descreva detalhadamente o desvio identificado..." />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="correctiveAction">Ação Corretiva Aplicada/Requerida</Label>
                            <Textarea id="correctiveAction" value={formData.correctiveAction} onChange={e => setFormData({ ...formData, correctiveAction: e.target.value })} placeholder="Descreva a ação tomada ou a ser tomada..." />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="status">Status do Registro</Label>
                            <Select value={formData.status} onValueChange={v => setFormData({ ...formData, status: v as ProactivityStatus })}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Aberta">Aberta</SelectItem>
                                    <SelectItem value="Em andamento">Em andamento</SelectItem>
                                    <SelectItem value="Concluída">Concluída</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid md:grid-cols-2 gap-6 pt-4 border-t">
                            <div className="space-y-2">
                            <Label htmlFor="photoBefore">Evidência: Antes (Foto)</Label>
                            <Input id="photoBefore" type="file" accept="image/*" className="hidden" onChange={e => handlePhotoChange(e, 'before')} />
                            <Button type="button" variant="outline" className="w-full" onClick={() => document.getElementById('photoBefore')?.click()}>
                                <Upload className="mr-2 h-4 w-4" />
                                {photoBefore ? 'Alterar Foto' : 'Carregar Foto'}
                            </Button>
                            {photoBefore && <Image src={photoBefore.url} alt="Preview Antes" width={200} height={150} className="mt-2 rounded-md object-cover" data-ai-hint="before situation" />}
                            </div>
                            <div className="space-y-2">
                            <Label htmlFor="photoAfter">Evidência: Depois (Foto)</Label>
                            <Input id="photoAfter" type="file" accept="image/*" className="hidden" onChange={e => handlePhotoChange(e, 'after')} />
                            <Button type="button" variant="outline" className="w-full" onClick={() => document.getElementById('photoAfter')?.click()}>
                                <Upload className="mr-2 h-4 w-4" />
                                {photoAfter ? 'Alterar Foto' : 'Carregar Foto'}
                            </Button>
                            {photoAfter && <Image src={photoAfter.url} alt="Preview Depois" width={200} height={150} className="mt-2 rounded-md object-cover" data-ai-hint="after situation" />}
                            </div>
                        </div>

                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" asChild>
                                <Link href="/dashboard/proactivities">Cancelar</Link>
                            </Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : editingRecord ? 'Salvar Alterações' : 'Salvar Proativo'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
