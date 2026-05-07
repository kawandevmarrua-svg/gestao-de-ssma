
'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { format, parseISO } from 'date-fns';
import { Calendar as CalendarIcon, Upload, Trash2, ArrowLeft, PlusCircle, X } from 'lucide-react';
import { cn, compressImage } from '@/lib/utils';
import { collection, getDocs, addDoc, doc, setDoc, getDoc, query, where, orderBy } from 'firebase/firestore';
import { db, storage, auth } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { ptBR } from 'date-fns/locale';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { onAuthStateChanged } from 'firebase/auth';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

interface Employee {
  id: string;
  name: string;
  func: string;
}

interface ManualAttendee {
    id: string;
    name: string;
    company: string;
    role: string;
}

interface ExceptedAttendee {
    id: string;
    name: string;
    justification: string;
}

interface Attachment {
  name: string;
  url: string; // Can be a data URI for new files or a storage URL for existing ones
  path: string; // Path in Firebase Storage
}

interface DdsRecord {
  id: string;
  plantId: string;
  plantName: string;
  date: string;
  theme: string;
  objective: string;
  workShift: 'Adm' | 'Turno';
  attendees: ({ id: string; name: string } | ManualAttendee)[];
  exceptedAttendees?: ExceptedAttendee[];
  photos: Attachment[];
  createdBy: string;
}

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

