
'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db, storage, auth } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Upload, Trash2, Calendar as CalendarIcon } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { ActionPlan } from '../../page';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn, compressImage } from '@/lib/utils';
import { onAuthStateChanged } from 'firebase/auth';


type ActionStatus = 'Aberta' | 'Em Andamento' | 'Concluída';

interface AttachmentState {
    name: string;
    url: string;
    path?: string;
}

interface AppUser {
    name: string;
}

export default function ActionPlanEditPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const planId = params.id as string;

    const [plan, setPlan] = useState<ActionPlan | null>(null);
    const [loading, setLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    
    const [treatmentData, setTreatmentData] = useState<{
      completionDate: Date | undefined,
      implementedAction: string,
      status: ActionStatus,
    }>({
      completionDate: new Date(),
      implementedAction: '',
      status: 'Concluída' as ActionStatus,
    });
    const [attachment, setAttachment] = useState<AttachmentState | null>(null);

    const addHistoryEntry = (plan: ActionPlan, action: string, details?: string) => {
        const newEntry = {
          timestamp: new Date().toISOString(),
          user: appUser?.name || 'Usuário do Sistema',
          action,
          details,
        };
        return [...(plan.history || []), newEntry];
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                const q = query(collection(db, "users"), where("email", "==", currentUser.email));
                const querySnapshot = await getDocs(q);
                if (!querySnapshot.empty) {
                    setAppUser(querySnapshot.docs[0].data() as AppUser);
                }
            }
        });

        const fetchPlan = async () => {
            if (!planId) return;
            setLoading(true);
            try {
                const docRef = doc(db, 'action-plans', planId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    const fetchedPlan = { id: docSnap.id, ...docSnap.data() } as ActionPlan;
                    setPlan(fetchedPlan);
                    setTreatmentData({
                        completionDate: fetchedPlan.completionDate ? parseISO(fetchedPlan.completionDate) : new Date(),
                        implementedAction: fetchedPlan.implementedAction || '',
                        status: (fetchedPlan.status as ActionStatus) || 'Concluída',
                    });
                    if (fetchedPlan.attachmentUrl && fetchedPlan.attachmentName) {
                        setAttachment({ 
                            name: fetchedPlan.attachmentName, 
                            url: fetchedPlan.attachmentUrl,
                            path: fetchedPlan.attachmentPath 
                        });
                    }
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Plano de Ação não encontrado.' });
                    router.push('/dashboard/action-plans');
                }
            } catch (error) {
                console.error("Error fetching action plan:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados do plano.' });
            } finally {
                setLoading(false);
            }
        };

        fetchPlan();
        return () => unsubscribe();
    }, [planId, router, toast]);

    const handleAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
          const compressedDataUrl = await compressImage(file);
          setAttachment({
            name: file.name,
            url: compressedDataUrl
          });
        }
    };

    const handleSaveTreatment = async () => {
        if (!plan || !treatmentData.completionDate) return;
        setIsSubmitting(true);
      
        try {
            let attachmentData = {
                url: plan.attachmentUrl || null,
                name: plan.attachmentName || null,
                path: plan.attachmentPath || null,
            };

            const isNewUpload = attachment && attachment.url.startsWith('data:');
            const isRemoved = !attachment && plan.attachmentPath;

            if (isNewUpload) {
                if (plan.attachmentPath) {
                    await deleteObject(ref(storage, plan.attachmentPath));
                }
                const filePath = `action-plan-attachments/${Date.now()}-${attachment.name}`;
                const storageRef = ref(storage, filePath);
                await uploadString(storageRef, attachment.url, 'data_url');
                const downloadURL = await getDownloadURL(storageRef);
                attachmentData = { url: downloadURL, name: attachment.name, path: filePath };
            } else if (isRemoved) {
                 await deleteObject(ref(storage, plan.attachmentPath!));
                 attachmentData = { url: null, name: null, path: null };
            }

            const updatedPlanData = {
                ...plan,
                status: treatmentData.status,
                completionDate: treatmentData.completionDate?.toISOString(),
                implementedAction: treatmentData.implementedAction,
                attachmentUrl: attachmentData.url,
                attachmentName: attachmentData.name,
                attachmentPath: attachmentData.path,
                history: addHistoryEntry(plan, `Status alterado para ${treatmentData.status}`, `Ação implementada: ${treatmentData.implementedAction}`),
            };
      
          const planDocRef = doc(db, 'action-plans', plan.id);
          await setDoc(planDocRef, updatedPlanData, { merge: true });
          toast({ title: "Sucesso", description: "Plano de ação atualizado com sucesso." });
          router.push('/dashboard/action-plans');
        } catch (error) {
            console.error("Error updating action plan: ", error);
            toast({ variant: "destructive", title: "Erro", description: "Ocorreu um erro ao salvar o tratamento."});
        } finally {
            setIsSubmitting(false);
        }
    };

    if (loading) {
        return <div className="flex justify-center items-center h-full"><p>Carregando...</p></div>;
    }

    if (!plan) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Tratar Plano de Ação</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Registre a conclusão ou o andamento da ação corretiva.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader>
                    <CardTitle>Detalhes da Ação</CardTitle>
                    <CardDescription>
                        Desvio: {plan.deviation}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div className="space-y-1 text-sm p-3 bg-muted/50 rounded-md">
                       <p><strong>Ação Corretiva:</strong> {plan.action}</p>
                    </div>
                     <div className="grid items-center gap-1.5">
                        <Label htmlFor="completionDate">Data de Implementação</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !treatmentData.completionDate && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {treatmentData.completionDate ? format(treatmentData.completionDate, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={treatmentData.completionDate} onSelect={(d) => setTreatmentData(prev => ({...prev, completionDate: d}))} initialFocus locale={ptBR} />
                            </PopoverContent>
                        </Popover>
                    </div>
                    <div className="grid items-center gap-1.5">
                      <Label htmlFor="implementedAction">Ação Implementada</Label>
                      <Textarea id="implementedAction" value={treatmentData.implementedAction} onChange={(e) => setTreatmentData(prev => ({ ...prev, implementedAction: e.target.value }))} placeholder="Descreva o que foi feito para resolver a pendência." />
                    </div>
                     <div className="grid items-center gap-1.5">
                        <Label>Novo Status</Label>
                        <Select value={treatmentData.status} onValueChange={(v: ActionStatus) => setTreatmentData(prev => ({...prev, status: v}))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                              <SelectItem value="Aberta">Aberta</SelectItem>
                              <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                              <SelectItem value="Concluída">Concluída</SelectItem>
                          </SelectContent>
                        </Select>
                    </div>
                    <div className="grid items-center gap-1.5">
                        <Label htmlFor="attachment">Anexo</Label>
                         <Input id="attachment" type="file" accept="image/*" className="hidden" onChange={handleAttachmentChange} />
                        <div className="flex items-center gap-4">
                          <Button type="button" variant="outline" onClick={() => document.getElementById('attachment')?.click()}>
                              <Upload className="mr-2 h-4 w-4"/>
                              {attachment ? 'Alterar Anexo' : 'Carregar Anexo'}
                          </Button>
                           {attachment && (
                              <div className="flex items-center gap-2">
                                  <div className="w-16 h-16 rounded-md overflow-hidden border">
                                      <Image src={attachment.url} alt="Preview do anexo" width={64} height={64} className="object-cover w-full h-full" data-ai-hint="attachment preview" />
                                  </div>
                                  <span className="text-sm text-muted-foreground truncate max-w-[120px]">{attachment.name}</span>
                                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setAttachment(null)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                              </div>
                          )}
                        </div>
                    </div>

                    <div className="flex justify-end gap-4">
                        <Button variant="outline" onClick={() => router.back()}>Cancelar</Button>
                        <Button onClick={handleSaveTreatment} disabled={isSubmitting}>
                            {isSubmitting ? 'Salvando...' : 'Salvar Tratamento'}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
