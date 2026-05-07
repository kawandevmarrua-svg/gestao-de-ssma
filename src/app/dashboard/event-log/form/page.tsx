
'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { format, parseISO } from 'date-fns';
import { PlusCircle, X as XIcon, Upload, Trash2, ArrowLeft, Calendar as CalendarIcon } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn, compressImage } from '@/lib/utils';
import { collection, getDocs, addDoc, doc, setDoc, getDoc, query, where } from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from "@/hooks/use-toast";
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { ptBR } from 'date-fns/locale';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ActionPlan } from '../../action-plans/page';

interface Employee {
    id: string;
    name: string;
    status: 'Ativo' | 'Inativo';
}

interface Attachment {
  url: string;
  name: string;
  path: string;
}

interface ActionPlanData {
    action: string;
    responsavel: string;
    deadline: string;
}

interface Event {
  id: string;
  plantId: string;
  plantName: string;
  dateTime: string;
  location: string;
  description: string;
  involvedCount: number;
  processingStatus: 'Em andamento' | 'Concluído';
  needsAnalysis: 'Sim' | 'Não';
  attachments?: Attachment[];
  analysis?: {
    analysisDate: string;
    conclusionDate: string;
    conclusions: string;
    analysisAttachmentUrl?: string | null;
    analysisAttachmentName?: string | null;
    analysisAttachmentPath?: string | null;
    actionPlans?: ActionPlanData[];
  };
}

interface AttachmentState {
    name: string;
    url: string; 
    path?: string;
}

