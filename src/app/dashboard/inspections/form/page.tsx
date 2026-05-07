
'use client';

import React, { useState, useRef, createRef, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Calendar as CalendarIcon, Paperclip, AlertTriangle, Info, Trash2, ArrowLeft, FileText, HelpCircle, PlusCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, parseISO } from 'date-fns';
import { cn, compressImage } from '@/lib/utils';
import { ptBR } from 'date-fns/locale';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { collection, getDocs, addDoc, doc, setDoc, query, orderBy, getDoc } from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import type { ActionPlan } from '../../action-plans/page';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { useIsMobile } from '@/hooks/use-mobile';


interface InspectionForm {
  id: string;
  name: string;
  inspectionArea: 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
  items: { id: number, text: string }[];
}

type Status = 'Conforme' | 'Não Conforme' | 'Não Aplicável';
type Severity = 'Alta' | 'Moderada' | 'Baixo' | 'Não aplicável';
type ImmediateAction = 'Nenhuma' | 'Interdição' | 'Ver e agir';
type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';

interface User {
  id: string;
  name: string;
  profile: string;
}

interface Employee {
  id: string;
  name: string;
  status: 'Ativo' | 'Inativo';
}

interface ItemState {
  item: string;
  status: Status | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentPath: string | null;
  attachmentFile?: {
      name: string;
      url: string;
  } | null;
  immediateActionEvidenceFile?: {
      name: string;
      url: string;
  } | null;
  actionPlan?: {
    deviation: string;
    action: string;
    deadline: string;
    responsavel: string;
    severity: Severity;
    immediateAction: ImmediateAction;
  };
}

interface InspectionRecord {
    id: string;
    plantId: string;
    plantName: string;
    date: string;
    author: string;
    authorId: string;
    authorProfile: string;
    location: string;
    inspectionArea: InspectionArea;
    formName: string;
    formId: string;
    status: 'Aprovada' | 'Reprovada';
    items: Omit<ItemState, 'attachmentFile' | 'immediateActionEvidenceFile'>[];
}


