
'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { format, isValid } from 'date-fns';
import type { ActionPlan } from '../page';

const statusConfig: { [key: string]: { badge: string } } = {
  'Aberta': { badge: 'bg-gray-500' },
  'Em Andamento': { badge: 'bg-yellow-500' },
  'Concluída': { badge: 'bg-green-500' },
  'Cancelada': { badge: 'bg-red-500' },
  'Vencida': { badge: 'bg-destructive' },
};

export default function ActionPlanDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const planId = params.id as string;

    const [plan, setPlan] = useState<ActionPlan | null>(null);
    const [loading, setLoading] = useState(true);

    const formatUTCDate = (dateString: string | undefined) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        if (!isValid(date)) return '-';
        const userTimezoneOffset = date.getTimezoneOffset() * 60000;
        const utcDate = new Date(date.getTime() + userTimezoneOffset);
        return format(utcDate, 'dd/MM/yyyy');
    };

    useEffect(() => {
        const fetchPlan = async () => {
            if (!planId) return;
            setLoading(true);
            try {
                const docRef = doc(db, 'action-plans', planId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setPlan({ id: docSnap.id, ...docSnap.data() } as ActionPlan);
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
    }, [planId, router, toast]);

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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes do Plano de Ação</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas sobre a ação corretiva selecionada.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader>
                    <CardTitle>Plano de Ação PA-{plan.id.substring(0, 8)}</CardTitle>
                    <CardDescription>
                        Status: <Badge className={`w-fit ${statusConfig[plan.status].badge}`}>{plan.status}</Badge>
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6 pt-6">
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 text-sm">
                        <div className="space-y-1"><Label className="font-semibold">ID Inspeção:</Label><p>{plan.inspectionId === 'Manual' ? 'Manual' : `INSP-${plan.inspectionId.substring(0, 8)}`}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Criado por:</Label><p>{plan.createdBy}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Data Inspeção:</Label><p>{formatUTCDate(plan.inspectionDate)}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Prazo:</Label><p>{formatUTCDate(plan.deadline)}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Responsável:</Label><p>{plan.responsavel}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Local:</Label><p>{plan.location}</p></div>
                    </div>
                    <hr />
                    <div className="space-y-4 text-sm">
                        <div className="space-y-1"><Label className="font-semibold">Desvio:</Label><p>{plan.deviation}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Ação Corretiva:</Label><p>{plan.action}</p></div>
                    </div>
                    
                    {plan.status === 'Concluída' && (
                       <>
                        <hr/>
                        <h3 className="text-lg font-semibold pt-4">Tratamento</h3>
                        <div className="grid md:grid-cols-2 gap-6 text-sm">
                            <div className="space-y-1"><Label className="font-semibold">Data Conclusão:</Label><p>{formatUTCDate(plan.completionDate)}</p></div>
                        </div>
                        <div className="space-y-1 text-sm"><Label className="font-semibold">Ação Implementada:</Label><p>{plan.implementedAction}</p></div>
                        {plan.attachmentUrl && (
                          <div className="space-y-2">
                              <Label className="font-semibold">Anexo:</Label>
                              <div className="space-y-2">
                                  <div className="rounded-md overflow-hidden border w-fit max-w-md">
                                    <Image src={plan.attachmentUrl} alt="Anexo da ação" width={400} height={300} className="object-cover h-auto" data-ai-hint="attachment" />
                                  </div>
                                  <Button asChild variant="outline" size="sm">
                                    <a href={plan.attachmentUrl} download={plan.attachmentName ?? undefined} target="_blank" rel="noopener noreferrer">
                                      <Download className="mr-2 h-3 w-3" />
                                      Baixar Anexo
                                    </a>
                                  </Button>
                              </div>
                          </div>
                        )}
                       </>
                    )}
                    {plan.status === 'Cancelada' && (
                        <>
                          <hr/>
                           <div className="space-y-1 text-sm pt-4">
                              <Label className="font-semibold">Justificativa de Cancelamento:</Label>
                              <p>{plan.justification}</p>
                          </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
