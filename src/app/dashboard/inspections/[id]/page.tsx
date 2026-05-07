
'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { format, isValid } from 'date-fns';
import { cn } from '@/lib/utils';
import type { ActionPlan } from '../../action-plans/page';

type Status = 'Conforme' | 'Não Conforme' | 'Não Aplicável';

interface ItemState {
  item: string;
  status: Status | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  actionPlan?: {
    deviation: string;
    action: string;
    deadline: string;
    responsavel: string;
  };
}

interface InspectionRecord {
    id: string;
    date: string;
    author: string;
    authorId: string;
    authorProfile: string;
    location: string;
    inspectionArea: 'Segurança' | 'Meio Ambiente';
    formName: string;
    formId: string;
    status: 'Aprovada' | 'Reprovada';
    items: ItemState[];
}

const statusConfigDialog: { [key in Status]: { color: string; text: string } } = {
    'Conforme': { color: 'text-green-600 bg-green-100 dark:text-green-300 dark:bg-green-900/50', text: 'Conforme' },
    'Não Conforme': { color: 'text-red-600 bg-red-100 dark:text-red-300 dark:bg-red-900/50', text: 'Não Conforme' },
    'Não Aplicável': { color: 'text-gray-600 bg-gray-100 dark:text-gray-300 dark:bg-gray-700/50', text: 'N/A' },
};

export default function InspectionDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const inspectionId = params.id as string;

    const [inspection, setInspection] = useState<InspectionRecord | null>(null);
    const [actionPlans, setActionPlans] = useState<ActionPlan[]>([]);
    const [loading, setLoading] = useState(true);

    const formatUTCDate = (dateString: string | undefined | null) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
         if (!isValid(date)) return '-';
        const userTimezoneOffset = date.getTimezoneOffset() * 60000;
        const utcDate = new Date(date.getTime() + userTimezoneOffset);
        return format(utcDate, 'dd/MM/yyyy');
    };

    useEffect(() => {
        const fetchInspection = async () => {
            if (!inspectionId) return;
            setLoading(true);
            try {
                const docRef = doc(db, 'inspections', inspectionId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setInspection({ id: docSnap.id, ...docSnap.data() } as InspectionRecord);
                    
                    const q = query(collection(db, 'action-plans'), where('inspectionId', '==', inspectionId));
                    const actionPlansSnapshot = await getDocs(q);
                    const fetchedPlans: ActionPlan[] = [];
                    actionPlansSnapshot.forEach(doc => {
                        fetchedPlans.push({ id: doc.id, ...doc.data()} as ActionPlan);
                    });
                    setActionPlans(fetchedPlans);

                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Inspeção não encontrada.' });
                    router.push('/dashboard/inspections');
                }
            } catch (error)
 {
                console.error("Error fetching inspection:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados da inspeção.' });
            } finally {
                setLoading(false);
            }
        };

        fetchInspection();
    }, [inspectionId, router, toast]);

    if (loading) {
        return <div className="flex justify-center items-center h-full"><p>Carregando...</p></div>;
    }

    if (!inspection) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes da Inspeção</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas da inspeção selecionada.
                    </p>
                </div>
            </header>
            
            <div className="flex flex-col gap-8">
                <Card>
                    <CardHeader>
                        <CardTitle>Resumo</CardTitle>
                        <CardDescription>ID: INSP-{inspection.id.substring(0,8)}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-sm">
                        <div className="space-y-1">
                            <Label className="font-semibold">Formulário:</Label>
                            <p>{inspection.formName}</p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 pt-4 border-t">
                            <div className="flex items-center gap-2"><Label className="font-semibold">Status:</Label>
                                <Badge className={`w-fit ${inspection.status === 'Aprovada' ? 'bg-green-500' : 'bg-destructive'}`}>
                                    {inspection.status}
                                </Badge>
                            </div>
                            <div className="flex items-center gap-2"><Label className="font-semibold">Data:</Label><span>{formatUTCDate(inspection.date)}</span></div>
                            <div className="flex items-center gap-2"><Label className="font-semibold">Autor:</Label><span>{inspection.author}</span></div>
                            <div className="flex items-center gap-2"><Label className="font-semibold">Perfil:</Label><span>{inspection.authorProfile}</span></div>
                            <div className="flex items-center gap-2"><Label className="font-semibold">Área:</Label><span>{inspection.inspectionArea}</span></div>
                            <div className="flex items-center gap-2"><Label className="font-semibold">Local:</Label><span>{inspection.location}</span></div>
                        </div>
                    </CardContent>
                </Card>
                
                <Card>
                    <CardHeader>
                        <CardTitle>Itens Inspecionados</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {inspection.items.filter(i => i.status).map((item, index) => (
                          <div key={index} className="border p-3 rounded-lg">
                              <div className="flex justify-between items-center">
                                  <p>{item.item}</p>
                                  <Badge className={cn("font-semibold", statusConfigDialog[item.status!].color)}>
                                      {statusConfigDialog[item.status!].text}
                                  </Badge>
                              </div>
                              {item.attachmentUrl && (
                                <div className="mt-2 pt-2 border-t">
                                  <Button asChild variant="outline" size="sm">
                                    <a href={item.attachmentUrl} target="_blank" rel="noopener noreferrer" download={item.attachmentName ?? undefined}>
                                      <Download className="mr-2 h-3 w-3" />
                                      Baixar Anexo
                                    </a>
                                  </Button>
                                </div>
                              )}
                          </div>
                      ))}
                    </CardContent>
                </Card>
            </div>
            
            {actionPlans.length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>Planos de Ação Gerados</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {actionPlans.map(plan => (
                             <Card key={plan.id}>
                                <CardHeader>
                                    <CardTitle className="text-lg">{plan.deviation}</CardTitle>
                                    <CardDescription>Responsável: {plan.responsavel} | Prazo: {formatUTCDate(plan.deadline)}</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <p><span className="font-semibold">Ação Corretiva:</span> {plan.action}</p>
                                     <Button asChild variant="link" className="p-0 h-auto mt-2">
                                        <Link href={`/dashboard/action-plans/${plan.id}`}>Ver detalhes do plano de ação</Link>
                                    </Button>
                                </CardContent>
                            </Card>
                        ))}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
