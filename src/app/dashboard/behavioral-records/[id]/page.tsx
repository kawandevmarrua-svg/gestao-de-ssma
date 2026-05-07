
'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { format } from 'date-fns';

interface BehavioralRecord {
  id: string;
  date: string;
  observer: string;
  observedEmployees: { id: string, name: string }[];
  behavior: string;
  activity: string;
  location: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  actionTaken: string;
}

export default function BehavioralRecordDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const recordId = params.id as string;

    const [record, setRecord] = useState<BehavioralRecord | null>(null);
    const [loading, setLoading] = useState(true);

    const formatUTCDate = (dateString: string | undefined) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        const userTimezoneOffset = date.getTimezoneOffset() * 60000;
        const utcDate = new Date(date.getTime() + userTimezoneOffset);
        return format(utcDate, 'dd/MM/yyyy');
    };

    useEffect(() => {
        const fetchRecord = async () => {
            if (!recordId) return;
            setLoading(true);
            try {
                const docRef = doc(db, 'behavioral-records', recordId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setRecord({ id: docSnap.id, ...docSnap.data() } as BehavioralRecord);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro não encontrado.' });
                    router.push('/dashboard/behavioral-records');
                }
            } catch (error) {
                console.error("Error fetching record:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados do registro.' });
            } finally {
                setLoading(false);
            }
        };

        fetchRecord();
    }, [recordId, router, toast]);

    if (loading) {
        return <div className="flex justify-center items-center h-full"><p>Carregando...</p></div>;
    }

    if (!record) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes do Registro Comportamental</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas sobre o registro selecionado.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader>
                    <CardTitle>Registro de {formatUTCDate(record.date)}</CardTitle>
                    <CardDescription>Observador: {record.observer} | Local: {record.location}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6 pt-6 text-sm">
                    <div className="space-y-1">
                        <Label className="font-semibold">Funcionário(s) Observado(s)</Label>
                        <p>{record.observedEmployees.map(e => e.name).join(', ')}</p>
                    </div>
                    <hr />
                    <div className="space-y-1">
                        <Label className="font-semibold">Atividade</Label>
                        <p>{record.activity}</p>
                    </div>
                    <div className="space-y-1">
                        <Label className="font-semibold">Comportamento Observado</Label>
                        <p>{record.behavior}</p>
                    </div>
                    <div className="space-y-1">
                        <Label className="font-semibold">Ação Realizada</Label>
                        <p>{record.actionTaken}</p>
                    </div>

                    {record.attachmentUrl && (
                        <>
                            <hr />
                            <div className="space-y-2">
                                <Label className="font-semibold">Anexo:</Label>
                                <div className="space-y-2">
                                  <div className="rounded-md overflow-hidden border w-fit max-w-md">
                                    <Image src={record.attachmentUrl} alt="Anexo do registro" width={400} height={300} className="object-cover h-auto" data-ai-hint="attachment" />
                                  </div>
                                  <Button asChild variant="outline" size="sm">
                                    <a href={record.attachmentUrl} download={record.attachmentName ?? undefined} target="_blank" rel="noopener noreferrer">
                                      <Download className="mr-2 h-3 w-3" />
                                      Baixar Anexo
                                    </a>
                                  </Button>
                                </div>
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