export default function DdsFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const recordId = searchParams.get('id');
  const { toast } = useToast();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingRecord, setEditingRecord] = useState<DdsRecord | null>(null);
  const [pageTitle, setPageTitle] = useState('Novo Registro de DDS');
  const [plantId, setPlantId] = useState<string | null>(null);
  const [plantName, setPlantName] = useState<string | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  
  const [formData, setFormData] = useState<{
    date?: Date;
    theme: string;
    objective: string;
    workShift: 'Adm' | 'Turno' | '';
  }>({
    date: new Date(),
    theme: '',
    objective: '',
    workShift: '',
  });
  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [exceptionEmployees, setExceptionEmployees] = useState<ExceptedAttendee[]>([]);
  const [manualAttendees, setManualAttendees] = useState<ManualAttendee[]>([]);
  const [manualAttendee, setManualAttendee] = useState({ name: '', company: '', role: '' });
  const [photos, setPhotos] = useState<Attachment[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [exceptionSearchTerm, setExceptionSearchTerm] = useState('');
  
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
        if (!selectedPlantId) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Nenhuma planta selecionada.' });
            return;
        }

        try {
            const employeesQuery = query(
                collection(db, 'employees'),
                where('plantId', '==', selectedPlantId),
                where('status', '==', 'Ativo'),
                orderBy('name')
            );
            const employeesSnapshot = await getDocs(employeesQuery);
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
                fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees);

            if (recordId) {
                setPageTitle('Editar Registro de DDS');
                const docRef = doc(db, 'dds', recordId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const record = { id: docSnap.id, ...docSnap.data() } as DdsRecord;
                    setEditingRecord(record);
                    setFormData({
                        date: record.date ? parseISO(record.date) : new Date(),
                        theme: record.theme,
                        objective: record.objective || '',
                        workShift: record.workShift || '',
                    });

                    const employeeIds = new Set(fetchedEmployees.map(e => e.id));
                    const registeredEmployees = record.attendees.filter(a => 'id' in a && employeeIds.has(a.id));
                    const manual = record.attendees.filter(a => 'company' in a) as ManualAttendee[];

                    setSelectedEmployees(new Set(registeredEmployees.map(e => e.id)));
                    setExceptionEmployees(record.exceptedAttendees || []);
                    setManualAttendees(manual);
                    setPhotos(record.photos);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro não encontrado.' });
                    router.push('/dashboard/dds');
                }
            }
        } catch (error) {
            console.error("Error fetching data: ", error);
        }
    };
    
    fetchInitialData();
    return () => unsubscribe();
  }, [recordId, router, toast]);

  const handleEmployeeToggle = (employeeId: string, list: 'presence' | 'exception') => {
    if (list === 'presence') {
        const newSelection = new Set(selectedEmployees);
        if (newSelection.has(employeeId)) {
            newSelection.delete(employeeId);
        } else {
            newSelection.add(employeeId);
            setExceptionEmployees(prev => prev.filter(e => e.id !== employeeId));
        }
        setSelectedEmployees(newSelection);
        setSearchTerm('');
    } else {
        const employee = employees.find(e => e.id === employeeId);
        if (!employee) return;
        
        const isAlreadyException = exceptionEmployees.some(e => e.id === employeeId);
        
        if (isAlreadyException) {
            setExceptionEmployees(prev => prev.filter(e => e.id !== employeeId));
        } else {
            setExceptionEmployees(prev => [...prev, { id: employeeId, name: employee.name, justification: '' }]);
            setSelectedEmployees(prev => {
                const newPresenceSet = new Set(prev);
                newPresenceSet.delete(employeeId);
                return newPresenceSet;
            });
        }
        setExceptionSearchTerm('');
    }
  };

  const handleJustificationChange = (employeeId: string, justification: string) => {
    setExceptionEmployees(prev => prev.map(e => e.id === employeeId ? { ...e, justification } : e));
  };
  
  const handleClearSelection = (list: 'presence' | 'exception') => {
    if (list === 'presence') {
        setSelectedEmployees(new Set());
    } else {
        setExceptionEmployees([]);
    }
  };

  const handleAddManualAttendee = () => {
    if (manualAttendee.name.trim() && manualAttendee.company.trim() && manualAttendee.role.trim()) {
        setManualAttendees([...manualAttendees, { id: `manual-${Date.now()}`, ...manualAttendee }]);
        setManualAttendee({ name: '', company: '', role: '' });
    } else {
        toast({
            variant: 'destructive',
            title: 'Campos obrigatórios',
            description: 'Preencha todos os campos do participante.'
        });
    }
  };

  const handleRemoveManualAttendee = (id: string) => {
    setManualAttendees(manualAttendees.filter(attendee => attendee.id !== id));
  };
  
  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
        for (const file of Array.from(files)) {
            const compressedUrl = await compressImage(file);
            // This is a new upload, so path is empty until saved
            setPhotos(prev => [...prev, { name: file.name, url: compressedUrl, path: '' }]);
        }
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  };
  
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!plantId || !plantName || !appUser) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Informações da planta ou do usuário ausentes.' });
        return;
    }

    const employeeAttendees = employees.filter(e => selectedEmployees.has(e.id)).map(e => ({id: e.id, name: e.name}));
    const allAttendees = [...employeeAttendees, ...manualAttendees];

    if (
        !formData.date || 
        !formData.theme.trim() || 
        !formData.objective.trim() ||
        (allAttendees.length === 0 && exceptionEmployees.length === 0) ||
        photos.length === 0
    ) {
        toast({ 
            variant: 'destructive', 
            title: 'Campos Obrigatórios', 
            description: "Por favor, preencha todos os campos obrigatórios: Data, Tema, Objetivo, ao menos um Participante (ou exceção) e uma Foto."
        });
        return;
    }
    
    setIsSubmitting(true);
    
    try {
        const uploadedPhotos: Attachment[] = [];
        const originalPhotos = editingRecord?.photos || [];

        for (const photo of photos) {
            if (photo.url.startsWith('data:')) { // New photo
                const filePath = `dds-photos/${Date.now()}-${photo.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, photo.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                uploadedPhotos.push({ url: downloadURL, name: photo.name, path: filePath });
            } else { // Existing photo
                uploadedPhotos.push(photo);
            }
        }

        const photosToDelete = originalPhotos.filter(
            origPhoto => !uploadedPhotos.some(updPhoto => updPhoto.path === origPhoto.path)
        );

        for (const photo of photosToDelete) {
            if (photo.path) await deleteObject(ref(storage, photo.path));
        }

        const ddsData = {
            plantId,
            plantName,
            date: formData.date.toISOString(),
            theme: formData.theme,
            objective: formData.objective,
            workShift: formData.workShift,
            attendees: allAttendees,
            exceptedAttendees: exceptionEmployees,
            photos: uploadedPhotos,
            createdBy: appUser.name,
        };
        
        if (editingRecord) {
            const docRef = doc(db, 'dds', editingRecord.id);
            await setDoc(docRef, ddsData, { merge: true });
            toast({ title: 'Sucesso', description: 'Registro de DDS atualizado.' });
        } else {
            await addDoc(collection(db, 'dds'), ddsData);
            toast({ title: 'Sucesso', description: 'Registro de DDS criado.' });
        }
        router.push('/dashboard/dds');

    } catch (error) {
        console.error("Error saving DDS record: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: "Ocorreu um erro ao salvar o registro."});
    } finally {
        setIsSubmitting(false);
    }
  };
  
  const filteredEmployees = employees.filter(employee =>
    employee.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
  
  const filteredExceptionEmployees = employees.filter(employee =>
    employee.name.toLowerCase().includes(exceptionSearchTerm.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-8">
        <header className="flex items-center gap-4">
            <Button variant="outline" size="icon" onClick={() => router.back()}>
                <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{pageTitle}</h1>
                <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                    Preencha as informações do Diálogo Diário de Segurança.
                </p>
            </div>
        </header>
        <form onSubmit={handleSubmit}>
            <Card>
                <CardContent className="pt-6 space-y-6">
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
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
                                    <Calendar mode="single" selected={formData.date} onSelect={d => setFormData({ ...formData, date: d })} initialFocus locale={ptBR} />
                                </PopoverContent>
                            </Popover>
                        </div>
                        <div className="space-y-2">
                           <Label htmlFor="theme">Tema</Label>
                           <Input id="theme" value={formData.theme} onChange={e => setFormData({ ...formData, theme: e.target.value })} placeholder="Tema do DDS" required/>
                        </div>
                         <div className="space-y-2">
                           <Label htmlFor="workShift">Horário de trabalho</Label>
                           <Select value={formData.workShift} onValueChange={v => setFormData({ ...formData, workShift: v as 'Adm' | 'Turno' })}>
                             <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                             <SelectContent>
                               <SelectItem value="Adm">Adm</SelectItem>
                               <SelectItem value="Turno">Turno</SelectItem>
                             </SelectContent>
                           </Select>
                        </div>
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="objective">Objetivo do diálogo</Label>
                        <Textarea id="objective" value={formData.objective} onChange={e => setFormData({ ...formData, objective: e.target.value })} placeholder="Descreva o objetivo do DDS" />
                    </div>
                    
                    <div className="space-y-2">
                        <Label>Lista de Presença</Label>
                         <div className="flex gap-2 mb-2">
                            <Input
                                placeholder="Buscar funcionário..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="flex-grow"
                            />
                            <Button type="button" variant="outline" onClick={() => handleClearSelection('presence')}>
                                <X className="mr-2 h-4 w-4" />
                                Limpar Seleção
                            </Button>
                        </div>
                        <ScrollArea className="h-72 w-full rounded-md border p-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                                {filteredEmployees.map((employee) => (
                                    <div key={employee.id} className="flex items-center space-x-2">
                                        <Checkbox
                                            id={`employee-${employee.id}`}
                                            checked={selectedEmployees.has(employee.id)}
                                            onCheckedChange={() => handleEmployeeToggle(employee.id, 'presence')}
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

                    <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="item-1">
                            <AccordionTrigger>Lançar Exceções (Justificativa de Ausência)</AccordionTrigger>
                            <AccordionContent className="pt-4">
                                <div className="space-y-2">
                                    <div className="flex gap-2 mb-2">
                                        <Input
                                            placeholder="Buscar funcionário para exceção..."
                                            value={exceptionSearchTerm}
                                            onChange={(e) => setExceptionSearchTerm(e.target.value)}
                                            className="flex-grow"
                                        />
                                        <Button type="button" variant="outline" onClick={() => handleClearSelection('exception')}>
                                            <X className="mr-2 h-4 w-4" />
                                            Limpar Exceções
                                        </Button>
                                    </div>
                                    <ScrollArea className="h-72 w-full rounded-md border p-4">
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                                            {filteredExceptionEmployees.map((employee) => {
                                                const isException = exceptionEmployees.some(e => e.id === employee.id);
                                                return (
                                                <div key={`exc-${employee.id}`} className="space-y-2">
                                                    <div className="flex items-center space-x-2">
                                                        <Checkbox
                                                            id={`exc-employee-${employee.id}`}
                                                            checked={isException}
                                                            onCheckedChange={() => handleEmployeeToggle(employee.id, 'exception')}
                                                        />
                                                        <label
                                                            htmlFor={`exc-employee-${employee.id}`}
                                                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                                        >
                                                            {employee.name}
                                                        </label>
                                                    </div>
                                                    {isException && (
                                                        <Input 
                                                            placeholder="Justificativa..."
                                                            value={exceptionEmployees.find(e => e.id === employee.id)?.justification || ''}
                                                            onChange={(e) => handleJustificationChange(employee.id, e.target.value)}
                                                            className="h-8 text-xs"
                                                        />
                                                    )}
                                                </div>
                                            )})}
                                        </div>
                                    </ScrollArea>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    </Accordion>
                    
                    <div className="space-y-2 p-4 border rounded-md">
                        <Label>Adicionar Participante não Cadastrado</Label>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                            <Input 
                                value={manualAttendee.name}
                                onChange={(e) => setManualAttendee({...manualAttendee, name: e.target.value})}
                                placeholder="Nome completo"
                                className="md:col-span-2"
                            />
                             <Input 
                                value={manualAttendee.company}
                                onChange={(e) => setManualAttendee({...manualAttendee, company: e.target.value})}
                                placeholder="Empresa/Instituição"
                            />
                             <Input 
                                value={manualAttendee.role}
                                onChange={(e) => setManualAttendee({...manualAttendee, role: e.target.value})}
                                placeholder="Cargo"
                            />
                        </div>
                        <Button type="button" onClick={handleAddManualAttendee} size="sm">
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Adicionar Participante
                        </Button>
                        {manualAttendees.length > 0 && (
                            <div className="mt-4 space-y-2">
                                <h4 className="text-sm font-medium">Participantes Adicionados Manualmente:</h4>
                                <ul className="list-disc pl-5 text-sm">
                                    {manualAttendees.map(attendee => (
                                        <li key={attendee.id} className="flex items-center justify-between">
                                            <span>{attendee.name} ({attendee.role}, {attendee.company})</span>
                                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleRemoveManualAttendee(attendee.id)}>
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>


                     <div className="space-y-2">
                        <div className="flex items-center gap-4">
                            <Label htmlFor="photos">Galeria de Fotos</Label>
                            <Input id="photos" type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} multiple />
                            <Button type="button" variant="outline" size="icon" onClick={() => document.getElementById('photos')?.click()}>
                                <Upload className="h-4 w-4" />
                            </Button>
                        </div>
                        {photos.length > 0 && (
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                                {photos.map((photo, index) => (
                                    <div key={index} className="relative">
                                        <Image src={photo.url} alt={photo.name} width={200} height={150} className="rounded-md object-cover aspect-video" data-ai-hint="safety meeting" />
                                        <Button variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6" onClick={() => handleRemovePhoto(index)}>
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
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