export default function InspectionFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const inspectionId = searchParams.get('id');
    const { toast } = useToast();
    const isMobile = useIsMobile();

    const [authorId, setAuthorId] = useState('');
    const [location, setLocation] = useState('');
    const [inspectionArea, setInspectionArea] = useState<InspectionArea | ''>('');
    const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
    const [inspectionDate, setInspectionDate] = useState<Date | undefined>(new Date());
    const [itemStates, setItemStates] = useState<{ [key: string]: ItemState }>({});
    const [extraItems, setExtraItems] = useState<{ id: string, text: string }[]>([]);
    
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [users, setUsers] = useState<User[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [inspectionForms, setInspectionForms] = useState<InspectionForm[]>([]);
    const [editingInspection, setEditingInspection] = useState<InspectionRecord | null>(null);
    const [pageTitle, setPageTitle] = useState('Registrar Nova Inspeção');
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);
    
    const fileInputRefs = useRef<{ [key: string]: React.RefObject<HTMLInputElement> }>({});
    const immediateActionEvidenceFileInputRefs = useRef<{ [key: string]: React.RefObject<HTMLInputElement> }>({});
    
    const availableForms = useMemo(() => {
        if (!inspectionArea) return [];
        return inspectionForms.filter(form => form.inspectionArea === inspectionArea);
    }, [inspectionArea, inspectionForms]);


    const selectedForm = inspectionForms.find(f => f.id === selectedFormId);
    const selectedAuthor = useMemo(() => users.find(u => u.id === authorId), [authorId, users]);
  
    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);
        
        const fetchDependencies = async () => {
            try {
                const [usersSnapshot, formsSnapshot, employeesSnapshot] = await Promise.all([
                    getDocs(query(collection(db, 'users'), orderBy('name'))),
                    getDocs(query(collection(db, 'inspection-forms'), orderBy('createdAt', 'desc'))),
                    getDocs(query(collection(db, 'employees'), orderBy('name')))
                ]);

                const fetchedUsers: User[] = [];
                usersSnapshot.forEach((doc) => {
                    fetchedUsers.push({ id: doc.id, ...doc.data() } as User);
                });
                setUsers(fetchedUsers);

                const fetchedForms: InspectionForm[] = [];
                formsSnapshot.forEach((doc) => {
                    fetchedForms.push({ id: doc.id, ...doc.data() } as InspectionForm);
                });
                setInspectionForms(fetchedForms);
                
                const fetchedEmployees: Employee[] = [];
                employeesSnapshot.forEach((doc) => {
                    fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
                });
                setEmployees(fetchedEmployees);
            } catch (error) {
                console.error("Error fetching dependencies: ", error);
            }
        };

        const fetchInspectionData = async (id: string) => {
            try {
                const docRef = doc(db, 'inspections', id);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const inspection = { id: docSnap.id, ...docSnap.data() } as InspectionRecord;
                    setEditingInspection(inspection);
                    setInspectionDate(parseISO(inspection.date));
                    setAuthorId(inspection.authorId);
                    setLocation(inspection.location);
                    setInspectionArea(inspection.inspectionArea);
                    setSelectedFormId(inspection.formId);
                    setPageTitle('Editar Inspeção');

                    const newItemStates: { [key: string]: ItemState } = {};
                    inspection.items.forEach(item => {
                      newItemStates[item.item] = {
                        ...item,
                        attachmentFile: item.attachmentUrl ? { name: item.attachmentName || 'anexo', url: item.attachmentUrl } : null,
                      };
                    });
                    setItemStates(newItemStates);
                } else {
                    console.error("No such inspection!");
                    router.push('/dashboard/inspections');
                }
            } catch (error) {
                console.error("Error fetching inspection data: ", error);
            }
        };

        fetchDependencies().then(() => {
            if (inspectionId) {
                fetchInspectionData(inspectionId);
            }
        });
    }, [inspectionId, router]);

    useEffect(() => {
        if (selectedFormId && !editingInspection) {
            setExtraItems([{ id: `extra-${Date.now()}`, text: '' }]);
        } else if (!selectedFormId) {
            setExtraItems([]);
        }
    }, [selectedFormId, editingInspection]);

    const handleAddExtraItem = () => {
        setExtraItems(prev => [...prev, { id: `extra-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`, text: '' }]);
    };

    const handleRemoveExtraItem = (id: string) => {
        setExtraItems(prev => prev.filter(item => item.id !== id));
        setItemStates(prev => {
            const newState = { ...prev };
            delete newState[id];
            return newState;
        });
    };

    const handleExtraItemTextChange = (id: string, text: string) => {
        setExtraItems(prev => prev.map(item => item.id === id ? { ...item, text } : item));
        setItemStates(prev => {
            if (prev[id]) {
                return { 
                    ...prev, 
                    [id]: { 
                        ...prev[id], 
                        item: text, 
                        actionPlan: prev[id].actionPlan ? { ...prev[id].actionPlan, deviation: text } : undefined 
                    } 
                };
            }
            return prev;
        });
    };

    const handleStatusChange = (key: string, status: Status, itemText: string) => {
        const newState: ItemState = { 
            ...(itemStates[key] || { item: itemText, status: null, attachmentUrl: null, attachmentName: null, attachmentPath: null }), 
            status,
            item: itemText 
        };
        if (status === 'Não Conforme' && !newState.actionPlan) {
          newState.actionPlan = { deviation: itemText, action: '', deadline: '', responsavel: '', severity: 'Não aplicável', immediateAction: 'Nenhuma' };
        }
        if (status !== 'Não Conforme') {
          delete newState.actionPlan;
        }
        setItemStates({ ...itemStates, [key]: newState });
    };

    const handleActionPlanChange = (key: string, field: keyof NonNullable<ItemState['actionPlan']>, value: string) => {
        const currentItemState = itemStates[key];
        if (currentItemState && currentItemState.actionPlan) {
            const newActionPlan = { ...currentItemState.actionPlan, [field]: value };
            
            if (field === 'immediateAction' && value === 'Ver e agir') {
                newActionPlan.deadline = format(new Date(), 'yyyy-MM-dd');
            }
    
            setItemStates({ ...itemStates, [key]: { ...currentItemState, actionPlan: newActionPlan } });
        }
    };

    const handleAttachmentClick = (key: string) => {
        if (!fileInputRefs.current[key]) {
            fileInputRefs.current[key] = createRef<HTMLInputElement>();
        }
        fileInputRefs.current[key]?.current?.click();
    };

    const handleFileChange = async (key: string, itemText: string, event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const isImage = file.type.startsWith('image/');
            let dataUrl: string;

            if (isImage) {
                dataUrl = await compressImage(file);
            } else {
                dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(file);
                });
            }

            setItemStates(prev => ({
                ...prev,
                [key]: {
                ...(prev[key] || { item: itemText, status: null, attachmentUrl: null, attachmentName: null, attachmentPath: null }),
                attachmentFile: {
                    name: file.name,
                    url: dataUrl,
                },
                },
            }));
        }
    };
  
    const handleRemoveAttachment = (key: string) => {
        setItemStates(prev => {
            const newState = { ...prev };
            if (newState[key]) {
                newState[key].attachmentFile = null;
                newState[key].attachmentUrl = null;
                newState[key].attachmentName = null;
            }
            return newState;
        });
    };

    const handleImmediateActionEvidenceClick = (key: string) => {
        if (!immediateActionEvidenceFileInputRefs.current[key]) {
            immediateActionEvidenceFileInputRefs.current[key] = createRef<HTMLInputElement>();
        }
        immediateActionEvidenceFileInputRefs.current[key]?.current?.click();
    };

    const handleImmediateActionEvidenceFileChange = async (key: string, event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const dataUrl = await compressImage(file);
            setItemStates(prev => ({
                ...prev,
                [key]: {
                    ...prev[key],
                    immediateActionEvidenceFile: { name: file.name, url: dataUrl },
                }
            }));
        }
    };

    const handleRemoveImmediateActionEvidence = (key: string) => {
        setItemStates(prev => {
            const newState = { ...prev };
            if (newState[key]) {
                newState[key].immediateActionEvidenceFile = null;
            }
            return newState;
        });
    };

    const handleInspectionSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        setIsSubmitting(true);

        if (!authorId || !location || !inspectionArea || !selectedFormId || !selectedForm || !selectedAuthor || !plantId || !plantName) {
            alert("Por favor, preencha o cabeçalho da inspeção, selecione um formulário e certifique-se de que a planta está selecionada.");
            setIsSubmitting(false);
            return;
        }
        
        const allItemsToCheck = [
            ...selectedForm.items.map(i => ({ key: i.text, text: i.text })),
            ...extraItems.filter(ei => ei.text.trim()).map(ei => ({ key: ei.id, text: ei.text }))
        ];

        for (const item of allItemsToCheck) {
            const state = itemStates[item.key];
            if (state?.status === 'Não Conforme') {
                const actionPlan = state.actionPlan;
                if (!actionPlan || !actionPlan.deviation || !actionPlan.action || !actionPlan.deadline || !actionPlan.responsavel) {
                    alert(`Por favor, preencha todos os campos do Plano de Ação para o item: "${item.text}"`);
                    setIsSubmitting(false);
                    return;
                }
                if (actionPlan.immediateAction === 'Ver e agir' && !state.immediateActionEvidenceFile) {
                    alert(`A evidência é obrigatória para a Ação Imediata 'Ver e agir' do item: "${item.text}"`);
                    setIsSubmitting(false);
                    return;
                }
                if (actionPlan.immediateAction !== 'Ver e agir' && !state.attachmentFile && !state.attachmentUrl) {
                    alert(`O anexo é obrigatório para o item não conforme: "${item.text}"`);
                    setIsSubmitting(false);
                    return;
                }
            }
        }
        
        interface ProcessedItemState extends Omit<ItemState, 'attachmentFile' | 'immediateActionEvidenceFile'> {
            originalKey: string;
        }
        const finalItemStatesWithKey: ProcessedItemState[] = [];

        const processItemState = async (key: string, text: string): Promise<ProcessedItemState> => {
            const state = itemStates[key] || { item: text, status: null, attachmentUrl: null, attachmentName: null, attachmentPath: null };
            let attachmentData = {
                url: state.attachmentUrl || null,
                name: state.attachmentName || null,
                path: state.attachmentPath || null,
            };
            if (state.attachmentFile) {
                const file = state.attachmentFile;
                const filePath = `inspection-attachments/${Date.now()}-${file.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, file.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                attachmentData = { url: downloadURL, name: file.name, path: filePath };
            }
            return {
              item: text,
              status: state.status,
              attachmentUrl: attachmentData.url,
              attachmentName: attachmentData.name,
              attachmentPath: attachmentData.path,
              actionPlan: state.actionPlan,
              originalKey: key
            };
        };

        for (const item of selectedForm.items) {
            finalItemStatesWithKey.push(await processItemState(item.text, item.text));
        }
        for (const item of extraItems) {
            if (item.text.trim()) {
                finalItemStatesWithKey.push(await processItemState(item.id, item.text));
            }
        }

        const hasNonConformity = finalItemStatesWithKey.some(s => s.status === 'Não Conforme');
            
        const recordData: Omit<InspectionRecord, 'id'> = {
            plantId: plantId || '',
            plantName: plantName || '',
            date: (inspectionDate || new Date()).toISOString(),
            author: selectedAuthor.name || '',
            authorId: selectedAuthor.id || '',
            authorProfile: selectedAuthor.profile || '',
            location: location || '',
            inspectionArea: inspectionArea || 'Segurança',
            formName: selectedForm.name || '',
            formId: selectedForm.id || '',
            status: hasNonConformity ? 'Reprovada' : 'Aprovada',
            items: finalItemStatesWithKey.map(({ originalKey, ...item }) => {
                const cleanedItem = { ...item };
                // Firebase rejects undefined fields. Ensure optional objects are handled.
                if (cleanedItem.actionPlan === undefined) {
                    delete cleanedItem.actionPlan;
                }
                return cleanedItem;
            }),
        };

        if (isMobile && !navigator.onLine) {
            const unsyncedInspectionsStr = localStorage.getItem('unsyncedInspections');
            const unsyncedInspections = unsyncedInspectionsStr ? JSON.parse(unsyncedInspectionsStr) : [];
            unsyncedInspections.push({ ...recordData, id: `offline-${Date.now()}` });
            localStorage.setItem('unsyncedInspections', JSON.stringify(unsyncedInspections));
            toast({ title: 'Inspeção salva offline', description: 'Será sincronizada quando houver conexão.' });
            router.push('/dashboard');
            setIsSubmitting(false);
            return;
        }

        try {
            if (editingInspection) {
                const inspectionDocRef = doc(db, 'inspections', editingInspection.id);
                await setDoc(inspectionDocRef, recordData, { merge: true });
                toast({ title: 'Inspeção atualizada com sucesso.' });
            } else {
                const inspectionDocRef = await addDoc(collection(db, 'inspections'), recordData);
                
                const actionPlanPromises = finalItemStatesWithKey
                    .filter(s => s.status === 'Não Conforme' && s.actionPlan)
                    .map(async s => {
                        const ap = s.actionPlan!;
                        const originalState = itemStates[s.originalKey];
                        const isVerEAgir = ap.immediateAction === 'Ver e agir';

                        let actionPlanEvidenceData = { url: null, name: null, path: null };

                        if (isVerEAgir && originalState?.immediateActionEvidenceFile) {
                            const file = originalState.immediateActionEvidenceFile;
                            const filePath = `action-plan-attachments/${Date.now()}-${file.name}`;
                            const storageRef = ref(storage, filePath);
                            await uploadString(storageRef, file.url, 'data_url');
                            const downloadURL = await getDownloadURL(storageRef);
                            actionPlanEvidenceData = { url: downloadURL, name: file.name, path: filePath };
                        }

                        const newActionPlan: Omit<ActionPlan, 'id'> = {
                            inspectionId: inspectionDocRef.id,
                            deviation: ap.deviation || '',
                            action: ap.action || '',
                            deadline: new Date(ap.deadline).toISOString(),
                            responsavel: ap.responsavel || '',
                            status: isVerEAgir ? 'Concluída' : 'Aberta',
                            location: location || '',
                            inspectionDate: recordData.date,
                            createdBy: selectedAuthor.name || '',
                            plantId: plantId || '',
                            plantName: plantName || '',
                            history: [{
                                timestamp: new Date().toISOString(),
                                user: 'Sistema (Inspeção)',
                                action: isVerEAgir ? 'Ação Imediata Concluída ("Ver e Agir")' : 'Plano de Ação Criado',
                            }],
                            ...(isVerEAgir && {
                                completionDate: new Date().toISOString(),
                                implementedAction: `Ação imediata 'Ver e agir' executada.`,
                            }),
                            attachmentUrl: isVerEAgir ? actionPlanEvidenceData.url : null,
                            attachmentName: isVerEAgir ? actionPlanEvidenceData.name : null,
                            attachmentPath: isVerEAgir ? actionPlanEvidenceData.path : null,
                        };
                        return addDoc(collection(db, 'action-plans'), newActionPlan);
                    });
                
                await Promise.all(actionPlanPromises);
                toast({ title: 'Inspeção registrada com sucesso.' });
            }

            if (isMobile) {
                router.push('/dashboard');
            } else {
                router.push('/dashboard/inspections');
            }

        } catch (error) {
            console.error("Error saving inspection or action plans: ", error);
            alert("Ocorreu um erro ao salvar a inspeção.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const renderItemRow = (id: string, text: string, index: number, isExtra: boolean = false) => {
        const currentAttachment = itemStates[id]?.attachmentFile;
        const isImage = currentAttachment?.url?.startsWith('data:image');
        const immediateActionEvidence = itemStates[id]?.immediateActionEvidenceFile;
        const status = itemStates[id]?.status || '';

        if (!fileInputRefs.current[id]) fileInputRefs.current[id] = createRef<HTMLInputElement>();
        if (!immediateActionEvidenceFileInputRefs.current[id]) immediateActionEvidenceFileInputRefs.current[id] = createRef<HTMLInputElement>();

        return (
            <div key={id} className="border p-4 rounded-lg bg-card/50">
                <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div className="flex-1 space-y-2">
                            {isExtra ? (
                                <div className="space-y-2">
                                    <Label className="font-semibold">Item Adicional {index}</Label>
                                    <div className="flex items-center gap-2">
                                        <Input 
                                            placeholder="Descreva o que está sendo inspecionado..." 
                                            value={text} 
                                            onChange={(e) => handleExtraItemTextChange(id, e.target.value)}
                                            className="max-w-xl"
                                        />
                                        <Button 
                                            type="button" 
                                            variant="ghost" 
                                            size="icon" 
                                            className="text-destructive shrink-0"
                                            onClick={() => handleRemoveExtraItem(id)}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            ) : (
                                <Label className="font-semibold">{index}. {text}</Label>
                            )}
                        </div>
                        
                        <div className="flex items-center gap-4">
                            <RadioGroup
                                onValueChange={(value: Status) => handleStatusChange(id, value, text)}
                                className="flex items-center gap-4"
                                value={status}
                            >
                                <div className="flex items-center space-x-2"><RadioGroupItem value="Conforme" id={`c-${id}`} /><Label htmlFor={`c-${id}`}>C</Label></div>
                                <div className="flex items-center space-x-2"><RadioGroupItem value="Não Conforme" id={`nc-${id}`} /><Label htmlFor={`nc-${id}`}>NC</Label></div>
                                <div className="flex items-center space-x-2"><RadioGroupItem value="Não Aplicável" id={`na-${id}`} /><Label htmlFor={`na-${id}`}>NA</Label></div>
                            </RadioGroup>
                            <Button type="button" variant="outline" size="icon" onClick={() => handleAttachmentClick(id)}>
                                <Paperclip className={cn("h-4 w-4", (itemStates[id]?.attachmentUrl || itemStates[id]?.attachmentFile) && "text-primary")} />
                            </Button>
                            <input
                                type="file"
                                ref={fileInputRefs.current[id]}
                                onChange={(e) => handleFileChange(id, text, e)}
                                className="hidden"
                                accept="image/*,.pdf,.doc,.docx"
                            />
                        </div>
                    </div>

                    {currentAttachment && (
                        <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                            {isImage ? (
                                <Image src={currentAttachment.url} alt="Preview" width={40} height={40} className="rounded-md object-cover" data-ai-hint="attachment preview" />
                            ) : (
                                <FileText className="h-6 w-6" />
                            )}
                            <span className="truncate max-w-xs">{currentAttachment.name}</span>
                            <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleRemoveAttachment(key)}>
                                <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                        </div>
                    )}

                    {itemStates[id]?.status === 'Não Conforme' && (
                        <div className="mt-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg space-y-4 dark:bg-yellow-900/20 dark:border-yellow-800">
                            <h4 className="font-semibold flex items-center text-yellow-800 dark:text-yellow-300"><AlertTriangle className="h-4 w-4 mr-2" /> Plano de Ação</h4>
                            <div className="space-y-2">
                                <Label>Ação imediata</Label>
                                <Select
                                    value={itemStates[id]?.actionPlan?.immediateAction}
                                    onValueChange={(value) => handleActionPlanChange(id, 'immediateAction', value)}
                                >
                                    <SelectTrigger><SelectValue placeholder="Selecione a ação imediata" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Nenhuma">Nenhuma</SelectItem>
                                        <SelectItem value="Interdição">Interdição</SelectItem>
                                        <SelectItem value="Ver e agir">Ver e agir</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {itemStates[id]?.actionPlan?.immediateAction === 'Ver e agir' && (
                                <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg space-y-2 dark:bg-blue-900/20 dark:border-blue-800">
                                    <Label>Evidência da Ação Imediata</Label>
                                    <div className="flex items-center gap-2">
                                        <Button type="button" variant="outline" size="sm" onClick={() => handleImmediateActionEvidenceClick(id)}>
                                            <Paperclip className="h-4 w-4 mr-2" /> Anexar Evidência
                                        </Button>
                                        {immediateActionEvidence && (
                                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                <Image src={immediateActionEvidence.url} alt="Preview" width={40} height={40} className="rounded-md object-cover" data-ai-hint="action evidence" />
                                                <span>{immediateActionEvidence.name}</span>
                                                <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleRemoveImmediateActionEvidence(id)}>
                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                    <input
                                        type="file"
                                        ref={immediateActionEvidenceFileInputRefs.current[id]}
                                        onChange={(e) => handleImmediateActionEvidenceFileChange(id, e)}
                                        className="hidden"
                                        accept="image/*"
                                    />
                                </div>
                            )}

                            <div className="grid md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                <Label>Desvio Identificado</Label>
                                <Textarea placeholder="Descreva o problema..." value={itemStates[id]?.actionPlan?.deviation || ''} onChange={e => handleActionPlanChange(id, 'deviation', e.target.value)} required/>
                                </div>
                                <div className="space-y-2">
                                    <Label>{itemStates[id]?.actionPlan?.immediateAction === 'Ver e agir' ? 'Ação Implementada' : 'Ação Requerida'}</Label>
                                    <Textarea 
                                        placeholder={itemStates[id]?.actionPlan?.immediateAction === 'Ver e agir' ? "Descreva a ação que foi implementada..." : "Descreva a ação corretiva..."} 
                                        value={itemStates[id]?.actionPlan?.action || ''} 
                                        onChange={e => handleActionPlanChange(id, 'action', e.target.value)} 
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                <Label>Prazo</Label>
                                <Input
                                    type="date"
                                    value={itemStates[id]?.actionPlan?.deadline || ''}
                                    onChange={e => handleActionPlanChange(id, 'deadline', e.target.value)}
                                    required
                                    readOnly={itemStates[id]?.actionPlan?.immediateAction === 'Ver e agir'}
                                />
                                </div>
                                <div className="space-y-2">
                                <Label>Responsável</Label>
                                <Select value={itemStates[id]?.actionPlan?.responsavel} onValueChange={v => handleActionPlanChange(id, 'responsavel', v)} required>
                                  <SelectTrigger><SelectValue placeholder="Selecione um responsável..." /></SelectTrigger>
                                  <SelectContent>
                                    {employees.map(emp => <SelectItem key={emp.id} value={emp.name}>{emp.name}</SelectItem>)}
                                  </SelectContent>
                                </Select>
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                <Label>Severidade</Label>
                                <Select
                                    value={itemStates[id]?.actionPlan?.severity}
                                    onValueChange={(value: Severity) => handleActionPlanChange(id, 'severity', value)}
                                >
                                    <SelectTrigger>
                                    <SelectValue placeholder="Selecione a severidade" />
                                    </SelectTrigger>
                                    <SelectContent>
                                    <SelectItem value="Alta">Alta</SelectItem>
                                    <SelectItem value="Moderada">Moderada</SelectItem>
                                    <SelectItem value="Baixo">Baixo</SelectItem>
                                    <SelectItem value="Não aplicável">Não aplicável</SelectItem>
                                    </SelectContent>
                                </Select>
                                <Alert className="mt-2">
                                    <Info className="h-4 w-4" />
                                    <AlertTitle>Legenda de Severidade</AlertTitle>
                                    <AlertDescription className="text-xs">
                                    <ul className="list-disc pl-4">
                                        <li><strong>Alta:</strong> Com potencial de incapacidade permanente ou mudança de vida.</li>
                                        <li><strong>Moderada:</strong> Com potencial de incapacidade temporária ou lesão.</li>
                                        <li><strong>Baixo:</strong> Sem potencial de perda pessoal ou lesão.</li>
                                    </ul>
                                    </AlertDescription>
                                </Alert>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    };
  
    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div className="flex items-center gap-2">
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{pageTitle}</h1>
                    <TooltipProvider>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                    <HelpCircle className="h-4 w-4 text-muted-foreground" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Preencha o formulário abaixo para registrar uma nova inspeção.</p>
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
            </header>
            <form onSubmit={handleInspectionSubmit}>
                <div className="space-y-8">
                    <Card>
                        <CardHeader>
                            <CardTitle>Cabeçalho da Inspeção</CardTitle>
                        </CardHeader>
                        <CardContent className="p-6 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <div className="space-y-2">
                                <Label htmlFor="inspection-id">ID da Inspeção</Label>
                                <Input id="inspection-id" value={editingInspection ? `INSP-${editingInspection.id.substring(0,8)}` : "Novo Registro"} readOnly />
                            </div>
                            <div className="space-y-2">
                                <Label>Data da Inspeção</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                    <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !inspectionDate && "text-muted-foreground")}>
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {inspectionDate ? format(inspectionDate, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                    </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                    <Calendar mode="single" selected={inspectionDate} onSelect={setInspectionDate} initialFocus locale={ptBR} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="author">Autor</Label>
                                <Select onValueChange={setAuthorId} value={authorId}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione o autor da inspeção" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {users.map(user => (
                                            <SelectItem key={user.id} value={user.id}>{user.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="profile">Perfil</Label>
                                <Input id="profile" value={selectedAuthor?.profile || ''} readOnly disabled />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="location">Local Inspecionado</Label>
                                <Input id="location" placeholder="ex: Oficina do Setor 5" value={location} onChange={e => setLocation(e.target.value)} />
                            </div>
                             <div className="space-y-2">
                                <Label htmlFor="inspectionArea">Área de Inspeção</Label>
                                <Select onValueChange={(v: InspectionArea) => {
                                    setInspectionArea(v)
                                    setSelectedFormId(null);
                                    setItemStates({});
                                    setExtraItems([]);
                                }} value={inspectionArea}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione a área" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Segurança">Segurança</SelectItem>
                                        <SelectItem value="Meio Ambiente">Meio Ambiente</SelectItem>
                                        <SelectItem value="Programa 5S">Programa 5S</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2 md:col-span-3">
                                <Label>Formulário de Inspeção</Label>
                                <Select onValueChange={(value) => {
                                    setSelectedFormId(value);
                                    setItemStates({});
                                    fileInputRefs.current = {};
                                    immediateActionEvidenceFileInputRefs.current = {};
                                }}
                                value={selectedFormId || ''}
                                disabled={!inspectionArea}
                                >
                                    <SelectTrigger>
                                    <SelectValue placeholder={!inspectionArea ? "Selecione uma área primeiro" : "Selecione um formulário"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                    {availableForms.map(form => (
                                        <SelectItem key={form.id} value={form.id}>{form.name}</SelectItem>
                                    ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </CardContent>
                    </Card>

                    {selectedForm && (
                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>{selectedForm.name} - Itens</CardTitle>
                                <CardDescription>Avalie cada item e gere planos de ação para não conformidades.</CardDescription>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {selectedForm.items.map((item, index) => renderItemRow(item.text, item.text, index + 1))}
                            
                            {extraItems.length > 0 && (
                                <div className="space-y-6">
                                    <div className="pt-4 border-t flex items-center gap-2">
                                        <h3 className="font-semibold text-muted-foreground uppercase text-xs tracking-wider">Itens Adicionais / Fora do Formulário</h3>
                                        <TooltipProvider>
                                            <Tooltip>
                                                <TooltipTrigger asChild>
                                                    <HelpCircle className="h-3 w-3 text-muted-foreground" />
                                                </TooltipTrigger>
                                                <TooltipContent><p>Use estes campos para desvios que não se enquadram nos itens padrão.</p></TooltipContent>
                                            </Tooltip>
                                        </TooltipProvider>
                                    </div>
                                    {extraItems.map((item, index) => renderItemRow(item.id, item.text, selectedForm.items.length + index + 1, true))}
                                </div>
                            )}
                            
                            <div className="flex justify-end pt-4">
                                <Button type="button" variant="outline" size="sm" onClick={handleAddExtraItem}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Item Adicional
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                    )}
                </div>
                <div className="flex justify-end gap-4 mt-8">
                    <Button type="button" variant="outline" size="lg" onClick={() => router.back()}>Cancelar</Button>
                    <Button type="submit" size="lg" disabled={isSubmitting}>
                        {isSubmitting ? 'Enviando...' : editingInspection ? 'Salvar Alterações' : 'Enviar Inspeção'}
                    </Button>
                </div>
            </form>
        </div>
    );
}
