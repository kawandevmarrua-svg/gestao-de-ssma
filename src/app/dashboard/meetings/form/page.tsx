
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { ArrowLeft, PlusCircle, Trash2, Upload } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Image from 'next/image';
import { compressImage } from '@/lib/utils';
import { useToast } from "@/hooks/use-toast";
import { collection, addDoc, doc, setDoc, getDoc, getDocs, query, where, orderBy, writeBatch } from 'firebase/firestore';
import { db, storage, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { format, parseISO } from 'date-fns';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

interface Employee {
  id: string;
  name: string;
  func: string;
  plantId: string;
}

interface RegisteredParticipant {
  id: string; // employee id
  name: string;
  role: string;
  company: string;
}

interface ManualParticipant {
  id: string; // manual id
  name: string;
  role: string;
  company: string;
}

type Participant = RegisteredParticipant | ManualParticipant;

interface Development {
  id: number;
  participantName: string;
  text: string;
}

interface ActionItem {
  id: number;
  what: string;
  who: string;
  when: string;
  status: 'Pendente' | 'Concluído' | 'Cancelada';
  evidenceUrl?: string;
  evidenceName?: string;
  evidencePath?: string;
  cancellationReason?: string;
  history?: { timestamp: string; user: string; action: string; details?: string; }[];
}

interface AttachmentState {
    name: string;
    url: string;
    path?: string;
}

interface Meeting {
    id: string;
    plantId: string;
    plantName: string;
    date: string;
    startTime: string;
    agenda: string;
    participants: Participant[];
    developments: Development[];
    actions: ActionItem[];
    attachments: AttachmentState[];
    createdBy: string;
    createdAt: string;
}

interface AppUser {
    name: string;
}

export default function MeetingFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const meetingId = searchParams.get('id');
  const { toast } = useToast();
  
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [plantId, setPlantId] = useState<string | null>(null);
  const [plantName, setPlantName] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  
  const [date, setDate] = useState<string>('');
  const [startTime, setStartTime] = useState<string>('');
  const [agenda, setAgenda] = useState<string>('');
  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [manualParticipants, setManualParticipants] = useState<ManualParticipant[]>([]);
  const [manualParticipant, setManualParticipant] = useState({ name: '', company: '', role: '' });
  const [searchTerm, setSearchTerm] = useState('');
  
  const [developments, setDevelopments] = useState<Development[]>([{ id: Date.now(), participantName: '', text: '' }]);
  const [actions, setActions] = useState<ActionItem[]>([{ id: Date.now(), what: '', who: '', when: '', status: 'Pendente' }]);
  const [attachments, setAttachments] = useState<AttachmentState[]>([]);

  useEffect(() => {
    const selectedPlantId = localStorage.getItem('selectedPlantId');
    const selectedPlantName = localStorage.getItem('selectedPlantName');
    setPlantId(selectedPlantId);
    setPlantName(selectedPlantName);
    
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            const q = query(collection(db, "users"), where("email", "==", user.email));
            const snapshot = await getDocs(q);
            if (!snapshot.empty) {
                setAppUser(snapshot.docs[0].data() as AppUser);
            }
        }
    });

    const fetchInitialData = async () => {
        if (!selectedPlantId) return;

        const employeesQuery = query(collection(db, 'employees'), where('plantId', '==', selectedPlantId), where('status', '==', 'Ativo'), orderBy('name'));
        const employeesSnapshot = await getDocs(employeesQuery);
        const fetchedEmployees: Employee[] = [];
        employeesSnapshot.forEach(doc => fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee));
        setEmployees(fetchedEmployees);

        if (meetingId) {
            const docRef = doc(db, 'meetings', meetingId);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                const data = { id: docSnap.id, ...docSnap.data() } as Meeting;
                setEditingMeeting(data);
                setDate(format(parseISO(data.date), 'yyyy-MM-dd'));
                setStartTime(data.startTime);
                setAgenda(data.agenda);
                
                const registeredIds = new Set(data.participants.filter(p => !('company' in p) || employees.some(e => e.id === p.id)).map(p => p.id));
                setSelectedEmployees(registeredIds);
                setManualParticipants(data.participants.filter(p => 'company' in p && !employees.some(e => e.id === p.id)) as ManualParticipant[]);

                setDevelopments(data.developments.length > 0 ? data.developments : [{ id: Date.now(), participantName: '', text: '' }]);
                setActions(data.actions.length > 0 ? data.actions : [{ id: Date.now(), what: '', who: '', when: '', status: 'Pendente' }]);
                setAttachments(data.attachments || []);
            } else {
                toast({ variant: 'destructive', title: 'Erro', description: 'Reunião não encontrada.' });
                router.push('/dashboard/meetings');
            }
        }
    };
    fetchInitialData();
  }, [meetingId, router, toast]);

  const allParticipants = useMemo(() => {
    const registered = employees
        .filter(emp => selectedEmployees.has(emp.id))
        .map(emp => ({ id: emp.id, name: emp.name, role: emp.func, company: emp.plantId || plantName || '' }));
    return [...registered, ...manualParticipants];
  }, [selectedEmployees, manualParticipants, employees, plantName]);
  
  const filteredEmployees = useMemo(() => {
    return employees.filter(employee =>
      employee.name.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [employees, searchTerm]);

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
    setSearchTerm(''); // Clear search after selection
  };

  const handleAddManualParticipant = () => {
    if (manualParticipant.name && manualParticipant.company && manualParticipant.role) {
      setManualParticipants([...manualParticipants, { id: `manual-${Date.now()}`, ...manualParticipant }]);
      setManualParticipant({ name: '', company: '', role: '' });
    }
  };

  const handleRemoveManualParticipant = (id: string) => {
    setManualParticipants(manualParticipants.filter(p => p.id !== id));
  };

  const handleDevelopmentChange = (id: number, field: keyof Omit<Development, 'id'>, value: string) => {
    setDevelopments(developments.map(d => d.id === id ? { ...d, [field]: value } : d));
  };
  const addDevelopment = () => {
    setDevelopments([...developments, { id: Date.now(), participantName: '', text: '' }]);
  };
  const removeDevelopment = (id: number) => {
    setDevelopments(developments.filter(d => d.id !== id));
  };

  const handleActionChange = (id: number, field: keyof Omit<ActionItem, 'id'>, value: string) => {
    setActions(actions.map(a => a.id === id ? { ...a, [field]: value } : a));
  };
  const addAction = () => {
    setActions([...actions, { id: Date.now(), what: '', who: '', when: '', status: 'Pendente' }]);
  };
  const removeAction = (id: number) => {
    setActions(actions.filter(a => a.id !== id));
  };
  
  const handleAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
        for (const file of Array.from(files)) {
            const compressedUrl = await compressImage(file);
            setAttachments(prev => [...prev, { name: file.name, url: compressedUrl }]);
        }
    }
  };
  const handleRemoveAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };
  
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!plantId || !plantName || !appUser) return;
    setIsSubmitting(true);
    
    try {
        const uploadedAttachments: AttachmentState[] = [];
        for (const att of attachments) {
            if (att.url.startsWith('data:')) {
                const filePath = `meeting-attachments/${Date.now()}-${att.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, att.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                uploadedAttachments.push({ url: downloadURL, name: att.name, path: filePath });
            } else {
                uploadedAttachments.push(att);
            }
        }
        
        const meetingData = {
            plantId,
            plantName,
            date: new Date(date + 'T00:00:00').toISOString(),
            startTime,
            agenda,
            participants: allParticipants,
            developments: developments.filter(d => d.participantName && d.text),
            actions: actions.filter(a => a.what && a.who && a.when).map(a => ({...a, history: a.history || [{action: 'Ação Criada', user: appUser.name, timestamp: new Date().toISOString()}]})),
            attachments: uploadedAttachments,
            createdBy: appUser.name,
            createdAt: editingMeeting?.createdAt || new Date().toISOString(),
        };
        
        if (editingMeeting) {
            const docRef = doc(db, 'meetings', editingMeeting.id);
            await setDoc(docRef, meetingData, { merge: true });
            toast({ title: 'Sucesso', description: 'Reunião atualizada.' });
        } else {
            await addDoc(collection(db, 'meetings'), meetingData);
            toast({ title: 'Sucesso', description: 'Reunião registrada.' });
        }
        router.push('/dashboard/meetings');
        
    } catch (error) {
        console.error("Error saving meeting: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro.' });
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
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{editingMeeting ? 'Editar Reunião' : 'Nova Reunião'}</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
            Preencha os campos para registrar a reunião.
          </p>
        </div>
      </header>
      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Detalhes da Reunião</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                    <Label>Data</Label>
                    <Input type="date" value={date} onChange={e => setDate(e.target.value)} required />
                </div>
                <div className="space-y-2">
                    <Label>Hora Início</Label>
                    <Input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} required />
                </div>
            </div>
            <div className="space-y-2">
              <Label>Pauta</Label>
              <Textarea placeholder="Tópicos a serem discutidos..." value={agenda} onChange={e => setAgenda(e.target.value)} required />
            </div>

            <div className="space-y-4 border p-4 rounded-md">
                <h3 className="font-semibold">Participantes</h3>
                <div className="space-y-2">
                  <Label>Funcionários</Label>
                   <Input
                    placeholder="Buscar funcionário..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="mb-2"
                   />
                  <ScrollArea className="h-48 rounded-md border p-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-2">
                      {filteredEmployees.map(emp => (
                        <div key={emp.id} className="flex items-center space-x-2">
                          <Checkbox
                            id={`emp-${emp.id}`}
                            checked={selectedEmployees.has(emp.id)}
                            onCheckedChange={() => handleEmployeeToggle(emp.id)}
                          />
                          <label htmlFor={`emp-${emp.id}`} className="text-sm font-medium leading-none">
                            {emp.name} <span className="text-xs text-muted-foreground">({emp.func})</span>
                          </label>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
                <div className="space-y-2">
                  <Label>Participantes Externos</Label>
                  <div className="grid grid-cols-3 gap-2 items-end">
                    <Input placeholder="Nome" value={manualParticipant.name} onChange={e => setManualParticipant({...manualParticipant, name: e.target.value})} />
                    <Input placeholder="Empresa/Instituição" value={manualParticipant.company} onChange={e => setManualParticipant({...manualParticipant, company: e.target.value})} />
                    <Input placeholder="Cargo" value={manualParticipant.role} onChange={e => setManualParticipant({...manualParticipant, role: e.target.value})} />
                  </div>
                   <Button type="button" size="sm" variant="outline" onClick={handleAddManualParticipant}>
                      <PlusCircle className="mr-2 h-4 w-4" /> Adicionar
                  </Button>
                  {manualParticipants.length > 0 && (
                    <ul className="list-disc pl-5 text-sm space-y-1 mt-2">
                      {manualParticipants.map(p => (
                        <li key={p.id} className="flex items-center justify-between">
                          <span>{p.name} ({p.role}, {p.company})</span>
                          <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleRemoveManualParticipant(p.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
            </div>

            <div className="space-y-4 border p-4 rounded-md">
                <div className="flex justify-between items-center">
                    <h3 className="font-semibold">Desenvolvimento</h3>
                    <Button type="button" size="sm" variant="outline" onClick={addDevelopment}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Adicionar
                    </Button>
                </div>
                {developments.map(d => (
                    <div key={d.id} className="grid grid-cols-[1fr_2fr] gap-2 items-start relative pr-10">
                        <Select value={d.participantName} onValueChange={value => handleDevelopmentChange(d.id, 'participantName', value)}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecione o participante" />
                            </SelectTrigger>
                            <SelectContent>
                                {allParticipants.map(p => p.name && <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <Textarea placeholder="Digite o que foi discutido..." value={d.text} onChange={e => handleDevelopmentChange(d.id, 'text', e.target.value)} />
                         <Button type="button" variant="ghost" size="icon" className="absolute top-1/2 -translate-y-1/2 right-0" onClick={() => removeDevelopment(d.id)} disabled={developments.length <= 1}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                    </div>
                ))}
            </div>

            <div className="space-y-4 border p-4 rounded-md">
                <div className="flex justify-between items-center">
                    <h3 className="font-semibold">Ações</h3>
                    <Button type="button" size="sm" variant="outline" onClick={addAction}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Adicionar
                    </Button>
                </div>
                {actions.map(a => (
                     <div key={a.id} className="grid grid-cols-1 gap-4 items-end relative pr-10 border-b pb-4">
                        <div className="space-y-1">
                            <Label className="text-xs">O quê?</Label>
                            <Input placeholder="Ação a ser feita" value={a.what} onChange={e => handleActionChange(a.id, 'what', e.target.value)} />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                           <div className="space-y-1">
                                <Label className="text-xs">Quem?</Label>
                                 <Select value={a.who} onValueChange={value => handleActionChange(a.id, 'who', value)}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Responsável" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {allParticipants.map(p => p.name && <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Quando?</Label>
                                <Input type="date" value={a.when} onChange={e => handleActionChange(a.id, 'when', e.target.value)} />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Status</Label>
                               <RadioGroup
                                    value={a.status}
                                    onValueChange={(value: 'Pendente' | 'Concluído') => handleActionChange(a.id, 'status', value)}
                                    className="flex items-center gap-4 pt-2"
                                >
                                    <div className="flex items-center space-x-2">
                                        <RadioGroupItem value="Pendente" id={`status-pending-${a.id}`} />
                                        <Label htmlFor={`status-pending-${a.id}`}>Pendente</Label>
                                    </div>
                                    <div className="flex items-center space-x-2">
                                        <RadioGroupItem value="Concluído" id={`status-done-${a.id}`} />
                                        <Label htmlFor={`status-done-${a.id}`}>Concluído</Label>
                                    </div>
                                </RadioGroup>
                            </div>
                        </div>
                         <Button type="button" variant="ghost" size="icon" className="absolute top-0 right-0" onClick={() => removeAction(a.id)} disabled={actions.length <= 1}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                    </div>
                ))}
            </div>

            <div className="space-y-4 border p-4 rounded-md">
                <h3 className="font-semibold">Anexos (Galeria de Fotos)</h3>
                <Input id="attachments" type="file" accept="image/*" className="hidden" onChange={handleAttachmentChange} multiple />
                <Button type="button" variant="outline" onClick={() => document.getElementById('attachments')?.click()}>
                    <Upload className="mr-2 h-4 w-4" />
                    Carregar Anexos
                </Button>
                {attachments.length > 0 && (
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mt-4">
                        {attachments.map((photo, index) => (
                            <div key={index} className="relative">
                                <Image src={photo.url} alt={photo.name} width={150} height={100} className="rounded-md object-cover aspect-video" data-ai-hint="meeting photo" />
                                <Button variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6" onClick={() => handleRemoveAttachment(index)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="flex justify-end gap-4">
              <Button type="button" variant="outline" onClick={() => router.back()}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Salvando...' : 'Salvar'}</Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
