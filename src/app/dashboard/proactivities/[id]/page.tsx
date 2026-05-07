
'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Badge } from '@/components/ui/badge';
import type { Proactivity } from '../page';

const statusConfig: Record<string, string> = {
    'Aberta': 'bg-yellow-500',
    'Em andamento': 'bg-blue-500',
    'Concluída': 'bg-green-500',
};

export default function ProactivityDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const recordId = params.id as string;

    const [record, setRecord] = useState<Proactivity | null>(null);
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
                const docRef = doc(db, 'proactivities', recordId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setRecord({ id: docSnap.id, ...docSnap.data() } as Proactivity);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro de proativo não encontrado.' });
                    router.push('/dashboard/proactivities');
                }
            } catch (error) {
                console.error("Error fetching proactivity:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados.' });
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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes do Proativo</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas sobre o registro {record.displayId || record.id.substring(0,8)}.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader>
                    <div className="flex justify-between items-start">
                        <div>
                            <CardTitle>Proativo: {record.displayId || 'Sem ID'}</CardTitle>
                            <CardDescription>
                                Funcionário: {record.employeeName}<br/>
                                Registrado por {record.createdBy} em {format(parseISO(record.date), "dd 'de' MMMM, yyyy", {locale: ptBR})}
                            </CardDescription>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                            <Badge className={statusConfig[record.status] || 'bg-gray-500'}>
                                {record.status}
                            </Badge>
                            <Badge variant="outline">{record.proactivityType}</Badge>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="space-y-6 pt-6">
                    <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-1">
                            <Label className="font-semibold">Tipo de Desvio</Label>
                            <p className="text-sm">{record.deviationType}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Categoria</Label>
                            <p className="text-sm">{record.category}</p>
                        </div>
                        <div className="space-y-1 md:col-span-2">
                            <Label className="font-semibold">Severidade</Label>
                            <p className="text-sm">{record.severity}</p>
                        </div>
                    </div>

                    <hr />

                    <div className="space-y-2">
                        <Label className="font-semibold text-base">Desvio Identificado</Label>
                        <p className="text-sm whitespace-pre-wrap">{record.deviation}</p>
                    </div>
                    <div className="space-y-2">
                        <Label className="font-semibold text-base">Ação Corretiva</Label>
                        <p className="text-sm whitespace-pre-wrap">{record.correctiveAction}</p>
                    </div>
                    <div className="space-y-2">
                        <Label className="font-semibold text-base">Prazo de Correção</Label>
                        <p className="text-sm">{formatUTCDate(record.deadline)}</p>
                    </div>

                    <div className="grid md:grid-cols-2 gap-6 pt-4 border-t">
                        {record.photoBeforeUrl && (
                            <div className="space-y-2">
                                <Label className="font-semibold">Foto do Antes</Label>
                                <div className="rounded-md overflow-hidden border w-fit">
                                    <Image src={record.photoBeforeUrl} alt="Foto do Antes" width={400} height={300} className="object-cover h-auto" data-ai-hint="before situation" />
                                </div>
                                <Button asChild variant="outline" size="sm" className="mt-2">
                                    <a href={record.photoBeforeUrl} download={record.photoBeforeName || 'antes.jpg'} target="_blank" rel="noopener noreferrer">
                                        <Download className="mr-2 h-3 w-3" /> Baixar Foto
                                    </a>
                                </Button>
                            </div>
                        )}
                        {record.photoAfterUrl && (
                            <div className="space-y-2">
                                <Label className="font-semibold">Foto do Depois</Label>
                                 <div className="rounded-md overflow-hidden border w-fit">
                                    <Image src={record.photoAfterUrl} alt="Foto do Depois" width={400} height={300} className="object-cover h-auto" data-ai-hint="after situation" />
                                </div>
                                <Button asChild variant="outline" size="sm" className="mt-2">
                                    <a href={record.photoAfterUrl} download={record.photoAfterName || 'depois.jpg'} target="_blank" rel="noopener noreferrer">
                                        <Download className="mr-2 h-3 w-3" /> Baixar Foto
                                    </a>
                                </Button>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