export default function EventFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const eventId = searchParams.get('id');
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageTitle, setPageTitle] = useState('Registrar Novo Evento');
    const [editingEvent, setEditingEvent] = useState<Event | null>(null);
    const [attachments, setAttachments] = useState<AttachmentState[]>([]);
    const [analysisAttachment, setAnalysisAttachment] = useState<AttachmentState | null>(null);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    const [currentEventData, setCurrentEventData] = useState<Partial<Omit<Event, 'id' | 'dateTime' | 'analysis'>> & { dateTime?: Date; analysis: { analysisDate: string; conclusionDate: string; conclusions: string; actionPlans: ActionPlanData[] } }>({
        dateTime: new Date(),
        location: '',
        description: '',
        involvedCount: 0,
        processingStatus: 'Em andamento',
        needsAnalysis: 'Não',
        analysis: { analysisDate: '', conclusionDate: '', conclusions: '', actionPlans: [] },
        attachments: [],
    });
    
    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');

        if (!selectedPlantId || !selectedPlantName) {
            toast({
                title: 'Nenhuma planta selecionada',
                description: 'Por favor, selecione uma planta/projeto na tela de login.',
                variant: 'destructive'
            });
            router.push('/login');
        } else {
            setPlantId(selectedPlantId);
            setPlantName(selectedPlantName);
            setIsLoading(false);
        }
    }, [router, toast]);
    
    useEffect(() => {
        if (!plantId || isLoading) return;

        const fetchDependencies = async () => {
            try {
                const q = query(
                    collection(db, 'employees'), 
                    where('status', '==', 'Ativo'),
                    where('plantId', '==', plantId)
                );
                const employeesSnapshot = await getDocs(q);
                const fetchedEmployees: Employee[] = [];
                employeesSnapshot.forEach((doc) => {
                    fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
                });
                setEmployees(fetchedEmployees.sort((a, b) => a.name.localeCompare(b.name)));
            } catch (error) {
                console.error("Error fetching employees: ", error);
            }
        };

        const fetchEvent = async () => {
            if (!eventId) return;
            try {
                const docRef = doc(db, 'event-log', eventId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const event = { id: docSnap.id, ...docSnap.data() } as Event;
                    setEditingEvent(event);
                    setPageTitle('Editar Evento');
                    setCurrentEventData({
                        ...event,
                        dateTime: event.dateTime ? parseISO(event.dateTime) : undefined,
                        analysis: {
                            analysisDate: event.analysis?.analysisDate || '',
                            conclusionDate: event.analysis?.conclusionDate || '',
                            conclusions: event.analysis?.conclusions || '',
                            actionPlans: event.analysis?.actionPlans || [],
                        }
                    });
                    setAttachments(event.attachments || []);
                    if(event.analysis?.analysisAttachmentUrl){
                        setAnalysisAttachment({
                            name: event.analysis.analysisAttachmentName!,
                            url: event.analysis.analysisAttachmentUrl!,
                            path: event.analysis.analysisAttachmentPath
                        });
                    }
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Evento não encontrado.' });
                    router.push('/dashboard/event-log');
                }
            } catch (error) {
                console.error("Error fetching event: ", error);
            }
        };

        fetchDependencies();
        fetchEvent();

    }, [plantId, isLoading, eventId, router, toast]);

    const handleAddActionPlan = () => {
        setCurrentEventData(prev => ({
            ...prev,
            analysis: {
                ...prev.analysis,
                actionPlans: [...(prev.analysis.actionPlans || []), { action: '', responsavel: '', deadline: '' }]
            }
        }));
    };

    const handleActionPlanChange = (index: number, field: keyof ActionPlanData, value: string) => {
        setCurrentEventData(prev => {
            const newActionPlans = [...(prev.analysis.actionPlans || [])];
            newActionPlans[index] = { ...newActionPlans[index], [field]: value };
            return {
                ...prev,
                analysis: {
                    ...prev.analysis,
                    actionPlans: newActionPlans
                }
            };
        });
    };

    const handleRemoveActionPlan = (index: number) => {
        setCurrentEventData(prev => ({
            ...prev,
            analysis: {
                ...prev.analysis,
                actionPlans: (prev.analysis.actionPlans || []).filter((_, i) => i !== index)
            }
        }));
    };


    const handleAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files;
        if (files) {
        const newAttachments: AttachmentState[] = await Promise.all(
            Array.from(files).map(async file => {
            const compressedDataUrl = await compressImage(file);
            return { name: file.name, url: compressedDataUrl, path: '' };
            })
        );
        setAttachments(prev => [...prev, ...newAttachments]);
        }
    };
    
    const handleAnalysisAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
          const compressedDataUrl = await compressImage(file);
          setAnalysisAttachment({ name: file.name, url: compressedDataUrl });
        }
    };

    const handleRemoveAttachment = (index: number) => {
        setAttachments(prev => prev.filter((_, i) => i !== index));
    };

    const handleSaveEvent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!plantId || !plantName) {
            toast({ variant: 'destructive', title: 'Erro', description: 'Planta/Projeto não identificado.' });
            return;
        }
        setIsSubmitting(true);
        try {
            const uploadedAttachments: Attachment[] = [];
            const originalAttachments = editingEvent?.attachments || [];
            for (const att of attachments) {
                if (att.url.startsWith('data:')) { // New photo
                    const filePath = `event-attachments/${Date.now()}-${att.name}`;
                    const storageRef = ref(storage, filePath);
                    await uploadString(storageRef, att.url, 'data_url');
                    const downloadURL = await getDownloadURL(storageRef);
                    uploadedAttachments.push({ url: downloadURL, name: att.name, path: filePath });
                } else { // Existing photo
                    uploadedAttachments.push(att as Attachment);
                }
            }
            const attachmentsToDelete = originalAttachments.filter(
                origAtt => !uploadedAttachments.some(updAtt => updAtt.path === origAtt.path)
            );
            for (const att of attachmentsToDelete) {
                if (att.path) await deleteObject(ref(storage, att.path));
            }
            
            let analysisAttachmentData = { 
                url: editingEvent?.analysis?.analysisAttachmentUrl || null, 
                name: editingEvent?.analysis?.analysisAttachmentName || null,
                path: editingEvent?.analysis?.analysisAttachmentPath || null,
            };
            if (analysisAttachment && analysisAttachment.url.startsWith('data:')) {
                const anlsFilePath = `event-analysis-attachments/${Date.now()}-${analysisAttachment.name}`;
                const anlsStorageRef = ref(storage, anlsFilePath);
                await uploadString(anlsStorageRef, analysisAttachment.url, 'data_url');
                const anlsDownloadURL = await getDownloadURL(anlsStorageRef);
                analysisAttachmentData = { url: anlsDownloadURL, name: analysisAttachment.name, path: anlsFilePath };
            } else if (!analysisAttachment && editingEvent?.analysis?.analysisAttachmentPath) {
                await deleteObject(ref(storage, editingEvent.analysis.analysisAttachmentPath));
                analysisAttachmentData = { url: null, name: null, path: null };
            }

            const eventDataToSave = {
                plantId: plantId,
                plantName,
                dateTime: currentEventData.dateTime ? currentEventData.dateTime.toISOString() : new Date().toISOString(),
                location: currentEventData.location!,
                description: currentEventData.description!,
                involvedCount: Number(currentEventData.involvedCount) || 0,
                processingStatus: currentEventData.processingStatus!,
                attachments: uploadedAttachments,
                needsAnalysis: currentEventData.needsAnalysis!,
                analysis: currentEventData.needsAnalysis === 'Sim' ? {
                    ...currentEventData.analysis,
                    analysisAttachmentUrl: analysisAttachmentData.url,
                    analysisAttachmentName: analysisAttachmentData.name,
                    analysisAttachmentPath: analysisAttachmentData.path
                } : null,
            };

            let eventDocId = editingEvent?.id;

            if (editingEvent) {
                const eventDocRef = doc(db, 'event-log', editingEvent.id);
                await setDoc(eventDocRef, eventDataToSave, { merge: true });
            } else {
                const docRef = await addDoc(collection(db, 'event-log'), eventDataToSave);
                eventDocId = docRef.id;
            }

            if (eventDataToSave.needsAnalysis === 'Sim' && eventDataToSave.analysis?.actionPlans && eventDocId && !editingEvent) {
                for (const ap of eventDataToSave.analysis.actionPlans) {
                     const newActionPlan: Omit<ActionPlan, 'id'> = {
                        plantId: plantId,
                        plantName: plantName || '',
                        inspectionId: `EVT-${eventDocId.substring(0,8)}`, // Custom ID to link to event
                        deviation: eventDataToSave.description,
                        action: ap.action,
                        deadline: new Date(ap.deadline).toISOString(),
                        responsavel: ap.responsavel,
                        status: 'Aberta',
                        location: eventDataToSave.location,
                        inspectionDate: eventDataToSave.dateTime,
                        createdBy: 'Sistema (Registro de Evento)',
                        history: [{
                            timestamp: new Date().toISOString(),
                            user: 'Sistema',
                            action: 'Plano de Ação Criado a partir de Registro de Evento',
                        }]
                    };
                    await addDoc(collection(db, 'action-plans'), newActionPlan);
                }
            }


            toast({ title: 'Sucesso', description: `Evento ${editingEvent ? 'atualizado' : 'criado'} com sucesso.` });
            router.push('/dashboard/event-log');
        } catch (error) {
            console.error("Error saving event: ", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o evento.' });
        } finally {
            setIsSubmitting(false);
        }
    };
    
    if (isLoading) {
        return <div className="flex justify-center items-center h-screen"><p>Carregando...</p></div>;
    }

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{pageTitle}</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        {editingEvent ? 'Modifique os campos abaixo para atualizar a ocorrência.' : 'Preencha os campos abaixo para registrar uma nova ocorrência.'}
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveEvent}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                             <div className="grid items-center gap-1.5">
                                <Label htmlFor="eventDate">Data do Evento</Label>
                                 <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !currentEventData.dateTime && "text-muted-foreground")}>
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {currentEventData.dateTime ? format(currentEventData.dateTime, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={currentEventData.dateTime} onSelect={(d) => setCurrentEventData(prev => ({ ...prev, dateTime: d }))} initialFocus locale={ptBR} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="location">Local</Label>
                                <Input id="location" value={currentEventData.location || ''} onChange={(e) => setCurrentEventData({ ...currentEventData, location: e.target.value })} placeholder="Ex: Setor de Montagem" />
                            </div>
                            <div className="grid items-center gap-1.5">
                                <Label htmlFor="involvedCount">Número de envolvidos</Label>
                                <Input id="involvedCount" type="number" value={currentEventData.involvedCount ?? 0} onChange={(e) => setCurrentEventData({ ...currentEventData, involvedCount: Number(e.target.value) })} placeholder="Ex: 5" />
                            </div>
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="description">Descrição do Evento</Label>
                            <Textarea id="description" value={currentEventData.description || ''} onChange={(e) => setCurrentEventData({ ...currentEventData, description: e.target.value })} placeholder="Descreva o que aconteceu" />
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label htmlFor="attachment">Anexo (Foto)</Label>
                            <Input id="attachment" type="file" accept="image/*" className="hidden" onChange={handleAttachmentChange} multiple />
                            <Button type="button" variant="outline" onClick={() => document.getElementById('attachment')?.click()}>
                                <Upload className="mr-2 h-4 w-4"/>
                                Adicionar Anexo(s)
                            </Button>
                            {attachments.length > 0 && (
                                <div className="flex flex-wrap gap-2 mt-2">
                                {attachments.map((att, index) => (
                                    <div key={index} className="relative">
                                        <Image src={att.url} alt="Preview" width={80} height={80} className="rounded-md object-cover" data-ai-hint="attachment preview" />
                                        <Button variant="ghost" size="icon" className="absolute top-0 right-0 h-6 w-6" onClick={() => handleRemoveAttachment(index)}>
                                        <XIcon className="h-4 w-4 text-white bg-black/50 rounded-full" />
                                        </Button>
                                    </div>
                                ))}
                                </div>
                            )}
                        </div>
                        <div className="grid items-center gap-1.5">
                            <Label>Processamento</Label>
                            <RadioGroup
                                value={currentEventData.processingStatus}
                                onValueChange={(v: 'Em andamento' | 'Concluído') => setCurrentEventData(prev => ({...prev, processingStatus: v}))}
                                className="flex gap-4 pt-2"
                            >
                                <div className="flex items-center space-x-2">
                                <RadioGroupItem value="Em andamento" id="processing-ongoing" />
                                <Label htmlFor="processing-ongoing" className="font-semibold text-yellow-600">Em andamento</Label>
                                </div>
                                <div className="flex items-center space-x-2">
                                <RadioGroupItem value="Concluído" id="processing-done" />
                                <Label htmlFor="processing-done" className="font-semibold text-green-600">Concluído</Label>
                                </div>
                            </RadioGroup>
                        </div>
                        
                        {currentEventData.processingStatus === 'Concluído' && (
                        <div className="p-4 border rounded-lg bg-muted/50 mt-2 space-y-4">
                            <div className="grid items-center gap-1.5">
                                <Label>Necessita Análise?</Label>
                                <RadioGroup
                                    value={currentEventData.needsAnalysis}
                                    onValueChange={(v: 'Sim' | 'Não') => setCurrentEventData(prev => ({...prev, needsAnalysis: v}))}
                                    className="flex gap-4 pt-2"
                                >
                                    <div className="flex items-center space-x-2"><RadioGroupItem value="Sim" id="analysis-yes" /><Label htmlFor="analysis-yes">Sim</Label></div>
                                    <div className="flex items-center space-x-2"><RadioGroupItem value="Não" id="analysis-no" /><Label htmlFor="analysis-no">Não</Label></div>
                                </RadioGroup>
                            </div>
                            
                            {currentEventData.needsAnalysis === 'Sim' && (
                                <Accordion type="single" collapsible className="w-full" defaultValue="item-1">
                                    <AccordionItem value="item-1">
                                        <AccordionTrigger className="font-semibold">Detalhes da Análise e Planos de Ação</AccordionTrigger>
                                        <AccordionContent className="space-y-4 pt-4 border-t">
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="grid items-center gap-1.5">
                                                    <Label htmlFor="analysisDate">Data da Análise</Label>
                                                    <Input id="analysisDate" type="date" value={currentEventData.analysis?.analysisDate || ''} onChange={(e) => setCurrentEventData(prev => ({ ...prev, analysis: { ...prev.analysis!, analysisDate: e.target.value } }))} />
                                                </div>
                                                <div className="grid items-center gap-1.5">
                                                    <Label htmlFor="conclusionDate">Data de Conclusão</Label>
                                                    <Input id="conclusionDate" type="date" value={currentEventData.analysis?.conclusionDate || ''} onChange={(e) => setCurrentEventData(prev => ({ ...prev, analysis: { ...prev.analysis!, conclusionDate: e.target.value } }))} />
                                                </div>
                                            </div>
                                             <div className="space-y-2">
                                                <Label htmlFor="conclusions">Conclusões da Análise</Label>
                                                <Textarea id="conclusions" value={currentEventData.analysis.conclusions} onChange={(e) => setCurrentEventData(prev => ({ ...prev, analysis: { ...prev.analysis, conclusions: e.target.value } }))} placeholder="Descreva as conclusões da análise..." />
                                            </div>

                                            <div className="space-y-2">
                                                <Label htmlFor="analysisAttachment">Anexo da Análise</Label>
                                                <Input id="analysisAttachment" type="file" className="hidden" onChange={handleAnalysisAttachmentChange} />
                                                <Button type="button" variant="outline" onClick={() => document.getElementById('analysisAttachment')?.click()}>
                                                    <Upload className="mr-2 h-4 w-4" />
                                                    {analysisAttachment ? 'Alterar Anexo' : 'Carregar Anexo'}
                                                </Button>
                                                {analysisAttachment && (
                                                    <div className="flex items-center gap-2">
                                                        <Image src={analysisAttachment.url} alt="Preview do anexo da análise" width={40} height={40} className="rounded-md object-cover" data-ai-hint="attachment preview" />
                                                        <span className="text-sm text-muted-foreground truncate max-w-[120px]">{analysisAttachment.name}</span>
                                                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setAnalysisAttachment(null)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="space-y-4">
                                                <div className="flex items-center justify-between">
                                                    <Label>Planos de Ação</Label>
                                                    <Button type="button" variant="outline" size="icon" onClick={handleAddActionPlan}>
                                                      <PlusCircle className="h-4 w-4"/>
                                                    </Button>
                                                </div>
                                                {(currentEventData.analysis.actionPlans || []).map((ap, index) => (
                                                    <div key={index} className="p-3 border rounded-md space-y-3 relative bg-background">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            className="absolute top-1 right-1 h-6 w-6"
                                                            onClick={() => handleRemoveActionPlan(index)}
                                                        >
                                                            <Trash2 className="h-4 w-4 text-destructive" />
                                                        </Button>
                                                        <div className="grid items-center gap-1.5">
                                                          <Label htmlFor={`ap-action-${index}`}>Ação Corretiva</Label>
                                                          <Textarea id={`ap-action-${index}`} value={ap.action} onChange={(e) => handleActionPlanChange(index, 'action', e.target.value)} placeholder="Descreva a ação a ser tomada" />
                                                        </div>
                                                        <div className="grid grid-cols-2 gap-4">
                                                           <div className="grid items-center gap-1.5">
                                                              <Label htmlFor={`ap-responsavel-${index}`}>Responsável</Label>
                                                              <Select value={ap.responsavel} onValueChange={v => handleActionPlanChange(index, 'responsavel', v)}>
                                                                  <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                                                                  <SelectContent>
                                                                      {employees.map(e => <SelectItem key={e.id} value={e.name}>{e.name}</SelectItem>)}
                                                                  </SelectContent>
                                                              </Select>
                                                           </div>
                                                            <div className="grid items-center gap-1.5">
                                                              <Label htmlFor={`ap-deadline-${index}`}>Prazo</Label>
                                                              <Input id={`ap-deadline-${index}`} type="date" value={ap.deadline} onChange={(e) => handleActionPlanChange(index, 'deadline', e.target.value)} />
                                                           </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </AccordionContent>
                                    </AccordionItem>
                                </Accordion>
                            )}
                        </div>
                        )}

                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? 'Salvando...' : 'Salvar Evento'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </div>
    );
}
