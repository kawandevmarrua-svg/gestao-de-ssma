
'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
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
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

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
    actionPlans?: ActionPlanData[];
  };
}


export default function EventDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const eventId = params.id as string;
    const [event, setEvent] = useState<Event | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!eventId) return;
        const fetchEvent = async () => {
            setLoading(true);
            try {
                const docRef = doc(db, 'event-log', eventId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    setEvent({ id: docSnap.id, ...docSnap.data() } as Event);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Evento não encontrado.' });
                    router.push('/dashboard/event-log');
                }
            } catch (error) {
                console.error("Error fetching event:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar o evento.' });
            } finally {
                setLoading(false);
            }
        };
        fetchEvent();
    }, [eventId, router, toast]);
    
    const formatFullDateTime = (dateString: string) => {
        const date = new Date(dateString);
        return format(date, "dd/MM/yyyy HH:mm", { locale: ptBR });
    };
    
    const formatUTCDate = (dateString: string | undefined) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        const userTimezoneOffset = date.getTimezoneOffset() * 60000;
        const utcDate = new Date(date.getTime() + userTimezoneOffset);
        return format(utcDate, 'dd/MM/yyyy');
    };

    if (loading) {
        return <div className="flex justify-center items-center h-screen"><p>Carregando...</p></div>;
    }

    if (!event) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes do Evento</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas sobre a ocorrência registrada. ID: {event.id.substring(0,8)}
                    </p>
                </div>
            </header>
            
            <Card>
                <CardContent className="space-y-4 py-4 pr-4 text-sm">
                    <div className="flex justify-between">
                        <span className="font-semibold">Data e Hora:</span>
                        <span>{formatFullDateTime(event.dateTime)}</span>
                    </div>
                    <div className="flex justify-between">
                        <span className="font-semibold">Local:</span>
                        <span>{event.location}</span>
                    </div>
                    <div className="flex justify-between">
                        <span className="font-semibold">Nº Envolvidos:</span>
                        <span>{event.involvedCount}</span>
                    </div>
                    <div className="flex justify-between">
                        <span className="font-semibold">Processamento:</span>
                        <Badge variant={event.processingStatus === 'Concluído' ? 'default' : 'secondary'} className={cn(event.processingStatus === 'Concluído' ? 'bg-green-500' : 'bg-yellow-500')}>
                            {event.processingStatus}
                        </Badge>
                    </div>
                     <div className="flex justify-between">
                        <span className="font-semibold">Requer Análise:</span>
                        <Badge variant={event.needsAnalysis === 'Sim' ? 'destructive' : 'secondary'} className="w-fit">
                            {event.needsAnalysis}
                        </Badge>
                    </div>
                    
                    <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="item-1">
                            <AccordionTrigger className="font-semibold">Descrição do Evento</AccordionTrigger>
                            <AccordionContent>
                                <p className="text-justify whitespace-pre-wrap">{event.description}</p>
                            </AccordionContent>
                        </AccordionItem>
                    </Accordion>

                    {event.attachments && event.attachments.length > 0 && (
                      <div>
                        <span className="font-semibold">Anexos:</span>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {event.attachments.map((att, index) => (
                            <div key={index}>
                              <a href={att.url} download={att.name} target="_blank" rel="noopener noreferrer">
                                <Image src={att.url} alt={`Anexo ${index + 1}`} width={100} height={100} className="rounded-md object-cover" data-ai-hint="event attachment" />
                              </a>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    
                    {event.needsAnalysis === 'Sim' && event.analysis && (
                       <>
                        <hr className="my-2"/>
                        <h4 className="font-semibold text-base text-center">Detalhes da Análise</h4>
                         <div className="flex justify-between">
                            <span className="font-semibold">Data da Análise:</span>
                            <span>{formatUTCDate(event.analysis.analysisDate)}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="font-semibold">Data de Conclusão:</span>
                            <span>{formatUTCDate(event.analysis.conclusionDate)}</span>
                        </div>
                        <Accordion type="single" collapsible className="w-full">
                            <AccordionItem value="item-1">
                                <AccordionTrigger className="font-semibold">Conclusões da Análise</AccordionTrigger>
                                <AccordionContent>
                                    <p className="text-justify whitespace-pre-wrap">{event.analysis.conclusions}</p>
                                    {event.analysis.analysisAttachmentUrl && (
                                        <div className="mt-4">
                                            <Button asChild variant="outline" size="sm">
                                                <a href={event.analysis.analysisAttachmentUrl} download={event.analysis.analysisAttachmentName || undefined} target="_blank" rel="noopener noreferrer">
                                                <Download className="mr-2 h-3 w-3" />
                                                Baixar Anexo da Análise
                                                </a>
                                            </Button>
                                        </div>
                                    )}
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                        <Accordion type="single" collapsible className="w-full">
                            <AccordionItem value="item-1">
                                <AccordionTrigger className="font-semibold">Planos de Ação</AccordionTrigger>
                                <AccordionContent>
                                    {event.analysis.actionPlans && event.analysis.actionPlans.length > 0 ? (
                                        <div className="space-y-3">
                                            {event.analysis.actionPlans.map((ap, index) => (
                                                <div key={index} className="p-3 border rounded-md text-xs">
                                                    <p><span className="font-semibold">Ação:</span> {ap.action}</p>
                                                    <p><span className="font-semibold">Responsável:</span> {ap.responsavel}</p>
                                                    <p><span className="font-semibold">Prazo:</span> {formatUTCDate(ap.deadline)}</p>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-muted-foreground">Nenhum plano de ação definido.</p>
                                    )}
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                       </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
